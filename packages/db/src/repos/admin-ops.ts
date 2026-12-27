import { and, desc, eq, gte, inArray } from "drizzle-orm";
import type { DbLike } from "../client.js";
import {
  adminUsers,
  auditLogs,
  autonomousProposals,
  boostCampaigns,
  partners,
  payments,
  placementEventsDaily,
} from "../schema.js";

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
