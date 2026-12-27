import {
  BOOST_DURATION_DAYS,
  BOOST_SLOTS,
  DEFAULT_MONETIZATION_PUBLIC_CONFIG,
  DISTRICT_PRICING_TIERS,
  SLOT_MAX_CAPACITY,
  getPackagePriceBdt,
  type BoostDurationDays,
  type BoostSlot,
  type DistrictPricingTier,
  type MonetizationPublicConfig,
} from "@64places/config";
import { MonetizationSettingsSchema, type MonetizationSettings } from "@64places/schema";
import { asc, eq } from "drizzle-orm";
import type { DbLike } from "../client.js";
import { monetizationSettings, pricingPackages, type PricingPackageRow } from "../schema.js";
import { writeAuditLog } from "./admin-ops.js";

export interface SeedPricingPackage {
  slug: string;
  nameEn: string;
  nameBn: string;
  districtTier: DistrictPricingTier;
  slot: BoostSlot;
  durationDays: BoostDurationDays;
  priceBdt: number;
  maxSlotsPerDistrict: number;
  featuresJson: string[];
  isActive: boolean;
}

const TIER_LABELS: Record<DistrictPricingTier, { en: string; bn: string }> = {
  tier_a: { en: "Tier A Flagship", bn: "টিয়ার এ ফ্ল্যাগশিপ" },
  tier_b: { en: "Tier B Regional Hub", bn: "টিয়ার বি আঞ্চলিক হাব" },
  tier_c: { en: "Tier C Emerging", bn: "টিয়ার সি উদীয়মান" },
};

const SLOT_LABELS: Record<BoostSlot, { en: string; bn: string }> = {
  "stay-slot": { en: "Stay Boost", bn: "আবাসন বুস্ট" },
  "food-slot": { en: "Food Boost", bn: "খাবার বুস্ট" },
  "shop-slot": { en: "Shop Boost", bn: "দোকান বুস্ট" },
  "hero-banner": { en: "Hero Banner", bn: "হিরো ব্যানার" },
};

const DURATION_BN: Record<BoostDurationDays, string> = {
  30: "৩০",
  90: "৯০",
  180: "১৮০",
};

/**
 * Generates the canonical package slug for a tier, slot, and duration combination.
 */
export function buildPackageSlug(
  tier: DistrictPricingTier,
  slot: BoostSlot,
  durationDays: BoostDurationDays,
): string {
  return `${tier}:${slot}:${durationDays}`;
}

/**
 * Builds the canonical 30 Tier A/B/C pricing package definitions matching `TIER_PACKAGE_MATRIX`.
 */
export function buildSeedPricingPackages(): SeedPricingPackage[] {
  const packages: SeedPricingPackage[] = [];
  for (const tier of DISTRICT_PRICING_TIERS) {
    for (const slot of BOOST_SLOTS) {
      for (const durationDays of BOOST_DURATION_DAYS) {
        const priceBdt = getPackagePriceBdt(tier, slot, durationDays);
        if (priceBdt === null) {
          continue;
        }
        packages.push({
          slug: buildPackageSlug(tier, slot, durationDays),
          nameEn: `${TIER_LABELS[tier].en} · ${SLOT_LABELS[slot].en} (${durationDays} Days)`,
          nameBn: `${TIER_LABELS[tier].bn} · ${SLOT_LABELS[slot].bn} (${DURATION_BN[durationDays]} দিন)`,
          districtTier: tier,
          slot,
          durationDays,
          priceBdt,
          maxSlotsPerDistrict: SLOT_MAX_CAPACITY[slot],
          featuresJson: [
            "Pinned Featured Partner disclosure badge",
            "Direct Call, WhatsApp & Google Maps CTA",
            "Live daily impression & click tracking",
          ],
          isActive: true,
        });
      }
    }
  }
  return packages;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asStringRecord(value: unknown): Record<string, string> {
  const obj = asRecord(value);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Extracts strictly the public-safe monetization configuration, stripping any secret or unknown keys.
 */
export function stripMonetizationSecrets(rawMap: Record<string, unknown>): MonetizationSettings {
  const defaults = DEFAULT_MONETIZATION_PUBLIC_CONFIG;
  const rawAdsense = asRecord(rawMap.adsense);
  const rawAffiliates = asRecord(rawMap.affiliates);
  const rawPayments = asRecord(rawMap.payments);
  const rawSeasonal = asRecord(rawMap.seasonalSpotlight ?? rawMap.seasonal_spotlight);

  const density =
    rawAdsense.density === "minimal" ||
    rawAdsense.density === "balanced" ||
    rawAdsense.density === "high"
      ? rawAdsense.density
      : defaults.adsense.density;

  const bkashType =
    rawPayments.bkashType === "personal" ||
    rawPayments.bkashType === "merchant" ||
    rawPayments.bkashType === "agent"
      ? rawPayments.bkashType
      : defaults.payments.bkashType;

  const nagadType =
    rawPayments.nagadType === "personal" ||
    rawPayments.nagadType === "merchant" ||
    rawPayments.nagadType === "agent"
      ? rawPayments.nagadType
      : defaults.payments.nagadType;

  const month =
    typeof rawSeasonal.month === "number" &&
    Number.isInteger(rawSeasonal.month) &&
    rawSeasonal.month >= 1 &&
    rawSeasonal.month <= 12
      ? rawSeasonal.month
      : defaults.seasonalSpotlight.month;

  const featuredDistrictSlugs = Array.isArray(rawSeasonal.featuredDistrictSlugs)
    ? rawSeasonal.featuredDistrictSlugs.filter((item): item is string => typeof item === "string")
    : [...defaults.seasonalSpotlight.featuredDistrictSlugs];

  const candidate: MonetizationPublicConfig = {
    adsense: {
      enabled: asBoolean(rawAdsense.enabled, defaults.adsense.enabled),
      publisherId: asString(rawAdsense.publisherId, defaults.adsense.publisherId),
      density,
      slotIds: asStringRecord(rawAdsense.slotIds),
    },
    affiliates: {
      enabled: asBoolean(rawAffiliates.enabled, defaults.affiliates.enabled),
      bookingAid: asString(rawAffiliates.bookingAid, defaults.affiliates.bookingAid),
      agodaCid: asString(rawAffiliates.agodaCid, defaults.affiliates.agodaCid),
      gozayaanRef: asString(rawAffiliates.gozayaanRef, defaults.affiliates.gozayaanRef),
      sharetripRef: asString(rawAffiliates.sharetripRef, defaults.affiliates.sharetripRef),
      shohozRef: asString(rawAffiliates.shohozRef, defaults.affiliates.shohozRef),
    },
    payments: {
      bkashNumber: asString(rawPayments.bkashNumber, defaults.payments.bkashNumber),
      bkashType,
      nagadNumber: asString(rawPayments.nagadNumber, defaults.payments.nagadNumber),
      nagadType,
      sslcommerzEnabled: asBoolean(
        rawPayments.sslcommerzEnabled,
        defaults.payments.sslcommerzEnabled,
      ),
      sslcommerzSandbox: asBoolean(
        rawPayments.sslcommerzSandbox,
        defaults.payments.sslcommerzSandbox,
      ),
    },
    seasonalSpotlight: {
      month,
      featuredDistrictSlugs,
      autoRotate: asBoolean(rawSeasonal.autoRotate, defaults.seasonalSpotlight.autoRotate),
    },
  };

  const validated = MonetizationSettingsSchema.safeParse(candidate);
  if (validated.success) {
    return validated.data;
  }

  return MonetizationSettingsSchema.parse({
    ...candidate,
    adsense: {
      ...candidate.adsense,
      enabled: false,
      publisherId: "",
    },
    seasonalSpotlight: {
      ...defaults.seasonalSpotlight,
      featuredDistrictSlugs: [],
    },
  });
}

/**
 * Loads raw `monetization_settings` key-value rows as a record map (for Admin use).
 */
export async function getFullMonetizationSettings(db: DbLike): Promise<Record<string, unknown>> {
  const rows = await db.select().from(monetizationSettings);
  const map: Record<string, unknown> = {};
  for (const row of rows) {
    map[row.key] = row.valueJson;
  }
  return map;
}

/**
 * Loads `monetization_settings` and returns only public-safe configuration, falling back to safe defaults.
 */
export async function getPublicMonetizationSettings(db: DbLike): Promise<MonetizationSettings> {
  const rawMap = await getFullMonetizationSettings(db);
  return stripMonetizationSecrets(rawMap);
}

/**
 * Lists active pricing packages from DB, falling back cleanly to canonical Tier A/B/C defaults when unseeded.
 */
export async function listPricingPackages(db: DbLike): Promise<PricingPackageRow[]> {
  const rows = await db
    .select()
    .from(pricingPackages)
    .orderBy(asc(pricingPackages.districtTier), asc(pricingPackages.priceBdt));

  if (rows.length > 0) {
    return rows;
  }

  const now = new Date();
  return buildSeedPricingPackages().map((pkg, idx) => ({
    id: `00000000-0000-4000-9000-${String(idx + 1).padStart(12, "0")}`,
    slug: pkg.slug,
    nameEn: pkg.nameEn,
    nameBn: pkg.nameBn,
    districtTier: pkg.districtTier,
    slot: pkg.slot,
    durationDays: pkg.durationDays,
    priceBdt: pkg.priceBdt,
    maxSlotsPerDistrict: pkg.maxSlotsPerDistrict,
    featuresJson: pkg.featuresJson,
    isActive: pkg.isActive,
    updatedAt: now,
  }));
}

export const MIN_PACKAGE_PRICE_BDT = 100;
export const MAX_PACKAGE_PRICE_BDT = 10_000_000;
export const MIN_SLOTS_PER_DISTRICT = 1;
export const MAX_SLOTS_PER_DISTRICT = 5;

export class InvalidMonetizationSettingsError extends Error {
  readonly code = "INVALID_INPUT" as const;
  readonly issues: Array<{ path: string; message: string }>;

  constructor(message: string, issues: Array<{ path: string; message: string }> = []) {
    super(message);
    this.name = "InvalidMonetizationSettingsError";
    this.issues = issues;
  }
}

export class InvalidPricingUpdateError extends Error {
  readonly code = "INVALID_INPUT" as const;

  constructor(message: string) {
    super(message);
    this.name = "InvalidPricingUpdateError";
  }
}

export class PricingPackageNotFoundError extends Error {
  readonly code = "PACKAGE_NOT_FOUND" as const;

  constructor(idOrSlug: string) {
    super(`Pricing package ${idOrSlug} not found`);
    this.name = "PricingPackageNotFoundError";
  }
}

export interface UpdateMonetizationSettingsParams {
  settings: MonetizationSettings;
  adminUserId: string;
  ipHash?: string;
  now?: Date;
}

export interface PricingPackageUpdateInput {
  idOrSlug: string;
  priceBdt: number;
  maxSlotsPerDistrict?: number;
  isActive?: boolean;
}

export interface UpdatePricingPackagesParams {
  updates: PricingPackageUpdateInput[];
  adminUserId: string;
  ipHash?: string;
  now?: Date;
}

/**
 * Validates public-safe monetization config with `MonetizationSettingsSchema`,
 * atomically upserts keys (`adsense`, `affiliates`, `payments`, `seasonal_spotlight`),
 * and writes an immutable `audit_logs` record.
 */
export async function updateMonetizationSettings(
  db: DbLike,
  params: UpdateMonetizationSettingsParams,
): Promise<MonetizationSettings> {
  const parsed = MonetizationSettingsSchema.safeParse(params.settings);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw new InvalidMonetizationSettingsError(
      issues[0]?.message ?? "Invalid monetization settings payload.",
      issues,
    );
  }

  const clean = parsed.data;
  const now = params.now ?? new Date();

  const entries: Array<{ key: string; valueJson: Record<string, unknown> }> = [
    { key: "adsense", valueJson: { ...clean.adsense } },
    { key: "affiliates", valueJson: { ...clean.affiliates } },
    { key: "payments", valueJson: { ...clean.payments } },
    { key: "seasonal_spotlight", valueJson: { ...clean.seasonalSpotlight } },
  ];

  await db.transaction(async (tx) => {
    for (const entry of entries) {
      await tx
        .insert(monetizationSettings)
        .values({
          key: entry.key,
          valueJson: entry.valueJson,
          updatedBy: params.adminUserId,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: monetizationSettings.key,
          set: {
            valueJson: entry.valueJson,
            updatedBy: params.adminUserId,
            updatedAt: now,
          },
        });
    }

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "monetization.update",
      targetType: "monetization_settings",
      targetId: "global",
      diffJson: {
        adsenseEnabled: clean.adsense.enabled,
        adsenseDensity: clean.adsense.density,
        adsensePublisherIdSet: Boolean(clean.adsense.publisherId),
        affiliatesEnabled: clean.affiliates.enabled,
        bkashType: clean.payments.bkashType,
        nagadType: clean.payments.nagadType,
        sslcommerzEnabled: clean.payments.sslcommerzEnabled,
        sslcommerzSandbox: clean.payments.sslcommerzSandbox,
        seasonalMonth: clean.seasonalSpotlight.month,
        featuredDistrictsCount: clean.seasonalSpotlight.featuredDistrictSlugs.length,
      },
      ipHash: params.ipHash,
    });
  });

  return clean;
}

/**
 * Validates and updates BDT rates, slot capacities, and active states in `pricing_packages`,
 * writing an immutable `audit_logs` entry.
 */
export async function updatePricingPackages(
  db: DbLike,
  params: UpdatePricingPackagesParams,
): Promise<PricingPackageRow[]> {
  if (!Array.isArray(params.updates) || params.updates.length === 0) {
    throw new InvalidPricingUpdateError("At least one pricing package update is required.");
  }

  const normalizedUpdates = params.updates.map((item) => {
    const idOrSlug = typeof item.idOrSlug === "string" ? item.idOrSlug.trim() : "";
    if (!idOrSlug) {
      throw new InvalidPricingUpdateError("Package idOrSlug must be non-empty.");
    }
    if (
      typeof item.priceBdt !== "number" ||
      !Number.isInteger(item.priceBdt) ||
      item.priceBdt < MIN_PACKAGE_PRICE_BDT ||
      item.priceBdt > MAX_PACKAGE_PRICE_BDT
    ) {
      throw new InvalidPricingUpdateError(
        `priceBdt for ${idOrSlug} must be an integer >= ${MIN_PACKAGE_PRICE_BDT}.`,
      );
    }
    if (
      item.maxSlotsPerDistrict !== undefined &&
      (typeof item.maxSlotsPerDistrict !== "number" ||
        !Number.isInteger(item.maxSlotsPerDistrict) ||
        item.maxSlotsPerDistrict < MIN_SLOTS_PER_DISTRICT ||
        item.maxSlotsPerDistrict > MAX_SLOTS_PER_DISTRICT)
    ) {
      throw new InvalidPricingUpdateError(
        `maxSlotsPerDistrict for ${idOrSlug} must be an integer between ${MIN_SLOTS_PER_DISTRICT} and ${MAX_SLOTS_PER_DISTRICT}.`,
      );
    }
    if (item.isActive !== undefined && typeof item.isActive !== "boolean") {
      throw new InvalidPricingUpdateError(`isActive for ${idOrSlug} must be a boolean.`);
    }
    return {
      idOrSlug,
      priceBdt: item.priceBdt,
      maxSlotsPerDistrict: item.maxSlotsPerDistrict,
      isActive: item.isActive,
    };
  });

  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const existingRows = await tx.select().from(pricingPackages);
    const byId = new Map<string, PricingPackageRow>();
    const bySlug = new Map<string, PricingPackageRow>();
    for (const row of existingRows) {
      byId.set(row.id, row);
      bySlug.set(row.slug, row);
    }

    const seedBySlug = new Map<string, SeedPricingPackage>();
    for (const seedPkg of buildSeedPricingPackages()) {
      seedBySlug.set(seedPkg.slug, seedPkg);
    }

    const updatedRows: PricingPackageRow[] = [];
    const changes: Array<Record<string, unknown>> = [];

    for (const update of normalizedUpdates) {
      const existing = byId.get(update.idOrSlug) ?? bySlug.get(update.idOrSlug);
      if (existing) {
        const nextMaxSlots = update.maxSlotsPerDistrict ?? existing.maxSlotsPerDistrict;
        const nextActive = update.isActive ?? existing.isActive;

        await tx
          .update(pricingPackages)
          .set({
            priceBdt: update.priceBdt,
            maxSlotsPerDistrict: nextMaxSlots,
            isActive: nextActive,
            updatedAt: now,
          })
          .where(eq(pricingPackages.id, existing.id));

        const nextRow: PricingPackageRow = {
          ...existing,
          priceBdt: update.priceBdt,
          maxSlotsPerDistrict: nextMaxSlots,
          isActive: nextActive,
          updatedAt: now,
        };
        byId.set(nextRow.id, nextRow);
        bySlug.set(nextRow.slug, nextRow);
        updatedRows.push(nextRow);
        changes.push({
          slug: existing.slug,
          previousPriceBdt: existing.priceBdt,
          nextPriceBdt: update.priceBdt,
          previousMaxSlots: existing.maxSlotsPerDistrict,
          nextMaxSlots,
          previousActive: existing.isActive,
          nextActive,
        });
        continue;
      }

      const seedPkg = seedBySlug.get(update.idOrSlug);
      if (existingRows.length === 0 && seedPkg) {
        const nextMaxSlots = update.maxSlotsPerDistrict ?? seedPkg.maxSlotsPerDistrict;
        const nextActive = update.isActive ?? seedPkg.isActive;
        const inserted = await tx
          .insert(pricingPackages)
          .values({
            ...seedPkg,
            priceBdt: update.priceBdt,
            maxSlotsPerDistrict: nextMaxSlots,
            isActive: nextActive,
            updatedAt: now,
          })
          .returning();
        const insertedRow = inserted[0];
        if (insertedRow) {
          updatedRows.push(insertedRow);
        }
        changes.push({
          slug: seedPkg.slug,
          previousPriceBdt: seedPkg.priceBdt,
          nextPriceBdt: update.priceBdt,
          previousMaxSlots: seedPkg.maxSlotsPerDistrict,
          nextMaxSlots,
          previousActive: seedPkg.isActive,
          nextActive,
        });
        continue;
      }

      throw new PricingPackageNotFoundError(update.idOrSlug);
    }

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "pricing.update",
      targetType: "pricing_package",
      targetId: changes.length === 1 ? String(changes[0]?.slug ?? "single") : "bulk",
      diffJson: {
        count: changes.length,
        changes,
      },
      ipHash: params.ipHash,
    });

    return updatedRows;
  });
}
