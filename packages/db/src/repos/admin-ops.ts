import {
  getDistrictPricingTier,
  getPackagePriceBdt,
  type BoostDurationDays,
  type BoostSlot,
  type OfficialDistrictSlug,
  type PartnerCategoryKind,
  type PaymentProvider,
} from "@64places/config";
import { SafeHttpsUrlSchema, resolveBilingualTextFallback } from "@64places/schema";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { generateTrackingCode, type DbLike } from "../client.js";
import {
  adminUsers,
  auditLogs,
  autonomousProposals,
  boostCampaigns,
  partners,
  payments,
  placementEventsDaily,
  pricingPackages,
  type BoostCampaignRow,
  type PartnerRow,
  type PaymentRow,
  type PricingPackageRow,
} from "../schema.js";
import {
  InvalidPackageError,
  SlotFullError,
  pickSlotMaxCapacity,
  resolveSlotMaxCapacity,
} from "./campaigns.js";
import { buildPackageSlug, buildSeedPricingPackages } from "./settings.js";

const MS_PER_DAY = 86_400_000;
const TRAILING_WINDOW_DAYS = 30;
const EXPIRING_SOON_DAYS = 7;
const TOP_DISTRICTS_LIMIT = 5;
const RECENT_AUDIT_LOGS_LIMIT = 10;

export interface ExecutiveCampaignInput {
  id: string;
  districtSlug: string;
  partnerId: string;
  status: string;
  startsAt: Date | null;
  endsAt: Date | null;
}

export interface ExecutivePaymentInput {
  campaignId: string;
  amountBdt: number;
  status: string;
  createdAt: Date;
  verifiedAt?: Date | null;
}

export interface ExecutiveEventInput {
  campaignId: string;
  eventDate: string;
  impressions: number;
  clicks: number;
}

export interface TopDistrictKpi {
  districtSlug: string;
  activeCampaigns: number;
  impressions30d: number;
  clicks30d: number;
  revenueBdt30d: number;
  partnerNames: string[];
}

export interface RecentAuditLogEntry {
  id: string;
  adminUserId: string | null;
  adminName: string | null;
  adminEmail: string | null;
  action: string;
  targetType: string;
  targetId: string;
  diffJson: Record<string, unknown>;
  ipHash: string;
  createdAt: Date;
}

export interface ExecutiveKpis {
  activeCampaigns: number;
  pendingApprovals: number;
  monthlyRevenueBdt: number;
  impressions30d: number;
  clicks30d: number;
  ctrPct: number;
  expiringSoonCount: number;
  openProposalsCount: number;
  topDistricts: TopDistrictKpi[];
  recentAuditLogs: RecentAuditLogEntry[];
}

export interface ComputeExecutiveMetricsInput {
  campaigns: readonly ExecutiveCampaignInput[];
  verifiedPayments: readonly ExecutivePaymentInput[];
  events: readonly ExecutiveEventInput[];
  openProposalsCount: number;
  partnerNamesById: ReadonlyMap<string, string> | Record<string, string>;
  recentAuditLogs?: readonly RecentAuditLogEntry[];
  now?: Date;
}

export interface WriteAuditLogInput {
  adminUserId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  diffJson?: Record<string, unknown>;
  ipHash?: string;
}

export interface AdminNavCounts {
  pendingApprovals: number;
  openProposals: number;
}

function lookupPartnerName(
  partnerNamesById: ReadonlyMap<string, string> | Record<string, string>,
  partnerId: string,
): string | null {
  if (partnerNamesById instanceof Map) {
    return partnerNamesById.get(partnerId) ?? null;
  }
  const record = partnerNamesById as Record<string, string>;
  const name = record[partnerId];
  return typeof name === "string" && name.trim() ? name : null;
}

function isCampaignActiveAt(campaign: ExecutiveCampaignInput, nowMs: number): boolean {
  if (campaign.status !== "active") {
    return false;
  }
  if (campaign.startsAt && campaign.startsAt.getTime() > nowMs) {
    return false;
  }
  if (campaign.endsAt && campaign.endsAt.getTime() <= nowMs) {
    return false;
  }
  return true;
}

/**
 * Pure executive KPI calculator over campaigns, payments, 30-day placement events, and open proposals.
 */
export function computeExecutiveMetrics(input: ComputeExecutiveMetricsInput): ExecutiveKpis {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const thirtyDaysAgoMs = nowMs - TRAILING_WINDOW_DAYS * MS_PER_DAY;
  const sevenDaysAheadMs = nowMs + EXPIRING_SOON_DAYS * MS_PER_DAY;
  const cutoffDateStr = new Date(thirtyDaysAgoMs).toISOString().slice(0, 10);
  const nowDateStr = now.toISOString().slice(0, 10);

  let activeCampaigns = 0;
  let pendingApprovals = 0;
  let expiringSoonCount = 0;

  const campaignDistrictById = new Map<string, string>();
  const districtStats = new Map<string, TopDistrictKpi>();

  const ensureDistrict = (districtSlug: string): TopDistrictKpi => {
    let entry = districtStats.get(districtSlug);
    if (!entry) {
      entry = {
        districtSlug,
        activeCampaigns: 0,
        impressions30d: 0,
        clicks30d: 0,
        revenueBdt30d: 0,
        partnerNames: [],
      };
      districtStats.set(districtSlug, entry);
    }
    return entry;
  };

  for (const campaign of input.campaigns) {
    campaignDistrictById.set(campaign.id, campaign.districtSlug);

    if (campaign.status === "pending_review") {
      pendingApprovals += 1;
    }

    if (isCampaignActiveAt(campaign, nowMs)) {
      activeCampaigns += 1;
      if (campaign.endsAt && campaign.endsAt.getTime() <= sevenDaysAheadMs) {
        expiringSoonCount += 1;
      }

      const district = ensureDistrict(campaign.districtSlug);
      district.activeCampaigns += 1;
      const partnerName = lookupPartnerName(input.partnerNamesById, campaign.partnerId);
      if (partnerName && !district.partnerNames.includes(partnerName)) {
        district.partnerNames.push(partnerName);
      }
    }
  }

  let monthlyRevenueBdt = 0;
  for (const payment of input.verifiedPayments) {
    if (payment.status !== "verified") {
      continue;
    }
    const createdMs = payment.createdAt.getTime();
    if (createdMs < thirtyDaysAgoMs || createdMs > nowMs) {
      continue;
    }
    const amount = Number(payment.amountBdt ?? 0);
    if (!Number.isFinite(amount)) {
      continue;
    }
    monthlyRevenueBdt += amount;

    const districtSlug = campaignDistrictById.get(payment.campaignId);
    if (districtSlug) {
      ensureDistrict(districtSlug).revenueBdt30d += amount;
    }
  }

  let impressions30d = 0;
  let clicks30d = 0;
  for (const ev of input.events) {
    if (ev.eventDate < cutoffDateStr || ev.eventDate > nowDateStr) {
      continue;
    }
    const impressions = Math.max(0, Number(ev.impressions ?? 0));
    const clicks = Math.max(0, Number(ev.clicks ?? 0));
    impressions30d += impressions;
    clicks30d += clicks;

    const districtSlug = campaignDistrictById.get(ev.campaignId);
    if (districtSlug) {
      const district = ensureDistrict(districtSlug);
      district.impressions30d += impressions;
      district.clicks30d += clicks;
    }
  }

  const ctrPct = impressions30d > 0 ? Number(((clicks30d / impressions30d) * 100).toFixed(2)) : 0;

  const topDistricts = Array.from(districtStats.values())
    .filter((d) => d.activeCampaigns > 0 || d.clicks30d > 0 || d.revenueBdt30d > 0)
    .sort((a, b) => {
      if (b.activeCampaigns !== a.activeCampaigns) {
        return b.activeCampaigns - a.activeCampaigns;
      }
      if (b.revenueBdt30d !== a.revenueBdt30d) {
        return b.revenueBdt30d - a.revenueBdt30d;
      }
      if (b.clicks30d !== a.clicks30d) {
        return b.clicks30d - a.clicks30d;
      }
      return a.districtSlug.localeCompare(b.districtSlug);
    })
    .slice(0, TOP_DISTRICTS_LIMIT);

  return {
    activeCampaigns,
    pendingApprovals,
    monthlyRevenueBdt,
    impressions30d,
    clicks30d,
    ctrPct,
    expiringSoonCount,
    openProposalsCount: Math.max(0, Math.floor(input.openProposalsCount)),
    topDistricts,
    recentAuditLogs: input.recentAuditLogs ? [...input.recentAuditLogs] : [],
  };
}

/**
 * Queries Neon for live executive metrics, top 5 performing districts, and the 10 most recent audit entries.
 */
export async function getExecutiveKpis(db: DbLike, now: Date = new Date()): Promise<ExecutiveKpis> {
  const thirtyDaysAgo = new Date(now.getTime() - TRAILING_WINDOW_DAYS * MS_PER_DAY);
  const cutoffDateStr = thirtyDaysAgo.toISOString().slice(0, 10);

  const [campaigns, verifiedPayments, events, openProposals, partnerRows, auditRows] =
    await Promise.all([
      db
        .select({
          id: boostCampaigns.id,
          districtSlug: boostCampaigns.districtSlug,
          partnerId: boostCampaigns.partnerId,
          status: boostCampaigns.status,
          startsAt: boostCampaigns.startsAt,
          endsAt: boostCampaigns.endsAt,
        })
        .from(boostCampaigns),
      db
        .select({
          campaignId: payments.campaignId,
          amountBdt: payments.amountBdt,
          status: payments.status,
          createdAt: payments.createdAt,
          verifiedAt: payments.verifiedAt,
        })
        .from(payments)
        .where(and(eq(payments.status, "verified"), gte(payments.createdAt, thirtyDaysAgo))),
      db
        .select({
          campaignId: placementEventsDaily.campaignId,
          eventDate: placementEventsDaily.eventDate,
          impressions: placementEventsDaily.impressions,
          clicks: placementEventsDaily.clicks,
        })
        .from(placementEventsDaily)
        .where(gte(placementEventsDaily.eventDate, cutoffDateStr)),
      db
        .select({
          id: autonomousProposals.id,
          status: autonomousProposals.status,
        })
        .from(autonomousProposals)
        .where(eq(autonomousProposals.status, "open")),
      db
        .select({
          id: partners.id,
          nameEn: partners.nameEn,
        })
        .from(partners),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(RECENT_AUDIT_LOGS_LIMIT),
    ]);

  const partnerNamesById = new Map<string, string>();
  for (const partner of partnerRows) {
    partnerNamesById.set(partner.id, partner.nameEn);
  }

  const adminIds = Array.from(
    new Set(
      auditRows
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

  const recentAuditLogs: RecentAuditLogEntry[] = auditRows
    .slice(0, RECENT_AUDIT_LOGS_LIMIT)
    .map((row) => {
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

  const openProposalsCount = openProposals.filter((row) => row.status === "open").length;

  return computeExecutiveMetrics({
    campaigns,
    verifiedPayments,
    events,
    openProposalsCount,
    partnerNamesById,
    recentAuditLogs,
    now,
  });
}

/**
 * Fetches live badge counts for pending payment approvals and open autonomous proposals.
 */
export async function getAdminNavCounts(db: DbLike): Promise<AdminNavCounts> {
  const [pendingCampaignRows, openProposalRows] = await Promise.all([
    db
      .select({ id: boostCampaigns.id, status: boostCampaigns.status })
      .from(boostCampaigns)
      .where(eq(boostCampaigns.status, "pending_review")),
    db
      .select({ id: autonomousProposals.id, status: autonomousProposals.status })
      .from(autonomousProposals)
      .where(eq(autonomousProposals.status, "open")),
  ]);

  return {
    pendingApprovals: pendingCampaignRows.filter((row) => row.status === "pending_review").length,
    openProposals: openProposalRows.filter((row) => row.status === "open").length,
  };
}

/**
 * Appends an immutable entry to `audit_logs` for admin mutations and automated jobs.
 */
export async function writeAuditLog(db: DbLike, entry: WriteAuditLogInput): Promise<void> {
  await db.insert(auditLogs).values({
    adminUserId: entry.adminUserId ?? null,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    diffJson: entry.diffJson ?? {},
    ipHash: entry.ipHash?.trim() || "system",
  });
}

export class InvalidCampaignStateError extends Error {
  readonly code = "INVALID_CAMPAIGN_STATE" as const;
  readonly currentStatus: string;

  constructor(message: string, currentStatus: string) {
    super(message);
    this.name = "InvalidCampaignStateError";
    this.currentStatus = currentStatus;
  }
}

export class CampaignNotFoundError extends Error {
  readonly code = "CAMPAIGN_NOT_FOUND" as const;

  constructor(campaignId: string) {
    super(`Campaign ${campaignId} not found`);
    this.name = "CampaignNotFoundError";
  }
}

export class InvalidManualCampaignUrlError extends Error {
  readonly code = "INVALID_URL" as const;

  constructor(field: string) {
    super(`${field} must be a valid https:// URL`);
    this.name = "InvalidManualCampaignUrlError";
  }
}

export interface PendingApprovalItem {
  campaign: {
    id: string;
    trackingCode: string;
    districtSlug: string;
    slot: BoostSlot;
    priorityWeight: number;
    status: string;
    createdAt: Date;
  };
  partner: {
    id: string;
    category: PartnerCategoryKind;
    nameEn: string;
    nameBn: string;
    taglineEn: string;
    taglineBn: string;
    addressEn: string;
    addressBn: string;
    priceRangeBdt: string;
    phone: string;
    whatsapp: string | null;
    mapsUrl: string | null;
    websiteUrl: string | null;
    imageUrl: string | null;
    ownerName: string;
    ownerEmail: string | null;
    ownerPhone: string;
  };
  package: {
    id: string;
    slug: string;
    nameEn: string;
    nameBn: string;
    durationDays: number;
    priceBdt: number;
  };
  payment: {
    id: string;
    provider: PaymentProvider;
    amountBdt: number;
    senderNumber: string | null;
    trxId: string | null;
    status: string;
    createdAt: Date;
  } | null;
  slotUsage: {
    usedSlots: number;
    maxSlots: number;
    available: boolean;
    nextAvailableAt: Date | null;
  };
}

export interface ApproveCampaignParams {
  campaignId: string;
  adminUserId: string;
  ipHash?: string;
  notes?: string;
  now?: Date;
}

export interface ApproveCampaignResult {
  campaignId: string;
  trackingCode: string;
  partnerId: string;
  paymentId: string | null;
  status: "active";
  startsAt: Date;
  endsAt: Date;
}

export interface RejectCampaignParams {
  campaignId: string;
  adminUserId: string;
  reason: string;
  ipHash?: string;
  now?: Date;
}

export interface RejectCampaignResult {
  campaignId: string;
  trackingCode: string;
  paymentId: string | null;
  status: "rejected";
  reason: string;
}

export interface AdminCampaignFilters {
  districtSlug?: string;
  status?: string;
  search?: string;
}

export interface AdminCampaignListItem {
  id: string;
  trackingCode: string;
  districtSlug: string;
  slot: BoostSlot;
  priorityWeight: number;
  status: string;
  rejectionReason: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  partner: {
    id: string;
    nameEn: string;
    nameBn: string;
    category: PartnerCategoryKind;
    phone: string;
    ownerName: string;
    ownerPhone: string;
    verified: boolean;
  };
  package: {
    id: string;
    slug: string;
    nameEn: string;
    durationDays: number;
    priceBdt: number;
  };
  payment: {
    id: string;
    provider: PaymentProvider;
    amountBdt: number;
    trxId: string | null;
    status: string;
  } | null;
  impressions30d: number;
  clicks30d: number;
  ctrPct: number;
}

export interface UpdateCampaignStateParams {
  campaignId: string;
  adminUserId: string;
  status?: "active" | "paused" | "expired";
  priorityWeight?: number;
  extendDays?: number;
  ipHash?: string;
  now?: Date;
}

export interface ManualCampaignPartnerInput {
  category: PartnerCategoryKind;
  nameEn?: string;
  nameBn?: string;
  taglineEn?: string;
  taglineBn?: string;
  addressEn?: string;
  addressBn?: string;
  priceRangeBdt: string;
  phone: string;
  whatsapp?: string | null;
  mapsUrl?: string | null;
  websiteUrl?: string | null;
  imageUrl?: string | null;
  ownerName: string;
  ownerEmail?: string | null;
  ownerPhone: string;
}

export interface CreateManualCampaignParams {
  partner: ManualCampaignPartnerInput;
  districtSlug: OfficialDistrictSlug;
  slot: BoostSlot;
  durationDays: number;
  priorityWeight?: number;
  notes?: string;
  adminUserId: string;
  ipHash?: string;
  now?: Date;
}

export interface CreateManualCampaignResult {
  campaignId: string;
  trackingCode: string;
  partnerId: string;
  paymentId: string;
  status: "active";
  startsAt: Date;
  endsAt: Date;
}

function isLiveActiveCampaignRow(
  row: { status: string; startsAt: Date | null; endsAt: Date | null },
  nowMs: number,
): boolean {
  if (row.status !== "active") {
    return false;
  }
  if (row.startsAt && row.startsAt.getTime() > nowMs) {
    return false;
  }
  if (row.endsAt && row.endsAt.getTime() <= nowMs) {
    return false;
  }
  return true;
}

async function countActiveSlotsForDistrictSlot(
  db: DbLike,
  districtSlug: string,
  slot: BoostSlot,
  now: Date,
  excludeCampaignId?: string,
): Promise<{ usedSlots: number; maxSlots: number; nextAvailableAt: Date | null }> {
  const tier = getDistrictPricingTier(districtSlug);
  const nowMs = now.getTime();
  const [maxSlots, rows] = await Promise.all([
    resolveSlotMaxCapacity(db, tier, slot),
    db
      .select({
        id: boostCampaigns.id,
        districtSlug: boostCampaigns.districtSlug,
        slot: boostCampaigns.slot,
        status: boostCampaigns.status,
        startsAt: boostCampaigns.startsAt,
        endsAt: boostCampaigns.endsAt,
      })
      .from(boostCampaigns)
      .where(
        and(
          eq(boostCampaigns.districtSlug, districtSlug),
          eq(boostCampaigns.slot, slot),
          eq(boostCampaigns.status, "active"),
        ),
      ),
  ]);

  const activeMatching = rows.filter((row) => {
    if (excludeCampaignId && row.id === excludeCampaignId) {
      return false;
    }
    if (row.districtSlug !== districtSlug || row.slot !== slot) {
      return false;
    }
    return isLiveActiveCampaignRow(row, nowMs);
  });

  const usedSlots = activeMatching.length;
  let nextAvailableAt: Date | null = null;
  if (usedSlots >= maxSlots) {
    let earliestMs = Number.POSITIVE_INFINITY;
    for (const row of activeMatching) {
      if (row.endsAt && row.endsAt.getTime() > nowMs && row.endsAt.getTime() < earliestMs) {
        earliestMs = row.endsAt.getTime();
        nextAvailableAt = row.endsAt;
      }
    }
  }

  return { usedSlots, maxSlots, nextAvailableAt };
}

function selectLatestPayment(rows: readonly PaymentRow[]): PaymentRow | null {
  if (rows.length === 0) {
    return null;
  }
  const sorted = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return sorted.find((p) => p.status === "pending") ?? sorted[0] ?? null;
}

function validateOptionalHttpsUrl(raw: string | null | undefined, field: string): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return null;
  }
  const parsed = SafeHttpsUrlSchema.safeParse(trimmed);
  if (!parsed.success) {
    throw new InvalidManualCampaignUrlError(field);
  }
  return parsed.data;
}

/**
 * Lists all `pending_review` boost campaigns joined with partner, package, latest payment,
 * and live `(districtSlug, slot)` occupancy counts.
 */
export async function listPendingApprovals(
  db: DbLike,
  now: Date = new Date(),
): Promise<PendingApprovalItem[]> {
  const pendingRows = await db
    .select()
    .from(boostCampaigns)
    .where(eq(boostCampaigns.status, "pending_review"))
    .orderBy(asc(boostCampaigns.createdAt));

  const pendingCampaigns = pendingRows.filter((row) => row.status === "pending_review");
  if (pendingCampaigns.length === 0) {
    return [];
  }

  pendingCampaigns.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const partnerIds = Array.from(new Set(pendingCampaigns.map((c) => c.partnerId)));
  const packageIds = Array.from(new Set(pendingCampaigns.map((c) => c.packageId)));
  const campaignIds = pendingCampaigns.map((c) => c.id);

  const [partnerRows, packageRows, allPackageRows, paymentRows, activeCampaignRows] =
    await Promise.all([
      db.select().from(partners).where(inArray(partners.id, partnerIds)),
      db.select().from(pricingPackages).where(inArray(pricingPackages.id, packageIds)),
      db
        .select({
          districtTier: pricingPackages.districtTier,
          slot: pricingPackages.slot,
          maxSlotsPerDistrict: pricingPackages.maxSlotsPerDistrict,
          isActive: pricingPackages.isActive,
        })
        .from(pricingPackages),
      db
        .select()
        .from(payments)
        .where(inArray(payments.campaignId, campaignIds))
        .orderBy(desc(payments.createdAt)),
      db
        .select({
          id: boostCampaigns.id,
          districtSlug: boostCampaigns.districtSlug,
          slot: boostCampaigns.slot,
          status: boostCampaigns.status,
          startsAt: boostCampaigns.startsAt,
          endsAt: boostCampaigns.endsAt,
        })
        .from(boostCampaigns)
        .where(eq(boostCampaigns.status, "active")),
    ]);

  const partnerById = new Map<string, PartnerRow>();
  for (const row of partnerRows) {
    partnerById.set(row.id, row);
  }

  const packageById = new Map<string, PricingPackageRow>();
  for (const row of packageRows) {
    packageById.set(row.id, row);
  }

  const paymentsByCampaignId = new Map<string, PaymentRow[]>();
  for (const row of paymentRows) {
    const list = paymentsByCampaignId.get(row.campaignId) ?? [];
    list.push(row);
    paymentsByCampaignId.set(row.campaignId, list);
  }

  const nowMs = now.getTime();
  const activeByKey = new Map<string, Array<{ endsAt: Date | null }>>();
  for (const row of activeCampaignRows) {
    if (!isLiveActiveCampaignRow(row, nowMs)) {
      continue;
    }
    const key = `${row.districtSlug}:${row.slot}`;
    const list = activeByKey.get(key) ?? [];
    list.push({ endsAt: row.endsAt });
    activeByKey.set(key, list);
  }

  const items: PendingApprovalItem[] = [];
  for (const campaign of pendingCampaigns) {
    const partner = partnerById.get(campaign.partnerId);
    const pkg = packageById.get(campaign.packageId);
    if (!partner || !pkg) {
      continue;
    }
    const latestPayment = selectLatestPayment(paymentsByCampaignId.get(campaign.id) ?? []);
    const key = `${campaign.districtSlug}:${campaign.slot}`;
    const activeRowsForSlot = activeByKey.get(key) ?? [];
    const maxSlots = pickSlotMaxCapacity(
      allPackageRows,
      getDistrictPricingTier(campaign.districtSlug),
      campaign.slot,
    );
    const usedSlots = activeRowsForSlot.length;
    let nextAvailableAt: Date | null = null;
    if (usedSlots >= maxSlots) {
      let earliestMs = Number.POSITIVE_INFINITY;
      for (const row of activeRowsForSlot) {
        if (row.endsAt && row.endsAt.getTime() > nowMs && row.endsAt.getTime() < earliestMs) {
          earliestMs = row.endsAt.getTime();
          nextAvailableAt = row.endsAt;
        }
      }
    }

    items.push({
      campaign: {
        id: campaign.id,
        trackingCode: campaign.trackingCode,
        districtSlug: campaign.districtSlug,
        slot: campaign.slot,
        priorityWeight: campaign.priorityWeight,
        status: campaign.status,
        createdAt: campaign.createdAt,
      },
      partner: {
        id: partner.id,
        category: partner.category,
        nameEn: partner.nameEn,
        nameBn: partner.nameBn,
        taglineEn: partner.taglineEn,
        taglineBn: partner.taglineBn,
        addressEn: partner.addressEn,
        addressBn: partner.addressBn,
        priceRangeBdt: partner.priceRangeBdt,
        phone: partner.phone,
        whatsapp: partner.whatsapp ?? null,
        mapsUrl: partner.mapsUrl ?? null,
        websiteUrl: partner.websiteUrl ?? null,
        imageUrl: partner.imageUrl ?? null,
        ownerName: partner.ownerName,
        ownerEmail: partner.ownerEmail ?? null,
        ownerPhone: partner.ownerPhone,
      },
      package: {
        id: pkg.id,
        slug: pkg.slug,
        nameEn: pkg.nameEn,
        nameBn: pkg.nameBn,
        durationDays: pkg.durationDays,
        priceBdt: pkg.priceBdt,
      },
      payment: latestPayment
        ? {
            id: latestPayment.id,
            provider: latestPayment.provider,
            amountBdt: latestPayment.amountBdt,
            senderNumber: latestPayment.senderNumber ?? null,
            trxId: latestPayment.trxId ?? null,
            status: latestPayment.status,
            createdAt: latestPayment.createdAt,
          }
        : null,
      slotUsage: {
        usedSlots,
        maxSlots,
        available: usedSlots < maxSlots,
        nextAvailableAt,
      },
    });
  }

  return items;
}

/**
 * Atomically verifies pending payment, verifies partner, re-checks active slot capacity,
 * activates a `pending_review` boost campaign, and writes an `audit_logs` entry.
 */
export async function approveCampaignTransaction(
  db: DbLike,
  params: ApproveCampaignParams,
): Promise<ApproveCampaignResult> {
  const now = params.now ?? new Date();
  const cleanNotes = params.notes?.trim() || null;

  return db.transaction(async (tx) => {
    const campaignRows = await tx
      .select()
      .from(boostCampaigns)
      .where(eq(boostCampaigns.id, params.campaignId));
    const campaign = campaignRows.find((row) => row.id === params.campaignId);

    if (!campaign) {
      throw new CampaignNotFoundError(params.campaignId);
    }
    if (campaign.status !== "pending_review") {
      throw new InvalidCampaignStateError(
        `Campaign ${campaign.trackingCode} is in ${campaign.status} state and cannot be approved`,
        campaign.status,
      );
    }

    const slotCheck = await countActiveSlotsForDistrictSlot(
      tx,
      campaign.districtSlug,
      campaign.slot,
      now,
      campaign.id,
    );
    if (slotCheck.usedSlots >= slotCheck.maxSlots) {
      throw new SlotFullError(
        campaign.districtSlug,
        campaign.slot,
        slotCheck.usedSlots,
        slotCheck.maxSlots,
        slotCheck.nextAvailableAt,
      );
    }

    const [pkgRows, paymentRows] = await Promise.all([
      tx.select().from(pricingPackages).where(eq(pricingPackages.id, campaign.packageId)),
      tx
        .select()
        .from(payments)
        .where(eq(payments.campaignId, campaign.id))
        .orderBy(desc(payments.createdAt)),
    ]);

    const pkg = pkgRows.find((row) => row.id === campaign.packageId);
    const durationDays = pkg?.durationDays ?? 30;
    const campaignPayments = paymentRows.filter((row) => row.campaignId === campaign.id);
    const pendingPayment = campaignPayments.find((row) => row.status === "pending") ?? null;

    if (pendingPayment) {
      await tx
        .update(payments)
        .set({
          status: "verified",
          verifiedBy: params.adminUserId,
          verifiedAt: now,
          ...(cleanNotes ? { notes: cleanNotes } : {}),
        })
        .where(eq(payments.id, pendingPayment.id));
    }

    await tx
      .update(partners)
      .set({
        verified: true,
        updatedAt: now,
      })
      .where(eq(partners.id, campaign.partnerId));

    const startsAt = now;
    const endsAt = new Date(now.getTime() + durationDays * MS_PER_DAY);

    await tx
      .update(boostCampaigns)
      .set({
        status: "active",
        startsAt,
        endsAt,
        rejectionReason: null,
        updatedAt: now,
      })
      .where(eq(boostCampaigns.id, campaign.id));

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "campaign.approve",
      targetType: "boost_campaign",
      targetId: campaign.id,
      diffJson: {
        trackingCode: campaign.trackingCode,
        districtSlug: campaign.districtSlug,
        slot: campaign.slot,
        previousStatus: campaign.status,
        nextStatus: "active",
        paymentId: pendingPayment?.id ?? null,
        trxId: pendingPayment?.trxId ?? null,
        notes: cleanNotes,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      },
      ipHash: params.ipHash,
    });

    return {
      campaignId: campaign.id,
      trackingCode: campaign.trackingCode,
      partnerId: campaign.partnerId,
      paymentId: pendingPayment?.id ?? null,
      status: "active",
      startsAt,
      endsAt,
    };
  });
}

/**
 * Atomically rejects a `pending_review` boost campaign, marks pending payment `failed`,
 * stores `rejectionReason`, and writes an `audit_logs` entry.
 */
export async function rejectCampaignTransaction(
  db: DbLike,
  params: RejectCampaignParams,
): Promise<RejectCampaignResult> {
  const now = params.now ?? new Date();
  const reason = params.reason.trim();
  if (!reason) {
    throw new Error("Rejection reason is required");
  }

  return db.transaction(async (tx) => {
    const campaignRows = await tx
      .select()
      .from(boostCampaigns)
      .where(eq(boostCampaigns.id, params.campaignId));
    const campaign = campaignRows.find((row) => row.id === params.campaignId);

    if (!campaign) {
      throw new CampaignNotFoundError(params.campaignId);
    }
    if (campaign.status !== "pending_review") {
      throw new InvalidCampaignStateError(
        `Campaign ${campaign.trackingCode} is in ${campaign.status} state and cannot be rejected`,
        campaign.status,
      );
    }

    const paymentRows = await tx
      .select()
      .from(payments)
      .where(eq(payments.campaignId, campaign.id))
      .orderBy(desc(payments.createdAt));
    const campaignPayments = paymentRows.filter((row) => row.campaignId === campaign.id);
    const pendingPayment = campaignPayments.find((row) => row.status === "pending") ?? null;

    if (pendingPayment) {
      await tx
        .update(payments)
        .set({
          status: "failed",
          verifiedBy: params.adminUserId,
          verifiedAt: now,
          notes: reason,
        })
        .where(eq(payments.id, pendingPayment.id));
    }

    await tx
      .update(boostCampaigns)
      .set({
        status: "rejected",
        rejectionReason: reason,
        updatedAt: now,
      })
      .where(eq(boostCampaigns.id, campaign.id));

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "campaign.reject",
      targetType: "boost_campaign",
      targetId: campaign.id,
      diffJson: {
        trackingCode: campaign.trackingCode,
        districtSlug: campaign.districtSlug,
        slot: campaign.slot,
        previousStatus: campaign.status,
        nextStatus: "rejected",
        reason,
        paymentId: pendingPayment?.id ?? null,
        trxId: pendingPayment?.trxId ?? null,
      },
      ipHash: params.ipHash,
    });

    return {
      campaignId: campaign.id,
      trackingCode: campaign.trackingCode,
      paymentId: pendingPayment?.id ?? null,
      status: "rejected",
      reason,
    };
  });
}

/**
 * Lists boost campaigns across all 64 districts joined with partner, package, latest payment,
 * and summed 30-day impressions, clicks, and CTR.
 */
const VALID_CAMPAIGN_STATUSES = new Set([
  "pending_payment",
  "pending_review",
  "scheduled",
  "active",
  "paused",
  "expired",
  "rejected",
]);

const NON_MANAGEABLE_CAMPAIGN_STATUSES = new Set(["pending_payment", "pending_review", "rejected"]);

const MANAGEABLE_TARGET_STATUSES = new Set(["active", "paused", "expired"]);

export async function listCampaigns(
  db: DbLike,
  filters: AdminCampaignFilters = {},
  now: Date = new Date(),
): Promise<AdminCampaignListItem[]> {
  const districtFilter = filters.districtSlug?.trim() || "";
  const statusFilter = filters.status?.trim() || "";
  const searchFilter = filters.search?.trim().toLowerCase() || "";

  if (statusFilter && statusFilter !== "all" && !VALID_CAMPAIGN_STATUSES.has(statusFilter)) {
    return [];
  }

  const cutoffDateStr = new Date(now.getTime() - TRAILING_WINDOW_DAYS * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);

  const conditions = [];
  if (districtFilter && districtFilter !== "all") {
    conditions.push(eq(boostCampaigns.districtSlug, districtFilter));
  }
  if (statusFilter && statusFilter !== "all") {
    conditions.push(eq(boostCampaigns.status, statusFilter as BoostCampaignRow["status"]));
  }

  const campaignQuery = db.select().from(boostCampaigns);
  const campaignRows =
    conditions.length > 0
      ? await campaignQuery.where(and(...conditions)).orderBy(desc(boostCampaigns.createdAt))
      : await campaignQuery.orderBy(desc(boostCampaigns.createdAt));

  const filteredCampaigns = campaignRows.filter((row) => {
    if (districtFilter && districtFilter !== "all" && row.districtSlug !== districtFilter) {
      return false;
    }
    if (statusFilter && statusFilter !== "all" && row.status !== statusFilter) {
      return false;
    }
    return true;
  });

  if (filteredCampaigns.length === 0) {
    return [];
  }

  const partnerIds = Array.from(new Set(filteredCampaigns.map((c) => c.partnerId)));
  const packageIds = Array.from(new Set(filteredCampaigns.map((c) => c.packageId)));
  const campaignIds = filteredCampaigns.map((c) => c.id);

  const [partnerRows, packageRows, paymentRows, eventRows] = await Promise.all([
    db.select().from(partners).where(inArray(partners.id, partnerIds)),
    db.select().from(pricingPackages).where(inArray(pricingPackages.id, packageIds)),
    db
      .select()
      .from(payments)
      .where(inArray(payments.campaignId, campaignIds))
      .orderBy(desc(payments.createdAt)),
    db
      .select()
      .from(placementEventsDaily)
      .where(
        and(
          inArray(placementEventsDaily.campaignId, campaignIds),
          gte(placementEventsDaily.eventDate, cutoffDateStr),
        ),
      ),
  ]);

  const partnerById = new Map<string, PartnerRow>();
  for (const row of partnerRows) {
    partnerById.set(row.id, row);
  }

  const packageById = new Map<string, PricingPackageRow>();
  for (const row of packageRows) {
    packageById.set(row.id, row);
  }

  const paymentsByCampaignId = new Map<string, PaymentRow[]>();
  for (const row of paymentRows) {
    const list = paymentsByCampaignId.get(row.campaignId) ?? [];
    list.push(row);
    paymentsByCampaignId.set(row.campaignId, list);
  }

  const eventsByCampaignId = new Map<string, { impressions: number; clicks: number }>();
  for (const ev of eventRows) {
    if (ev.eventDate < cutoffDateStr) {
      continue;
    }
    const agg = eventsByCampaignId.get(ev.campaignId) ?? { impressions: 0, clicks: 0 };
    agg.impressions += Math.max(0, Number(ev.impressions ?? 0));
    agg.clicks += Math.max(0, Number(ev.clicks ?? 0));
    eventsByCampaignId.set(ev.campaignId, agg);
  }

  const items: AdminCampaignListItem[] = [];
  for (const campaign of filteredCampaigns) {
    const partner = partnerById.get(campaign.partnerId);
    const pkg = packageById.get(campaign.packageId);
    if (!partner || !pkg) {
      continue;
    }

    const latestPayment = selectLatestPayment(paymentsByCampaignId.get(campaign.id) ?? []);
    if (searchFilter) {
      const haystack = [
        campaign.trackingCode,
        campaign.districtSlug,
        partner.nameEn,
        partner.nameBn,
        partner.ownerName,
        partner.phone,
        latestPayment?.trxId ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(searchFilter)) {
        continue;
      }
    }

    const metrics = eventsByCampaignId.get(campaign.id) ?? { impressions: 0, clicks: 0 };
    const ctrPct =
      metrics.impressions > 0
        ? Number(((metrics.clicks / metrics.impressions) * 100).toFixed(2))
        : 0;

    items.push({
      id: campaign.id,
      trackingCode: campaign.trackingCode,
      districtSlug: campaign.districtSlug,
      slot: campaign.slot,
      priorityWeight: campaign.priorityWeight,
      status: campaign.status,
      rejectionReason: campaign.rejectionReason ?? null,
      startsAt: campaign.startsAt ?? null,
      endsAt: campaign.endsAt ?? null,
      createdAt: campaign.createdAt,
      updatedAt: campaign.updatedAt,
      partner: {
        id: partner.id,
        nameEn: partner.nameEn,
        nameBn: partner.nameBn,
        category: partner.category,
        phone: partner.phone,
        ownerName: partner.ownerName,
        ownerPhone: partner.ownerPhone,
        verified: partner.verified,
      },
      package: {
        id: pkg.id,
        slug: pkg.slug,
        nameEn: pkg.nameEn,
        durationDays: pkg.durationDays,
        priceBdt: pkg.priceBdt,
      },
      payment: latestPayment
        ? {
            id: latestPayment.id,
            provider: latestPayment.provider,
            amountBdt: latestPayment.amountBdt,
            trxId: latestPayment.trxId ?? null,
            status: latestPayment.status,
          }
        : null,
      impressions30d: metrics.impressions,
      clicks30d: metrics.clicks,
      ctrPct,
    });
  }

  items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return items;
}

/**
 * Updates campaign lifecycle state (pause, resume, expire), priority weight, or end-date extension,
 * enforcing slot capacity before activating and recording an immutable audit entry.
 */
export async function updateCampaignState(
  db: DbLike,
  params: UpdateCampaignStateParams,
): Promise<BoostCampaignRow> {
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const campaignRows = await tx
      .select()
      .from(boostCampaigns)
      .where(eq(boostCampaigns.id, params.campaignId));
    const campaign = campaignRows.find((row) => row.id === params.campaignId);

    if (!campaign) {
      throw new CampaignNotFoundError(params.campaignId);
    }

    if (NON_MANAGEABLE_CAMPAIGN_STATUSES.has(campaign.status)) {
      throw new InvalidCampaignStateError(
        `Campaign in ${campaign.status} state cannot be modified via campaign management`,
        campaign.status,
      );
    }

    if (params.status !== undefined && !MANAGEABLE_TARGET_STATUSES.has(params.status)) {
      throw new InvalidCampaignStateError(
        `Campaign status cannot be set to ${params.status} via campaign management`,
        campaign.status,
      );
    }

    const nextStatus = params.status ?? campaign.status;

    if (nextStatus === "active" && campaign.status !== "active") {
      const slotCheck = await countActiveSlotsForDistrictSlot(
        tx,
        campaign.districtSlug,
        campaign.slot,
        now,
        campaign.id,
      );
      if (slotCheck.usedSlots >= slotCheck.maxSlots) {
        throw new SlotFullError(
          campaign.districtSlug,
          campaign.slot,
          slotCheck.usedSlots,
          slotCheck.maxSlots,
          slotCheck.nextAvailableAt,
        );
      }
    }

    let nextEndsAt: Date | null = campaign.endsAt ?? null;
    if (params.extendDays !== undefined) {
      const days = Math.floor(params.extendDays);
      if (!Number.isFinite(days) || days < 1 || days > 365) {
        throw new Error("extendDays must be between 1 and 365");
      }
      const base =
        campaign.endsAt && campaign.endsAt.getTime() > now.getTime() ? campaign.endsAt : now;
      nextEndsAt = new Date(base.getTime() + days * MS_PER_DAY);
    } else if (nextStatus === "active" && (!nextEndsAt || nextEndsAt.getTime() <= now.getTime())) {
      const pkgRows = await tx
        .select()
        .from(pricingPackages)
        .where(eq(pricingPackages.id, campaign.packageId));
      const pkg = pkgRows.find((row) => row.id === campaign.packageId);
      const durationDays = pkg?.durationDays ?? 30;
      nextEndsAt = new Date(now.getTime() + durationDays * MS_PER_DAY);
    }

    const nextStartsAt = campaign.startsAt ?? (nextStatus === "active" ? now : null);
    const nextPriorityWeight =
      params.priorityWeight !== undefined
        ? Math.max(1, Math.min(1000, Math.floor(params.priorityWeight)))
        : campaign.priorityWeight;

    const updatedRows = await tx
      .update(boostCampaigns)
      .set({
        status: nextStatus,
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        priorityWeight: nextPriorityWeight,
        updatedAt: now,
      })
      .where(eq(boostCampaigns.id, campaign.id))
      .returning();

    const updated = updatedRows[0] ?? {
      ...campaign,
      status: nextStatus,
      startsAt: nextStartsAt,
      endsAt: nextEndsAt,
      priorityWeight: nextPriorityWeight,
      updatedAt: now,
    };

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "campaign.update",
      targetType: "boost_campaign",
      targetId: campaign.id,
      diffJson: {
        trackingCode: campaign.trackingCode,
        previousStatus: campaign.status,
        nextStatus,
        previousPriorityWeight: campaign.priorityWeight,
        nextPriorityWeight,
        previousEndsAt: campaign.endsAt ? campaign.endsAt.toISOString() : null,
        nextEndsAt: nextEndsAt ? nextEndsAt.toISOString() : null,
        extendDays: params.extendDays ?? null,
      },
      ipHash: params.ipHash,
    });

    return updated;
  });
}

/**
 * Creates a verified partner, complimentary `0 BDT` verified payment, and active boost campaign
 * atomically after validating URLs via `SafeHttpsUrlSchema` and checking live slot capacity.
 */
export async function createManualCampaign(
  db: DbLike,
  params: CreateManualCampaignParams,
): Promise<CreateManualCampaignResult> {
  const now = params.now ?? new Date();
  const durationDays = Math.floor(params.durationDays);
  if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > 365) {
    throw new InvalidPackageError("Campaign durationDays must be between 1 and 365");
  }

  const mapsUrl = validateOptionalHttpsUrl(params.partner.mapsUrl, "mapsUrl");
  const websiteUrl = validateOptionalHttpsUrl(params.partner.websiteUrl, "websiteUrl");
  const imageUrl = validateOptionalHttpsUrl(params.partner.imageUrl, "imageUrl");

  const tier = getDistrictPricingTier(params.districtSlug);
  const canonicalDays: BoostDurationDays =
    durationDays === 30 || durationDays === 90 || durationDays === 180
      ? getPackagePriceBdt(tier, params.slot, durationDays) !== null
        ? durationDays
        : 30
      : 30;
  const packageSlug = buildPackageSlug(tier, params.slot, canonicalDays);

  return db.transaction(async (tx) => {
    const slotCheck = await countActiveSlotsForDistrictSlot(
      tx,
      params.districtSlug,
      params.slot,
      now,
    );
    if (slotCheck.usedSlots >= slotCheck.maxSlots) {
      throw new SlotFullError(
        params.districtSlug,
        params.slot,
        slotCheck.usedSlots,
        slotCheck.maxSlots,
        slotCheck.nextAvailableAt,
      );
    }

    const existingPkgs = await tx
      .select()
      .from(pricingPackages)
      .where(eq(pricingPackages.slug, packageSlug));

    let pkg = existingPkgs.find((row) => row.slug === packageSlug);
    if (!pkg) {
      const seedPkg = buildSeedPricingPackages().find((item) => item.slug === packageSlug);
      if (!seedPkg) {
        throw new InvalidPackageError(`Package ${packageSlug} is not defined`);
      }
      const insertedPkgs = await tx
        .insert(pricingPackages)
        .values(seedPkg)
        .onConflictDoNothing()
        .returning();
      pkg = insertedPkgs[0];
      if (!pkg) {
        const reloaded = await tx
          .select()
          .from(pricingPackages)
          .where(eq(pricingPackages.slug, packageSlug));
        pkg = reloaded.find((row) => row.slug === packageSlug);
      }
      if (!pkg) {
        throw new InvalidPackageError(`Unable to resolve package ${packageSlug}`);
      }
    }

    const name = resolveBilingualTextFallback(params.partner.nameEn, params.partner.nameBn);
    const tagline = resolveBilingualTextFallback(
      params.partner.taglineEn,
      params.partner.taglineBn,
    );
    const address = resolveBilingualTextFallback(
      params.partner.addressEn,
      params.partner.addressBn,
    );

    const [partner] = await tx
      .insert(partners)
      .values({
        districtSlug: params.districtSlug,
        category: params.partner.category,
        nameEn: name.en,
        nameBn: name.bn,
        taglineEn: tagline.en,
        taglineBn: tagline.bn,
        addressEn: address.en,
        addressBn: address.bn,
        priceRangeBdt: params.partner.priceRangeBdt.trim(),
        phone: params.partner.phone.trim(),
        whatsapp: params.partner.whatsapp?.trim() || null,
        mapsUrl,
        websiteUrl,
        imageUrl,
        ownerName: params.partner.ownerName.trim(),
        ownerEmail: params.partner.ownerEmail?.trim() || null,
        ownerPhone: params.partner.ownerPhone.trim(),
        verified: true,
      })
      .returning();

    if (!partner) {
      throw new Error("Failed to insert partner record");
    }

    const trackingCode = generateTrackingCode(now);
    const startsAt = now;
    const endsAt = new Date(now.getTime() + durationDays * MS_PER_DAY);
    const priorityWeight =
      params.priorityWeight !== undefined
        ? Math.max(1, Math.min(1000, Math.floor(params.priorityWeight)))
        : 100;

    const [campaign] = await tx
      .insert(boostCampaigns)
      .values({
        trackingCode,
        partnerId: partner.id,
        packageId: pkg.id,
        districtSlug: params.districtSlug,
        slot: params.slot,
        priorityWeight,
        status: "active",
        startsAt,
        endsAt,
      })
      .returning();

    if (!campaign) {
      throw new Error("Failed to insert manual boost campaign record");
    }

    const cleanNotes = params.notes?.trim() || "Complimentary manual campaign";
    const [payment] = await tx
      .insert(payments)
      .values({
        campaignId: campaign.id,
        provider: "complimentary",
        amountBdt: 0,
        currency: "BDT",
        status: "verified",
        verifiedBy: params.adminUserId,
        verifiedAt: now,
        notes: cleanNotes,
      })
      .returning();

    if (!payment) {
      throw new Error("Failed to insert complimentary payment record");
    }

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "campaign.create_manual",
      targetType: "boost_campaign",
      targetId: campaign.id,
      diffJson: {
        trackingCode,
        districtSlug: params.districtSlug,
        slot: params.slot,
        durationDays,
        priorityWeight,
        partnerId: partner.id,
        partnerNameEn: name.en,
        paymentId: payment.id,
        notes: cleanNotes,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      },
      ipHash: params.ipHash,
    });

    return {
      campaignId: campaign.id,
      trackingCode,
      partnerId: partner.id,
      paymentId: payment.id,
      status: "active",
      startsAt,
      endsAt,
    };
  });
}
