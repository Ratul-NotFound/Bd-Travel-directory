import {
  FEATURED_PARTNER_DISCLOSURE,
  SLOT_MAX_CAPACITY,
  getDistrictPricingTier,
  getPackagePriceBdt,
  type BoostSlot,
  type DistrictPricingTier,
  type OfficialDistrictSlug,
} from "@64places/config";
import {
  PartnerApplyInputSchema,
  SafeHttpsUrlSchema,
  normalizeTrxId,
  resolveBilingualTextFallback,
  type PublicDistrictOverride,
  type PublicPlacedPartner,
  type PublicPlacementsResponse,
} from "@64places/schema";
import { and, asc, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { generateTrackingCode, type DbLike } from "../client.js";
import {
  boostCampaigns,
  partners,
  payments,
  pricingPackages,
  type BoostCampaignRow,
  type PartnerRow,
} from "../schema.js";
import { listActiveDistrictOverrides } from "./overrides.js";
import { findActiveOrPendingPaymentByTrxId } from "./payments.js";
import {
  buildPackageSlug,
  buildSeedPricingPackages,
  getPublicMonetizationSettings,
} from "./settings.js";

const MS_PER_DAY = 86_400_000;
const OCCUPYING_STATUSES = ["active", "pending_review", "scheduled"] as const;

export class InvalidPackageError extends Error {
  readonly code = "INVALID_PACKAGE" as const;

  constructor(message: string) {
    super(message);
    this.name = "InvalidPackageError";
  }
}

export class SlotFullError extends Error {
  readonly code = "SLOT_FULL" as const;
  readonly nextAvailableAt: Date | null;
  readonly usedSlots: number;
  readonly maxSlots: number;

  constructor(
    districtSlug: string,
    slot: BoostSlot,
    usedSlots: number,
    maxSlots: number,
    nextAvailableAt: Date | null,
  ) {
    super(`Slot ${slot} in ${districtSlug} is full (${usedSlots}/${maxSlots})`);
    this.name = "SlotFullError";
    this.usedSlots = usedSlots;
    this.maxSlots = maxSlots;
    this.nextAvailableAt = nextAvailableAt;
  }
}

export class DuplicateTrxIdError extends Error {
  readonly code = "DUPLICATE_TRX_ID" as const;
  readonly trxId: string;

  constructor(trxId: string) {
    super("This Transaction ID has already been submitted");
    this.name = "DuplicateTrxIdError";
    this.trxId = trxId;
  }
}

export interface SlotAvailability {
  available: boolean;
  usedSlots: number;
  maxSlots: number;
  nextAvailableAt: Date | null;
}

export interface SubmitPartnerApplicationResult {
  trackingCode: string;
  campaignId: string;
  paymentId: string;
  amountBdt: number;
  status: "pending_review" | "pending_payment";
  packageSlug: string;
}

export type VerifyGatewayPaymentResult =
  | { ok: true; campaignId: string; trackingCode: string; status: string }
  | { ok: false; reason: string };

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const rec = err as { code?: unknown; cause?: unknown };
  if (rec.code === "23505") {
    return true;
  }
  if (rec.cause && typeof rec.cause === "object") {
    return (rec.cause as { code?: unknown }).code === "23505";
  }
  return false;
}

function sanitizeOptionalHttpsUrl(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  const parsed = SafeHttpsUrlSchema.safeParse(url);
  return parsed.success ? parsed.data : null;
}

/**
 * Computes remaining slot capacity and earliest opening date from candidate campaign rows.
 */
export function computeSlotAvailability(
  campaigns: ReadonlyArray<{ status: string; startsAt: Date | null; endsAt: Date | null }>,
  maxSlots: number,
  now: Date = new Date(),
): SlotAvailability {
  const nowMs = now.getTime();
  const occupying = campaigns.filter((row) => {
    if (row.status === "pending_review") {
      return row.endsAt == null || row.endsAt.getTime() > nowMs;
    }
    if (row.status === "active" || row.status === "scheduled") {
      return row.endsAt == null || row.endsAt.getTime() > nowMs;
    }
    return false;
  });

  const usedSlots = occupying.length;
  const available = usedSlots < maxSlots;

  let nextAvailableAt: Date | null = null;
  if (!available) {
    let earliestMs = Number.POSITIVE_INFINITY;
    for (const row of occupying) {
      if (row.endsAt && row.endsAt.getTime() > nowMs && row.endsAt.getTime() < earliestMs) {
        earliestMs = row.endsAt.getTime();
        nextAvailableAt = row.endsAt;
      }
    }
  }

  return {
    available,
    usedSlots,
    maxSlots,
    nextAvailableAt,
  };
}

/**
 * Computes the effective max slot capacity for `(tier, slot)` from candidate `pricing_packages` rows.
 */
export function pickSlotMaxCapacity(
  rows: ReadonlyArray<{
    districtTier?: string | null;
    slot?: string | null;
    maxSlotsPerDistrict?: number | null;
    isActive?: boolean | null;
  }>,
  tier: DistrictPricingTier,
  slot: BoostSlot,
): number {
  const activeMatching = rows.filter(
    (row) =>
      row.districtTier === tier &&
      row.slot === slot &&
      row.isActive !== false &&
      typeof row.maxSlotsPerDistrict === "number" &&
      Number.isFinite(row.maxSlotsPerDistrict) &&
      row.maxSlotsPerDistrict > 0,
  );
  if (activeMatching.length === 0) {
    return SLOT_MAX_CAPACITY[slot];
  }
  return Math.max(...activeMatching.map((row) => row.maxSlotsPerDistrict as number));
}

/**
 * Resolves the effective max slot capacity for `(tier, slot)` from `pricing_packages`,
 * falling back to `SLOT_MAX_CAPACITY[slot]` when no active matching row exists.
 */
export async function resolveSlotMaxCapacity(
  db: DbLike,
  tier: DistrictPricingTier,
  slot: BoostSlot,
): Promise<number> {
  const rows = await db
    .select({
      districtTier: pricingPackages.districtTier,
      slot: pricingPackages.slot,
      maxSlotsPerDistrict: pricingPackages.maxSlotsPerDistrict,
      isActive: pricingPackages.isActive,
    })
    .from(pricingPackages)
    .where(and(eq(pricingPackages.districtTier, tier), eq(pricingPackages.slot, slot)));

  return pickSlotMaxCapacity(rows, tier, slot);
}

/**
 * Checks whether a district boost slot currently has remaining capacity.
 */
export async function checkSlotAvailability(
  db: DbLike,
  districtSlug: OfficialDistrictSlug,
  slot: BoostSlot,
  now: Date = new Date(),
): Promise<SlotAvailability> {
  const tier = getDistrictPricingTier(districtSlug);
  const [maxSlots, rows] = await Promise.all([
    resolveSlotMaxCapacity(db, tier, slot),
    db
      .select({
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
          inArray(boostCampaigns.status, [...OCCUPYING_STATUSES]),
        ),
      ),
  ]);

  const matching = rows.filter((row) => row.districtSlug === districtSlug && row.slot === slot);
  return computeSlotAvailability(matching, maxSlots, now);
}

/**
 * Validates and persists a merchant boost application atomically inside a DB transaction.
 */
export async function submitPartnerApplication(
  db: DbLike,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SubmitPartnerApplicationResult> {
  const input = PartnerApplyInputSchema.parse(rawInput);
  const tier = getDistrictPricingTier(input.districtSlug);
  const packageSlug = buildPackageSlug(tier, input.slot, input.durationDays);
  const canonicalPriceBdt = getPackagePriceBdt(tier, input.slot, input.durationDays);

  if (canonicalPriceBdt === null) {
    throw new InvalidPackageError(`Package ${packageSlug} is not available`);
  }

  const normalizedTrxId = input.trxId ? normalizeTrxId(input.trxId) : null;

  return db.transaction(async (tx) => {
    const availability = await checkSlotAvailability(tx, input.districtSlug, input.slot, now);
    if (!availability.available) {
      throw new SlotFullError(
        input.districtSlug,
        input.slot,
        availability.usedSlots,
        availability.maxSlots,
        availability.nextAvailableAt,
      );
    }

    if (normalizedTrxId) {
      const existingPayment = await findActiveOrPendingPaymentByTrxId(tx, normalizedTrxId);
      if (existingPayment) {
        throw new DuplicateTrxIdError(normalizedTrxId);
      }
    }

    const existingPkgs = await tx
      .select()
      .from(pricingPackages)
      .where(eq(pricingPackages.slug, packageSlug));

    let pkg = existingPkgs.find((row) => row.slug === packageSlug);
    if (pkg && !pkg.isActive) {
      throw new InvalidPackageError(`Package ${packageSlug} is currently inactive`);
    }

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

    const name = resolveBilingualTextFallback(input.nameEn, input.nameBn);
    const tagline = resolveBilingualTextFallback(input.taglineEn, input.taglineBn);
    const address = resolveBilingualTextFallback(input.addressEn, input.addressBn);

    const [partner] = await tx
      .insert(partners)
      .values({
        districtSlug: input.districtSlug,
        category: input.category,
        nameEn: name.en,
        nameBn: name.bn,
        taglineEn: tagline.en,
        taglineBn: tagline.bn,
        addressEn: address.en,
        addressBn: address.bn,
        priceRangeBdt: input.priceRangeBdt,
        phone: input.phone,
        whatsapp: input.whatsapp ?? null,
        mapsUrl: input.mapsUrl ?? null,
        websiteUrl: input.websiteUrl ?? null,
        imageUrl: input.imageUrl ?? null,
        ownerName: input.ownerName,
        ownerEmail: input.ownerEmail ?? null,
        ownerPhone: input.ownerPhone,
        verified: false,
      })
      .returning();

    if (!partner) {
      throw new Error("Failed to insert partner record");
    }

    const initialStatus: "pending_payment" | "pending_review" =
      input.paymentProvider === "sslcommerz" || input.paymentProvider === "stripe"
        ? "pending_payment"
        : "pending_review";

    const trackingCode = generateTrackingCode(now);

    const [campaign] = await tx
      .insert(boostCampaigns)
      .values({
        trackingCode,
        partnerId: partner.id,
        packageId: pkg.id,
        districtSlug: input.districtSlug,
        slot: input.slot,
        priorityWeight: 100,
        status: initialStatus,
      })
      .returning();

    if (!campaign) {
      throw new Error("Failed to insert boost campaign record");
    }

    const gatewayTranId =
      input.paymentProvider === "sslcommerz" || input.paymentProvider === "stripe"
        ? trackingCode
        : null;

    let paymentId: string;
    try {
      const [payment] = await tx
        .insert(payments)
        .values({
          campaignId: campaign.id,
          provider: input.paymentProvider,
          amountBdt: pkg.priceBdt,
          currency: "BDT",
          senderNumber: input.senderNumber ?? null,
          trxId: normalizedTrxId,
          gatewayTranId,
          status: "pending",
        })
        .returning();

      if (!payment) {
        throw new Error("Failed to insert payment record");
      }
      paymentId = payment.id;
    } catch (err) {
      if (normalizedTrxId && isPgUniqueViolation(err)) {
        throw new DuplicateTrxIdError(normalizedTrxId);
      }
      throw err;
    }

    return {
      trackingCode,
      campaignId: campaign.id,
      paymentId,
      amountBdt: pkg.priceBdt,
      status: initialStatus,
      packageSlug,
    };
  });
}

/**
 * Verifies a server-validated gateway IPN payment against exact order BDT amount and advances campaign status.
 */
export async function verifyGatewayPayment(
  db: DbLike,
  params: {
    gatewayTranId: string;
    gatewayValId: string;
    paidAmountBdt: number;
    rawPayload: Record<string, unknown>;
  },
  now: Date = new Date(),
): Promise<VerifyGatewayPaymentResult> {
  return db.transaction(async (tx) => {
    const paymentRows = await tx
      .select()
      .from(payments)
      .where(eq(payments.gatewayTranId, params.gatewayTranId));

    const payment = paymentRows.find((p) => p.gatewayTranId === params.gatewayTranId);
    if (!payment) {
      return { ok: false, reason: "Payment not found" };
    }

    if (
      !Number.isFinite(params.paidAmountBdt) ||
      Math.round(params.paidAmountBdt) !== payment.amountBdt ||
      params.paidAmountBdt !== payment.amountBdt
    ) {
      return { ok: false, reason: "Paid amount does not match order amount" };
    }

    const campaignRows = await tx
      .select()
      .from(boostCampaigns)
      .where(eq(boostCampaigns.id, payment.campaignId));
    const campaign = campaignRows.find((c) => c.id === payment.campaignId);
    if (!campaign) {
      return { ok: false, reason: "Campaign not found" };
    }

    if (payment.status === "verified") {
      return {
        ok: true,
        campaignId: campaign.id,
        trackingCode: campaign.trackingCode,
        status: campaign.status,
      };
    }

    if (payment.status !== "pending") {
      return {
        ok: false,
        reason: `Payment status is ${payment.status}, expected pending`,
      };
    }

    await tx
      .update(payments)
      .set({
        status: "verified",
        gatewayValId: params.gatewayValId,
        gatewayRawJson: params.rawPayload,
        verifiedAt: now,
      })
      .where(eq(payments.id, payment.id));

    let nextStatus = campaign.status;
    if (campaign.status === "pending_payment") {
      const [partnerRows, pkgRows] = await Promise.all([
        tx.select().from(partners).where(eq(partners.id, campaign.partnerId)),
        tx.select().from(pricingPackages).where(eq(pricingPackages.id, campaign.packageId)),
      ]);
      const partner = partnerRows.find((p) => p.id === campaign.partnerId);
      const pkg = pkgRows.find((p) => p.id === campaign.packageId);

      if (partner?.verified && pkg) {
        const availability = await checkSlotAvailability(
          tx,
          campaign.districtSlug as OfficialDistrictSlug,
          campaign.slot,
          now,
        );
        if (availability.available) {
          nextStatus = "active";
          await tx
            .update(boostCampaigns)
            .set({
              status: "active",
              startsAt: now,
              endsAt: new Date(now.getTime() + pkg.durationDays * MS_PER_DAY),
              updatedAt: now,
            })
            .where(eq(boostCampaigns.id, campaign.id));
        } else {
          nextStatus = "pending_review";
          await tx
            .update(boostCampaigns)
            .set({ status: "pending_review", updatedAt: now })
            .where(eq(boostCampaigns.id, campaign.id));
        }
      } else {
        nextStatus = "pending_review";
        await tx
          .update(boostCampaigns)
          .set({ status: "pending_review", updatedAt: now })
          .where(eq(boostCampaigns.id, campaign.id));
      }
    }

    return {
      ok: true,
      campaignId: campaign.id,
      trackingCode: campaign.trackingCode,
      status: nextStatus,
    };
  });
}

/**
 * Fetches live active placements (capped by dynamic `maxSlotsPerDistrict`), active overrides, and safe monetization settings for a district.
 */
export async function getPublicPlacementsForDistrict(
  db: DbLike,
  districtSlug: OfficialDistrictSlug,
  now: Date = new Date(),
): Promise<PublicPlacementsResponse> {
  const tier = getDistrictPricingTier(districtSlug);
  const [joinedRows, overrideRows, monetization, tierPackageRows] = await Promise.all([
    db
      .select({
        campaign: boostCampaigns,
        partner: partners,
      })
      .from(boostCampaigns)
      .innerJoin(partners, eq(boostCampaigns.partnerId, partners.id))
      .where(
        and(
          eq(boostCampaigns.districtSlug, districtSlug),
          eq(boostCampaigns.status, "active"),
          lte(boostCampaigns.startsAt, now),
          gt(boostCampaigns.endsAt, now),
        ),
      )
      .orderBy(desc(boostCampaigns.priorityWeight), asc(boostCampaigns.createdAt)),
    listActiveDistrictOverrides(db, districtSlug, now),
    getPublicMonetizationSettings(db),
    db
      .select({
        districtTier: pricingPackages.districtTier,
        slot: pricingPackages.slot,
        maxSlotsPerDistrict: pricingPackages.maxSlotsPerDistrict,
        isActive: pricingPackages.isActive,
      })
      .from(pricingPackages)
      .where(eq(pricingPackages.districtTier, tier)),
  ]);

  const nowMs = now.getTime();
  const activePairs: Array<{ campaign: BoostCampaignRow; partner: PartnerRow }> = [];

  for (const row of joinedRows as Array<{ campaign?: BoostCampaignRow; partner?: PartnerRow }>) {
    const campaign = row.campaign;
    const partner = row.partner;
    if (!campaign || !partner) {
      continue;
    }
    if (
      campaign.districtSlug !== districtSlug ||
      campaign.status !== "active" ||
      !campaign.startsAt ||
      !campaign.endsAt ||
      campaign.startsAt.getTime() > nowMs ||
      campaign.endsAt.getTime() <= nowMs
    ) {
      continue;
    }
    activePairs.push({ campaign, partner });
  }

  activePairs.sort((a, b) => {
    if (b.campaign.priorityWeight !== a.campaign.priorityWeight) {
      return b.campaign.priorityWeight - a.campaign.priorityWeight;
    }
    return a.campaign.createdAt.getTime() - b.campaign.createdAt.getTime();
  });

  const placements: Record<BoostSlot, PublicPlacedPartner[]> = {
    "stay-slot": [],
    "food-slot": [],
    "shop-slot": [],
    "hero-banner": [],
  };

  const slotMaxCache: Partial<Record<BoostSlot, number>> = {};
  for (const { campaign, partner } of activePairs) {
    const bucket = placements[campaign.slot];
    const maxCap = (slotMaxCache[campaign.slot] ??= pickSlotMaxCapacity(
      tierPackageRows,
      tier,
      campaign.slot,
    ));
    if (bucket.length >= maxCap) {
      continue;
    }
    bucket.push({
      campaignId: campaign.id,
      partnerId: partner.id,
      slot: campaign.slot,
      category: partner.category,
      name: { en: partner.nameEn, bn: partner.nameBn },
      tagline: { en: partner.taglineEn, bn: partner.taglineBn },
      address: { en: partner.addressEn, bn: partner.addressBn },
      priceRangeBdt: partner.priceRangeBdt,
      phone: partner.phone,
      whatsapp: partner.whatsapp ?? null,
      mapsUrl: sanitizeOptionalHttpsUrl(partner.mapsUrl),
      websiteUrl: sanitizeOptionalHttpsUrl(partner.websiteUrl),
      imageUrl: sanitizeOptionalHttpsUrl(partner.imageUrl),
      verified: partner.verified,
      disclosure: {
        en: FEATURED_PARTNER_DISCLOSURE.en,
        bn: FEATURED_PARTNER_DISCLOSURE.bn,
      },
    });
  }

  const overrides: PublicDistrictOverride[] = overrideRows.map((row) => ({
    id: row.id,
    districtSlug: row.districtSlug as OfficialDistrictSlug,
    overrideType: row.overrideType,
    title: { en: row.titleEn, bn: row.titleBn },
    body: { en: row.bodyEn, bn: row.bodyBn },
    severity: row.severity,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
  }));

  return {
    ok: true,
    degraded: false,
    districtSlug,
    placements,
    overrides,
    monetization,
  };
}
