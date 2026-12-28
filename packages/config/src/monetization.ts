/**
 * Monetization constants, 64-district pricing tiers, slot capacities,
 * and safe default public configuration for CholoBangla.
 */

export const OFFICIAL_DISTRICT_SLUGS = [
  "bagerhat",
  "bandarban",
  "barguna",
  "barishal",
  "bhola",
  "bogura",
  "brahmanbaria",
  "chandpur",
  "chapainawabganj",
  "chattogram",
  "chuadanga",
  "comilla",
  "coxs-bazar",
  "dhaka",
  "dinajpur",
  "faridpur",
  "feni",
  "gaibandha",
  "gazipur",
  "gopalganj",
  "habiganj",
  "jamalpur",
  "jashore",
  "jhalokathi",
  "jhenaidah",
  "joypurhat",
  "khagrachari",
  "khulna",
  "kishoreganj",
  "kurigram",
  "kushtia",
  "lakshmipur",
  "lalmonirhat",
  "madaripur",
  "magura",
  "manikganj",
  "meherpur",
  "moulvibazar",
  "munshiganj",
  "mymensingh",
  "naogaon",
  "narail",
  "narayanganj",
  "narsingdi",
  "natore",
  "netrokona",
  "nilphamari",
  "noakhali",
  "pabna",
  "panchagarh",
  "patuakhali",
  "pirojpur",
  "rajbari",
  "rajshahi",
  "rangamati",
  "rangpur",
  "satkhira",
  "shariatpur",
  "sherpur",
  "sirajganj",
  "sunamganj",
  "sylhet",
  "tangail",
  "thakurgaon",
] as const;

export type OfficialDistrictSlug = (typeof OFFICIAL_DISTRICT_SLUGS)[number];

export const BOOST_SLOTS = ["stay-slot", "food-slot", "shop-slot", "hero-banner"] as const;

export type BoostSlot = (typeof BOOST_SLOTS)[number];

export const BOOST_DURATION_DAYS = [30, 90, 180] as const;

export type BoostDurationDays = (typeof BOOST_DURATION_DAYS)[number];

export const PARTNER_CATEGORIES = ["hotel", "restaurant", "shop", "tour_operator"] as const;

export type PartnerCategoryKind = (typeof PARTNER_CATEGORIES)[number];

export const PAYMENT_PROVIDERS = [
  "manual_bkash",
  "manual_nagad",
  "sslcommerz",
  "stripe",
  "complimentary",
] as const;

export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const DISTRICT_PRICING_TIERS = ["tier_a", "tier_b", "tier_c"] as const;

export type DistrictPricingTier = (typeof DISTRICT_PRICING_TIERS)[number];

/**
 * 13 flagship + top metro/visitor hubs in Bangladesh.
 */
export const DISTRICT_TIER_A_SLUGS = [
  "dhaka",
  "coxs-bazar",
  "sylhet",
  "bandarban",
  "rangamati",
  "khulna",
  "bagerhat",
  "bogura",
  "naogaon",
  "patuakhali",
  "chattogram",
  "rajshahi",
  "comilla",
] as const;

/**
 * 22 major regional hubs (strictly disjoint from Tier A).
 */
export const DISTRICT_TIER_B_SLUGS = [
  "tangail",
  "gazipur",
  "narayanganj",
  "kishoreganj",
  "moulvibazar",
  "sunamganj",
  "habiganj",
  "khagrachari",
  "feni",
  "chandpur",
  "noakhali",
  "pabna",
  "natore",
  "sirajganj",
  "jashore",
  "kushtia",
  "satkhira",
  "barishal",
  "rangpur",
  "dinajpur",
  "mymensingh",
  "netrokona",
] as const;

const TIER_A_SET: ReadonlySet<string> = new Set(DISTRICT_TIER_A_SLUGS);
const TIER_B_SET: ReadonlySet<string> = new Set(DISTRICT_TIER_B_SLUGS);

/**
 * Resolves the BDT pricing tier (`tier_a`, `tier_b`, or fallback `tier_c`) for a district slug.
 */
export function getDistrictPricingTier(slug: string): DistrictPricingTier {
  if (TIER_A_SET.has(slug)) {
    return "tier_a";
  }
  if (TIER_B_SET.has(slug)) {
    return "tier_b";
  }
  return "tier_c";
}

/**
 * Maximum concurrent active (or pending review) boosted campaigns per district and slot.
 */
export const SLOT_MAX_CAPACITY: Record<BoostSlot, number> = {
  "stay-slot": 2,
  "food-slot": 2,
  "shop-slot": 2,
  "hero-banner": 1,
};

export interface MonetizationPublicConfig {
  adsense: {
    enabled: boolean;
    publisherId: string;
    density: "minimal" | "balanced" | "high";
    slotIds: Record<string, string>;
  };
  affiliates: {
    enabled: boolean;
    bookingAid: string;
    agodaCid: string;
    gozayaanRef: string;
    sharetripRef: string;
    shohozRef: string;
  };
  payments: {
    bkashNumber: string;
    bkashType: "personal" | "merchant" | "agent";
    nagadNumber: string;
    nagadType: "personal" | "merchant" | "agent";
    sslcommerzEnabled: boolean;
    sslcommerzSandbox: boolean;
  };
  seasonalSpotlight: {
    month: number;
    featuredDistrictSlugs: string[];
    autoRotate: boolean;
  };
}

export const DEFAULT_MONETIZATION_PUBLIC_CONFIG: MonetizationPublicConfig = {
  adsense: {
    enabled: false,
    publisherId: "",
    density: "balanced",
    slotIds: {},
  },
  affiliates: {
    enabled: false,
    bookingAid: "",
    agodaCid: "",
    gozayaanRef: "",
    sharetripRef: "",
    shohozRef: "",
  },
  payments: {
    bkashNumber: "",
    bkashType: "personal",
    nagadNumber: "",
    nagadType: "personal",
    sslcommerzEnabled: false,
    sslcommerzSandbox: true,
  },
  seasonalSpotlight: {
    month: 1,
    featuredDistrictSlugs: [],
    autoRotate: true,
  },
};

const STANDARD_TIER_PRICES = {
  tier_a: { 30: 4500, 90: 11500, 180: 20000 },
  tier_b: { 30: 2500, 90: 6500, 180: 11500 },
  tier_c: { 30: 1500, 90: 3900, 180: 7000 },
} as const;

/**
 * Default BDT pricing matrix across all 3 district tiers, 4 boost slots, and package durations.
 */
export const TIER_PACKAGE_MATRIX = {
  tier_a: {
    "stay-slot": STANDARD_TIER_PRICES.tier_a,
    "food-slot": STANDARD_TIER_PRICES.tier_a,
    "shop-slot": STANDARD_TIER_PRICES.tier_a,
    "hero-banner": { 30: 12000 },
  },
  tier_b: {
    "stay-slot": STANDARD_TIER_PRICES.tier_b,
    "food-slot": STANDARD_TIER_PRICES.tier_b,
    "shop-slot": STANDARD_TIER_PRICES.tier_b,
    "hero-banner": { 30: 6500 },
  },
  tier_c: {
    "stay-slot": STANDARD_TIER_PRICES.tier_c,
    "food-slot": STANDARD_TIER_PRICES.tier_c,
    "shop-slot": STANDARD_TIER_PRICES.tier_c,
    "hero-banner": { 30: 4000 },
  },
} as const;

/**
 * Looks up the BDT price for a given tier, slot, and duration, or `null` if that combination is unavailable.
 */
export function getPackagePriceBdt(
  tier: DistrictPricingTier,
  slot: BoostSlot,
  durationDays: BoostDurationDays,
): number | null {
  const slotMatrix: Partial<Record<BoostDurationDays, number>> = TIER_PACKAGE_MATRIX[tier][slot];
  return slotMatrix[durationDays] ?? null;
}

export const FEATURED_PARTNER_DISCLOSURE = {
  en: "Featured Partner",
  bn: "প্রচারিত অংশীদার",
} as const;
