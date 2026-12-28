/**
 * Shared site-wide constants for CholoBangla.
 */
export const BRAND_NAME = "CholoBangla" as const;

export const BRAND_NAME_BN = "চলোবাংলা" as const;

export const SITE_ORIGIN = "https://cholobangla.com" as const;

export const SUPPORTED_LOCALES = ["en", "bn"] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = "en";

/**
 * Geographic bounding box for Bangladesh used by coordinate validation.
 */
export const BANGLADESH_BOUNDS = {
  minLat: 20.5,
  maxLat: 26.7,
  minLng: 88.0,
  maxLng: 92.7,
} as const;

export {
  BOOST_DURATION_DAYS,
  BOOST_SLOTS,
  DEFAULT_MONETIZATION_PUBLIC_CONFIG,
  DISTRICT_PRICING_TIERS,
  DISTRICT_TIER_A_SLUGS,
  DISTRICT_TIER_B_SLUGS,
  FEATURED_PARTNER_DISCLOSURE,
  OFFICIAL_DISTRICT_SLUGS,
  PARTNER_CATEGORIES,
  PAYMENT_PROVIDERS,
  SLOT_MAX_CAPACITY,
  TIER_PACKAGE_MATRIX,
  getDistrictPricingTier,
  getPackagePriceBdt,
  type BoostDurationDays,
  type BoostSlot,
  type DistrictPricingTier,
  type MonetizationPublicConfig,
  type OfficialDistrictSlug,
  type PartnerCategoryKind,
  type PaymentProvider,
} from "./monetization.js";
