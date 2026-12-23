/**
 * Shared site-wide constants for 64 Places.
 */
export const BRAND_NAME = "64 Places" as const;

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
