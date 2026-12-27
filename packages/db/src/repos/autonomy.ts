import { and, eq, gt, inArray, isNotNull, lte } from "drizzle-orm";
import type { DbLike } from "../client.js";
import {
  adminSessions,
  boostCampaigns,
  cronRuns,
  districtLiveOverrides,
  partners,
  type PartnerRow,
} from "../schema.js";

const MS_PER_DAY = 86_400_000;

export const CRON_TRIGGER_SOURCES = ["vercel_cron", "github_actions", "admin_manual"] as const;
export type CronTriggerSource = (typeof CRON_TRIGGER_SOURCES)[number];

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

    await db.insert(cronRuns).values({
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
      await db.insert(cronRuns).values({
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
