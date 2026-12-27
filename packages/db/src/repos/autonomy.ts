import {
  DistrictLiveOverrideInputSchema,
  type DistrictBundle,
  type DistrictLiveOverrideInput,
} from "@64places/schema";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import type { DbLike } from "../client.js";
import {
  adminSessions,
  adminUsers,
  auditLogs,
  autonomousProposals,
  boostCampaigns,
  cronRuns,
  districtLiveOverrides,
  monetizationSettings,
  partners,
  type AutonomousProposalRow,
  type CronRunRow,
  type DistrictLiveOverrideRow,
  type PartnerRow,
} from "../schema.js";
import { writeAuditLog, type RecentAuditLogEntry } from "./admin-ops.js";
import { InvalidOverrideInputError } from "./overrides.js";

const MS_PER_DAY = 86_400_000;

export const CRON_TRIGGER_SOURCES = ["vercel_cron", "github_actions", "admin_manual"] as const;
export type CronTriggerSource = (typeof CRON_TRIGGER_SOURCES)[number];
export type CronRunStatus = "success" | "partial" | "failed";
export type ProposalSource = "user_report" | "freshness_cron" | "link_checker" | "ai_drafter";
export type ProposalSeverity = "low" | "medium" | "high";
export type ProposalStatus = "open" | "approved" | "dismissed";

export interface RecordCronRunInput {
  jobName: string;
  triggerSource: CronTriggerSource;
  status: CronRunStatus;
  metricsJson?: Record<string, unknown>;
  errorMessage?: string | null;
  startedAt?: Date;
  finishedAt?: Date | null;
}

export interface UpsertProposalInput {
  source: ProposalSource;
  districtSlug?: string | null;
  entityRef?: string | null;
  severity?: ProposalSeverity;
  title: string;
  summary: string;
  proposedPayloadJson?: Record<string, unknown>;
}

export interface UpsertProposalResult {
  id: string;
  created: boolean;
}

const AI_DRAFT_ENTITY_PREFIX = "ai-draft:";
const AI_REFRESH_SOURCE_KINDS: readonly ProposalSource[] = [
  "user_report",
  "freshness_cron",
  "link_checker",
];
const SEVERITY_RANK: Record<string, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

/**
 * Records structured execution telemetry into `cron_runs`.
 */
export async function recordCronRun(db: DbLike, entry: RecordCronRunInput): Promise<void> {
  await db.insert(cronRuns).values({
    jobName: entry.jobName,
    triggerSource: entry.triggerSource,
    status: entry.status,
    metricsJson: entry.metricsJson ?? {},
    errorMessage: entry.errorMessage ?? null,
    startedAt: entry.startedAt ?? new Date(),
    finishedAt: entry.finishedAt === undefined ? new Date() : entry.finishedAt,
  });
}

export interface LifecycleSweepResult {
  expiredCampaigns: number;
  activatedCampaigns: number;
  reminders7d: number;
  reminders1d: number;
  prunedSessions: number;
  deactivatedOverrides: number;
}

export interface LifecycleNotificationEvent {
  kind: "7d" | "1d";
  campaignId: string;
  trackingCode: string;
  districtSlug: string;
  slot: string;
  partnerNameEn: string;
  partnerNameBn: string;
  ownerEmail: string | null;
  ownerPhone: string;
  endsAt: Date;
}

export type LifecycleNotifier = (event: LifecycleNotificationEvent) => Promise<void>;

export interface RunLifecycleSweepOptions {
  now?: Date;
  notifier?: LifecycleNotifier;
  triggerSource?: CronTriggerSource;
}

/**
 * Executes the daily autonomous lifecycle sweep: expires ended campaigns, activates scheduled
 * campaigns, dispatches idempotent 7-day/1-day renewal notices, prunes expired admin sessions,
 * deactivates expired district overrides, and records a `cron_runs` telemetry entry.
 */
export async function runLifecycleSweep(
  db: DbLike,
  options: RunLifecycleSweepOptions = {},
): Promise<LifecycleSweepResult> {
  const now = options.now ?? new Date();
  const triggerSource: CronTriggerSource = options.triggerSource ?? "vercel_cron";
  const notifier = options.notifier;
  const startedAt = new Date();

  const metrics: LifecycleSweepResult = {
    expiredCampaigns: 0,
    activatedCampaigns: 0,
    reminders7d: 0,
    reminders1d: 0,
    prunedSessions: 0,
    deactivatedOverrides: 0,
  };

  try {
    // 1. Expire active campaigns whose end timestamp has elapsed
    const expiredRows = await db
      .update(boostCampaigns)
      .set({ status: "expired", updatedAt: now })
      .where(
        and(
          eq(boostCampaigns.status, "active"),
          isNotNull(boostCampaigns.endsAt),
          lte(boostCampaigns.endsAt, now),
        ),
      )
      .returning({ id: boostCampaigns.id });
    metrics.expiredCampaigns = expiredRows.length;

    // 2. Activate scheduled campaigns whose start window has begun and end is still in the future
    const activatedRows = await db
      .update(boostCampaigns)
      .set({ status: "active", updatedAt: now })
      .where(
        and(
          eq(boostCampaigns.status, "scheduled"),
          isNotNull(boostCampaigns.startsAt),
          isNotNull(boostCampaigns.endsAt),
          lte(boostCampaigns.startsAt, now),
          gt(boostCampaigns.endsAt, now),
        ),
      )
      .returning({ id: boostCampaigns.id });
    metrics.activatedCampaigns = activatedRows.length;

    // 3 & 4. Send idempotent 1-day and 7-day renewal reminders for active campaigns
    const nowMs = now.getTime();
    const oneDayMs = nowMs + MS_PER_DAY;
    const sevenDaysMs = nowMs + 7 * MS_PER_DAY;
    const sevenDaysLater = new Date(sevenDaysMs);

    const expiringCandidates = await db
      .select()
      .from(boostCampaigns)
      .where(
        and(
          eq(boostCampaigns.status, "active"),
          isNotNull(boostCampaigns.endsAt),
          gt(boostCampaigns.endsAt, now),
          lte(boostCampaigns.endsAt, sevenDaysLater),
        ),
      );

    if (expiringCandidates.length > 0) {
      const partnerIds = Array.from(new Set(expiringCandidates.map((c) => c.partnerId)));
      const partnerRows = await db.select().from(partners).where(inArray(partners.id, partnerIds));
      const partnerById = new Map<string, PartnerRow>(partnerRows.map((p) => [p.id, p]));

      for (const campaign of expiringCandidates) {
        if (campaign.status !== "active" || !campaign.endsAt) {
          continue;
        }
        const endsAtMs = campaign.endsAt.getTime();
        if (endsAtMs <= nowMs || endsAtMs > sevenDaysMs) {
          continue;
        }

        const partner = partnerById.get(campaign.partnerId);
        if (!partner) {
          continue;
        }

        if (endsAtMs <= oneDayMs) {
          if (campaign.reminder1dSentAt === null) {
            if (notifier) {
              await notifier({
                kind: "1d",
                campaignId: campaign.id,
                trackingCode: campaign.trackingCode,
                districtSlug: campaign.districtSlug,
                slot: campaign.slot,
                partnerNameEn: partner.nameEn,
                partnerNameBn: partner.nameBn,
                ownerEmail: partner.ownerEmail,
                ownerPhone: partner.ownerPhone,
                endsAt: campaign.endsAt,
              });
            }
            // Stamp both reminder1dSentAt and reminder7dSentAt (if unset) only after notifier succeeds
            await db
              .update(boostCampaigns)
              .set({
                reminder1dSentAt: now,
                reminder7dSentAt: campaign.reminder7dSentAt ?? now,
                updatedAt: now,
              })
              .where(eq(boostCampaigns.id, campaign.id));
            metrics.reminders1d += 1;
          }
        } else if (campaign.reminder7dSentAt === null) {
          if (notifier) {
            await notifier({
              kind: "7d",
              campaignId: campaign.id,
              trackingCode: campaign.trackingCode,
              districtSlug: campaign.districtSlug,
              slot: campaign.slot,
              partnerNameEn: partner.nameEn,
              partnerNameBn: partner.nameBn,
              ownerEmail: partner.ownerEmail,
              ownerPhone: partner.ownerPhone,
              endsAt: campaign.endsAt,
            });
          }
          await db
            .update(boostCampaigns)
            .set({
              reminder7dSentAt: now,
              updatedAt: now,
            })
            .where(eq(boostCampaigns.id, campaign.id));
          metrics.reminders7d += 1;
        }
      }
    }

    // 5. Prune expired admin sessions
    const prunedSessionRows = await db
      .delete(adminSessions)
      .where(lte(adminSessions.expiresAt, now))
      .returning({ id: adminSessions.id });
    metrics.prunedSessions = prunedSessionRows.length;

    // 6. Deactivate expired district live overrides
    const deactivatedOverrideRows = await db
      .update(districtLiveOverrides)
      .set({ active: false, updatedAt: now })
      .where(
        and(
          eq(districtLiveOverrides.active, true),
          isNotNull(districtLiveOverrides.expiresAt),
          lte(districtLiveOverrides.expiresAt, now),
        ),
      )
      .returning({ id: districtLiveOverrides.id });
    metrics.deactivatedOverrides = deactivatedOverrideRows.length;

    await recordCronRun(db, {
      jobName: "lifecycle",
      triggerSource,
      status: "success",
      metricsJson: { ...metrics },
      errorMessage: null,
      startedAt,
      finishedAt: new Date(),
    });

    return metrics;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    try {
      await recordCronRun(db, {
        jobName: "lifecycle",
        triggerSource,
        status: "failed",
        metricsJson: { ...metrics },
        errorMessage,
        startedAt,
        finishedAt: new Date(),
      });
    } catch {
      // Preserve primary sweep failure if telemetry insert also fails
    }
    throw error;
  }
}

function compareProposalsNewestAndSeverity(
  a: AutonomousProposalRow,
  b: AutonomousProposalRow,
): number {
  const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
  if (timeDiff !== 0) {
    return timeDiff;
  }
  const severityDiff = (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);
  if (severityDiff !== 0) {
    return severityDiff;
  }
  return a.id.localeCompare(b.id);
}

/**
 * Idempotently creates or updates an `open` proposal keyed by `(source, districtSlug, entityRef)`.
 */
export async function upsertOpenProposal(
  db: DbLike,
  input: UpsertProposalInput,
): Promise<UpsertProposalResult> {
  const districtSlug = input.districtSlug?.trim() || null;
  const entityRef = input.entityRef?.trim() || null;
  const severity: ProposalSeverity = input.severity ?? "medium";
  const proposedPayloadJson = input.proposedPayloadJson ?? {};

  const candidates = await db
    .select()
    .from(autonomousProposals)
    .where(
      and(
        eq(autonomousProposals.status, "open"),
        eq(autonomousProposals.source, input.source),
        districtSlug === null
          ? isNull(autonomousProposals.districtSlug)
          : eq(autonomousProposals.districtSlug, districtSlug),
        entityRef === null
          ? isNull(autonomousProposals.entityRef)
          : eq(autonomousProposals.entityRef, entityRef),
      ),
    );

  const existing = candidates.find(
    (row) =>
      row.status === "open" &&
      row.source === input.source &&
      (row.districtSlug ?? null) === districtSlug &&
      (row.entityRef ?? null) === entityRef,
  );

  if (existing) {
    await db
      .update(autonomousProposals)
      .set({
        title: input.title,
        summary: input.summary,
        severity,
        proposedPayloadJson,
      })
      .where(eq(autonomousProposals.id, existing.id));
    return { id: existing.id, created: false };
  }

  const inserted = await db
    .insert(autonomousProposals)
    .values({
      source: input.source,
      districtSlug,
      entityRef,
      severity,
      title: input.title,
      summary: input.summary,
      proposedPayloadJson,
      status: "open",
    })
    .returning({ id: autonomousProposals.id });

  const createdRow = inserted[0];
  if (!createdRow) {
    throw new Error("Failed to insert autonomous proposal");
  }
  return { id: createdRow.id, created: true };
}

/**
 * Lists autonomous proposals filtered by status, ordered newest and highest severity first.
 */
export async function listProposals(
  db: DbLike,
  statusFilter: ProposalStatus | "all" = "all",
  limit = 100,
): Promise<AutonomousProposalRow[]> {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const baseQuery = db.select().from(autonomousProposals);
  const rows =
    statusFilter === "all"
      ? await baseQuery.orderBy(desc(autonomousProposals.createdAt)).limit(safeLimit)
      : await baseQuery
          .where(eq(autonomousProposals.status, statusFilter))
          .orderBy(desc(autonomousProposals.createdAt))
          .limit(safeLimit);

  return rows
    .filter((row) => statusFilter === "all" || row.status === statusFilter)
    .sort(compareProposalsNewestAndSeverity)
    .slice(0, safeLimit);
}

/**
 * Returns up to `limit` open source tickets (`user_report`, `freshness_cron`, `link_checker`)
 * that do not yet have an `ai_drafter` child proposal (`entityRef = "ai-draft:<id>"`).
 */
export async function listOpenProposalsForAiRefresh(
  db: DbLike,
  limit = 5,
): Promise<AutonomousProposalRow[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const [candidates, aiDrafts] = await Promise.all([
    db
      .select()
      .from(autonomousProposals)
      .where(
        and(
          eq(autonomousProposals.status, "open"),
          inArray(autonomousProposals.source, [...AI_REFRESH_SOURCE_KINDS]),
        ),
      ),
    db
      .select({
        source: autonomousProposals.source,
        entityRef: autonomousProposals.entityRef,
      })
      .from(autonomousProposals)
      .where(eq(autonomousProposals.source, "ai_drafter")),
  ]);

  const draftedSourceIds = new Set<string>();
  for (const draft of aiDrafts) {
    if (
      draft.source === "ai_drafter" &&
      typeof draft.entityRef === "string" &&
      draft.entityRef.startsWith(AI_DRAFT_ENTITY_PREFIX)
    ) {
      draftedSourceIds.add(draft.entityRef.slice(AI_DRAFT_ENTITY_PREFIX.length));
    }
  }

  return candidates
    .filter(
      (row) =>
        row.status === "open" &&
        AI_REFRESH_SOURCE_KINDS.includes(row.source as ProposalSource) &&
        !draftedSourceIds.has(row.id),
    )
    .sort(compareProposalsNewestAndSeverity)
    .slice(0, safeLimit);
}

function collectDivisionalVarietySlugs(
  items: ReadonlyArray<{ slug: string; division: string }>,
  alreadySelected: Set<string>,
  remainingSlots: number,
): string[] {
  if (remainingSlots <= 0 || items.length === 0) {
    return [];
  }
  const byDivision = new Map<string, string[]>();
  for (const item of items) {
    if (alreadySelected.has(item.slug)) {
      continue;
    }
    const bucket = byDivision.get(item.division) ?? [];
    if (!bucket.includes(item.slug)) {
      bucket.push(item.slug);
    }
    byDivision.set(item.division, bucket);
  }

  const divisions = Array.from(byDivision.keys()).sort((a, b) => a.localeCompare(b));
  for (const division of divisions) {
    byDivision.get(division)?.sort((a, b) => a.localeCompare(b));
  }

  const picked: string[] = [];
  let cursor = 0;
  while (picked.length < remainingSlots) {
    let addedInRound = false;
    for (const division of divisions) {
      if (picked.length >= remainingSlots) {
        break;
      }
      const slug = byDivision.get(division)?.[cursor];
      if (slug && !alreadySelected.has(slug)) {
        alreadySelected.add(slug);
        picked.push(slug);
        addedInRound = true;
      }
    }
    if (!addedInRound) {
      break;
    }
    cursor += 1;
  }

  return picked;
}

/**
 * Deterministically picks up to `maxCount` district slugs whose `bestMonths` includes `month`,
 * prioritizing `flagship` tier first and rotating across divisions alphabetically for variety.
 */
export function getSeasonalDistrictsForMonth(
  bundles: readonly DistrictBundle[],
  month: number,
  maxCount = 8,
): string[] {
  if (!Number.isInteger(month) || month < 1 || month > 12 || maxCount <= 0) {
    return [];
  }
  const targetCount = Math.floor(maxCount);
  const matching = bundles.filter(
    (bundle) =>
      Array.isArray(bundle.district.bestMonths) && bundle.district.bestMonths.includes(month),
  );

  const flagshipItems = matching
    .filter((bundle) => bundle.district.tier === "flagship")
    .map((bundle) => ({ slug: bundle.district.slug, division: bundle.district.division }));
  const previewItems = matching
    .filter((bundle) => bundle.district.tier !== "flagship")
    .map((bundle) => ({ slug: bundle.district.slug, division: bundle.district.division }));

  const selected = new Set<string>();
  const ordered: string[] = [];

  for (const slug of collectDivisionalVarietySlugs(flagshipItems, selected, targetCount)) {
    ordered.push(slug);
  }
  if (ordered.length < targetCount) {
    for (const slug of collectDivisionalVarietySlugs(
      previewItems,
      selected,
      targetCount - ordered.length,
    )) {
      ordered.push(slug);
    }
  }

  return ordered;
}

export interface ActivePartnerWebsite {
  id: string;
  districtSlug: string;
  nameEn: string;
  websiteUrl: string;
}

export interface SeasonalSpotlightSettingValue {
  month?: number;
  featuredDistrictSlugs?: string[];
  autoRotate?: boolean;
}

const SEASONAL_SETTINGS_KEY = "seasonal_spotlight";

/**
 * Lists distinct currently-active partners (backed by a live `active` boost campaign) that
 * have a non-empty `websiteUrl` configured.
 */
export async function listActivePartnerWebsites(
  db: DbLike,
  now: Date = new Date(),
): Promise<ActivePartnerWebsite[]> {
  const activeCampaignRows = await db
    .select({
      partnerId: boostCampaigns.partnerId,
      status: boostCampaigns.status,
      startsAt: boostCampaigns.startsAt,
      endsAt: boostCampaigns.endsAt,
    })
    .from(boostCampaigns)
    .where(eq(boostCampaigns.status, "active"));

  const nowMs = now.getTime();
  const activePartnerIds = Array.from(
    new Set(
      activeCampaignRows
        .filter(
          (c) =>
            c.status === "active" &&
            (!c.startsAt || c.startsAt.getTime() <= nowMs) &&
            (!c.endsAt || c.endsAt.getTime() > nowMs),
        )
        .map((c) => c.partnerId),
    ),
  );

  if (activePartnerIds.length === 0) {
    return [];
  }

  const partnerRows = await db
    .select()
    .from(partners)
    .where(inArray(partners.id, activePartnerIds));

  const activeIdSet = new Set(activePartnerIds);
  return partnerRows
    .filter(
      (p): p is PartnerRow & { websiteUrl: string } =>
        activeIdSet.has(p.id) && typeof p.websiteUrl === "string" && p.websiteUrl.trim().length > 0,
    )
    .map((p) => ({
      id: p.id,
      districtSlug: p.districtSlug,
      nameEn: p.nameEn,
      websiteUrl: p.websiteUrl,
    }));
}

/**
 * Reads the `seasonal_spotlight` entry from `monetization_settings`, or `null` if unset.
 */
export async function getSeasonalSpotlightSetting(
  db: DbLike,
): Promise<SeasonalSpotlightSettingValue | null> {
  const rows = await db
    .select()
    .from(monetizationSettings)
    .where(eq(monetizationSettings.key, SEASONAL_SETTINGS_KEY));
  const row = rows.find((r) => r.key === SEASONAL_SETTINGS_KEY);
  if (!row) {
    return null;
  }
  const raw = row.valueJson ?? {};
  return {
    month: typeof raw.month === "number" ? raw.month : undefined,
    featuredDistrictSlugs: Array.isArray(raw.featuredDistrictSlugs)
      ? raw.featuredDistrictSlugs.filter((slug): slug is string => typeof slug === "string")
      : undefined,
    autoRotate: typeof raw.autoRotate === "boolean" ? raw.autoRotate : undefined,
  };
}

/**
 * Upserts the `seasonal_spotlight` entry in `monetization_settings`.
 */
export async function upsertSeasonalSpotlightSetting(
  db: DbLike,
  valueJson: { month: number; featuredDistrictSlugs: string[]; autoRotate: boolean },
  now: Date = new Date(),
): Promise<void> {
  const existingRows = await db
    .select({ key: monetizationSettings.key })
    .from(monetizationSettings)
    .where(eq(monetizationSettings.key, SEASONAL_SETTINGS_KEY));
  const existing = existingRows.find((r) => r.key === SEASONAL_SETTINGS_KEY);

  if (existing) {
    await db
      .update(monetizationSettings)
      .set({
        valueJson,
        updatedAt: now,
      })
      .where(eq(monetizationSettings.key, SEASONAL_SETTINGS_KEY));
    return;
  }

  await db.insert(monetizationSettings).values({
    key: SEASONAL_SETTINGS_KEY,
    valueJson,
    updatedBy: null,
    updatedAt: now,
  });
}

export class ProposalNotFoundError extends Error {
  readonly code = "PROPOSAL_NOT_FOUND" as const;

  constructor(proposalId: string) {
    super(`Autonomous proposal ${proposalId} not found`);
    this.name = "ProposalNotFoundError";
  }
}

export class ProposalAlreadyResolvedError extends Error {
  readonly code = "ALREADY_RESOLVED" as const;
  readonly currentStatus: string;

  constructor(proposalId: string, currentStatus: string) {
    super(`Autonomous proposal ${proposalId} is already resolved (${currentStatus})`);
    this.name = "ProposalAlreadyResolvedError";
    this.currentStatus = currentStatus;
  }
}

export interface ApplyAutonomousProposalParams {
  proposalId: string;
  adminUserId: string;
  overrideInput?: DistrictLiveOverrideInput | null;
  notes?: string;
  ipHash?: string;
  now?: Date;
}

export interface ApplyAutonomousProposalResult {
  proposal: AutonomousProposalRow;
  createdOverride: DistrictLiveOverrideRow | null;
}

export interface DismissAutonomousProposalParams {
  proposalId: string;
  adminUserId: string;
  notes?: string;
  ipHash?: string;
  now?: Date;
}

function resolveOverridePayloadForApply(
  proposal: AutonomousProposalRow,
  explicitOverrideInput: DistrictLiveOverrideInput | null | undefined,
): DistrictLiveOverrideInput | null {
  if (explicitOverrideInput !== undefined && explicitOverrideInput !== null) {
    const parsed = DistrictLiveOverrideInputSchema.safeParse(explicitOverrideInput);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      throw new InvalidOverrideInputError(
        issues[0]?.message ?? "Invalid district override input.",
        issues,
      );
    }
    return parsed.data;
  }

  const parsedPayload = DistrictLiveOverrideInputSchema.safeParse(proposal.proposedPayloadJson);
  return parsedPayload.success ? parsedPayload.data : null;
}

/**
 * Atomically resolves an `open` autonomous proposal as `approved`, creating a live
 * `district_live_overrides` row when a valid override payload is present (or provided),
 * and recording a `proposal.apply` audit log. Rejects already-resolved proposals with
 * `ProposalAlreadyResolvedError` (`409 ALREADY_RESOLVED`).
 */
export async function applyAutonomousProposalTransaction(
  db: DbLike,
  params: ApplyAutonomousProposalParams,
): Promise<ApplyAutonomousProposalResult> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(autonomousProposals)
      .where(eq(autonomousProposals.id, params.proposalId));
    const existing = rows.find((row) => row.id === params.proposalId);

    if (!existing) {
      throw new ProposalNotFoundError(params.proposalId);
    }
    if (existing.status !== "open") {
      throw new ProposalAlreadyResolvedError(params.proposalId, existing.status);
    }

    const overrideInput = resolveOverridePayloadForApply(existing, params.overrideInput);

    const updatedRows = await tx
      .update(autonomousProposals)
      .set({
        status: "approved",
        reviewedBy: params.adminUserId,
        reviewedAt: now,
      })
      .where(
        and(eq(autonomousProposals.id, params.proposalId), eq(autonomousProposals.status, "open")),
      )
      .returning();

    const updatedProposal = updatedRows.find((row) => row.id === params.proposalId);
    if (!updatedProposal) {
      throw new ProposalAlreadyResolvedError(params.proposalId, existing.status);
    }

    let createdOverride: DistrictLiveOverrideRow | null = null;
    if (overrideInput) {
      const expiresAt = overrideInput.expiresAt ? new Date(overrideInput.expiresAt) : null;
      const inserted = await tx
        .insert(districtLiveOverrides)
        .values({
          districtSlug: overrideInput.districtSlug,
          overrideType: overrideInput.overrideType,
          titleEn: overrideInput.titleEn,
          titleBn: overrideInput.titleBn,
          bodyEn: overrideInput.bodyEn,
          bodyBn: overrideInput.bodyBn,
          severity: overrideInput.severity,
          active: true,
          expiresAt,
          createdBy: params.adminUserId,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      createdOverride = inserted[0] ?? null;
      if (!createdOverride) {
        throw new Error("Failed to insert district live override from proposal");
      }
    }

    const trimmedNotes = params.notes?.trim();
    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "proposal.apply",
      targetType: "autonomous_proposal",
      targetId: params.proposalId,
      diffJson: {
        source: existing.source,
        districtSlug: existing.districtSlug,
        previousStatus: existing.status,
        nextStatus: "approved",
        createdOverrideId: createdOverride?.id ?? null,
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      },
      ipHash: params.ipHash,
    });

    return {
      proposal: updatedProposal,
      createdOverride,
    };
  });
}

/**
 * Atomically marks an `open` autonomous proposal as `dismissed` and writes a
 * `proposal.dismiss` audit log. Rejects already-resolved proposals with
 * `ProposalAlreadyResolvedError` (`409 ALREADY_RESOLVED`).
 */
export async function dismissAutonomousProposal(
  db: DbLike,
  params: DismissAutonomousProposalParams,
): Promise<AutonomousProposalRow> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(autonomousProposals)
      .where(eq(autonomousProposals.id, params.proposalId));
    const existing = rows.find((row) => row.id === params.proposalId);

    if (!existing) {
      throw new ProposalNotFoundError(params.proposalId);
    }
    if (existing.status !== "open") {
      throw new ProposalAlreadyResolvedError(params.proposalId, existing.status);
    }

    const updatedRows = await tx
      .update(autonomousProposals)
      .set({
        status: "dismissed",
        reviewedBy: params.adminUserId,
        reviewedAt: now,
      })
      .where(
        and(eq(autonomousProposals.id, params.proposalId), eq(autonomousProposals.status, "open")),
      )
      .returning();

    const updatedProposal = updatedRows.find((row) => row.id === params.proposalId);
    if (!updatedProposal) {
      throw new ProposalAlreadyResolvedError(params.proposalId, existing.status);
    }

    const trimmedNotes = params.notes?.trim();
    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "proposal.dismiss",
      targetType: "autonomous_proposal",
      targetId: params.proposalId,
      diffJson: {
        source: existing.source,
        districtSlug: existing.districtSlug,
        previousStatus: existing.status,
        nextStatus: "dismissed",
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      },
      ipHash: params.ipHash,
    });

    return updatedProposal;
  });
}

/**
 * Lists recent `cron_runs` ordered newest-first.
 */
export async function listCronRuns(db: DbLike, limit = 25): Promise<CronRunRow[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = await db.select().from(cronRuns).orderBy(desc(cronRuns.startedAt)).limit(safeLimit);

  return rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, safeLimit);
}

/**
 * Lists recent immutable `audit_logs` ordered newest-first with resolved admin actor metadata.
 */
export async function listAuditLogs(db: DbLike, limit = 50): Promise<RecentAuditLogEntry[]> {
  const safeLimit = Math.max(1, Math.min(250, Math.floor(limit)));
  const rows = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(safeLimit);

  const sortedRows = [...rows]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, safeLimit);

  const adminIds = Array.from(
    new Set(
      sortedRows
        .map((row) => row.adminUserId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  const adminInfoById = new Map<string, { name: string; email: string }>();
  if (adminIds.length > 0) {
    const admins = await db
      .select({
        id: adminUsers.id,
        name: adminUsers.name,
        email: adminUsers.email,
      })
      .from(adminUsers)
      .where(inArray(adminUsers.id, adminIds));
    for (const admin of admins) {
      adminInfoById.set(admin.id, { name: admin.name, email: admin.email });
    }
  }

  return sortedRows.map((row) => {
    const admin = row.adminUserId ? adminInfoById.get(row.adminUserId) : undefined;
    return {
      id: row.id,
      adminUserId: row.adminUserId ?? null,
      adminName: admin?.name ?? null,
      adminEmail: admin?.email ?? null,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      diffJson: row.diffJson ?? {},
      ipHash: row.ipHash,
      createdAt: row.createdAt,
    };
  });
}
