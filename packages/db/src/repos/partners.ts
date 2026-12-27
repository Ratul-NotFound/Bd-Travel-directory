import type { BoostSlot, OfficialDistrictSlug, PaymentProvider } from "@64places/config";
import { desc, eq } from "drizzle-orm";
import type { DbLike } from "../client.js";
import {
  boostCampaigns,
  partners,
  payments,
  placementEventsDaily,
  pricingPackages,
} from "../schema.js";

export interface PartnerTrackingStatus {
  trackingCode: string;
  campaignId: string;
  districtSlug: OfficialDistrictSlug;
  slot: BoostSlot;
  status: string;
  rejectionReason: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  partner: {
    id: string;
    nameEn: string;
    nameBn: string;
    category: string;
    verified: boolean;
  };
  packageInfo: {
    slug: string;
    nameEn: string;
    nameBn: string;
    durationDays: number;
    priceBdt: number;
  };
  payment: {
    provider: PaymentProvider;
    amountBdt: number;
    currency: string;
    status: string;
    verifiedAt: Date | null;
  } | null;
  impressions: number;
  clicks: number;
  ctr: number;
}

/**
 * Looks up public campaign status, latest payment summary, and impression/click metrics by tracking code.
 */
export async function getPartnerStatusByTrackingCode(
  db: DbLike,
  trackingCode: string,
): Promise<PartnerTrackingStatus | null> {
  const normalizedCode = trackingCode.trim().toUpperCase();
  if (!normalizedCode) {
    return null;
  }

  const campaignRows = await db
    .select()
    .from(boostCampaigns)
    .where(eq(boostCampaigns.trackingCode, normalizedCode));

  const campaign = campaignRows.find((c) => c.trackingCode.toUpperCase() === normalizedCode);
  if (!campaign) {
    return null;
  }

  const [partnerRows, packageRows, paymentRows, eventRows] = await Promise.all([
    db.select().from(partners).where(eq(partners.id, campaign.partnerId)),
    db.select().from(pricingPackages).where(eq(pricingPackages.id, campaign.packageId)),
    db
      .select()
      .from(payments)
      .where(eq(payments.campaignId, campaign.id))
      .orderBy(desc(payments.createdAt)),
    db.select().from(placementEventsDaily).where(eq(placementEventsDaily.campaignId, campaign.id)),
  ]);

  const partner = partnerRows.find((p) => p.id === campaign.partnerId);
  const pkg = packageRows.find((p) => p.id === campaign.packageId);
  if (!partner || !pkg) {
    return null;
  }

  const latestPayment = paymentRows.find((p) => p.campaignId === campaign.id) ?? null;

  const campaignEvents = eventRows.filter((e) => e.campaignId === campaign.id);
  let impressions = 0;
  let clicks = 0;
  for (const ev of campaignEvents) {
    impressions += Number(ev.impressions ?? 0);
    clicks += Number(ev.clicks ?? 0);
  }
  const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;

  return {
    trackingCode: campaign.trackingCode,
    campaignId: campaign.id,
    districtSlug: campaign.districtSlug as OfficialDistrictSlug,
    slot: campaign.slot,
    status: campaign.status,
    rejectionReason: campaign.rejectionReason ?? null,
    startsAt: campaign.startsAt ?? null,
    endsAt: campaign.endsAt ?? null,
    createdAt: campaign.createdAt,
    partner: {
      id: partner.id,
      nameEn: partner.nameEn,
      nameBn: partner.nameBn,
      category: partner.category,
      verified: partner.verified,
    },
    packageInfo: {
      slug: pkg.slug,
      nameEn: pkg.nameEn,
      nameBn: pkg.nameBn,
      durationDays: pkg.durationDays,
      priceBdt: pkg.priceBdt,
    },
    payment: latestPayment
      ? {
          provider: latestPayment.provider,
          amountBdt: latestPayment.amountBdt,
          currency: latestPayment.currency,
          status: latestPayment.status,
          verifiedAt: latestPayment.verifiedAt ?? null,
        }
      : null,
    impressions,
    clicks,
    ctr,
  };
}
