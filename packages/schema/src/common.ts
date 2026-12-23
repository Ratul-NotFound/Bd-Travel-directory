import { BANGLADESH_BOUNDS, SUPPORTED_LOCALES, type SupportedLocale } from "@64places/config";
import { z } from "zod";

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|([+-])(\d{2}):(\d{2}))$/;
const ROOT_RELATIVE_PATH_RE = /^\/(?![/\\])[^\s\\]+$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isSafeRootRelativePath(value: string): boolean {
  if (!ROOT_RELATIVE_PATH_RE.test(value)) {
    return false;
  }
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return false;
    }
  }
  return true;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Parses a strict ISO-8601 date (`YYYY-MM-DD`) or timezone-qualified timestamp
 * into epoch milliseconds, rejecting calendar rollovers such as `2026-02-30`.
 */
export function parseIsoDateMs(value: string): number | null {
  const dateOnlyMatch = ISO_DATE_ONLY_RE.exec(value);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    return Date.UTC(year, month - 1, day);
  }

  const dateTimeMatch = ISO_DATETIME_RE.exec(value);
  if (!dateTimeMatch) {
    return null;
  }

  const year = Number(dateTimeMatch[1]);
  const month = Number(dateTimeMatch[2]);
  const day = Number(dateTimeMatch[3]);
  const hour = Number(dateTimeMatch[4]);
  const minute = Number(dateTimeMatch[5]);
  const second = dateTimeMatch[6] !== undefined ? Number(dateTimeMatch[6]) : 0;

  if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  if (dateTimeMatch[7] !== undefined) {
    const offsetHour = Number(dateTimeMatch[8]);
    const offsetMinute = Number(dateTimeMatch[9]);
    if (offsetHour > 23 || offsetMinute > 59) {
      return null;
    }
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

const HTTP_URL_SCHEME_RE = /^https?:\/\//i;

export const NonEmptyStringSchema = z
  .string()
  .trim()
  .min(1, "Must not be empty or whitespace-only");

export const SlugSchema = z.string().regex(SLUG_RE, "Slug must be lowercase kebab-case");

export const IsoDateSchema = z
  .string()
  .refine((value) => parseIsoDateMs(value) !== null, "Must be a valid ISO-8601 date or timestamp");

export const HttpUrlSchema = z
  .string()
  .url("Must be a valid http or https URL")
  .refine((value) => HTTP_URL_SCHEME_RE.test(value), "Must be a valid http or https URL");

export const MediaUrlSchema = z
  .string()
  .refine(
    (value) => HttpUrlSchema.safeParse(value).success || isSafeRootRelativePath(value),
    "Must be an http(s) URL or root-relative path",
  );

const localizedTextShape = Object.fromEntries(
  SUPPORTED_LOCALES.map((locale) => [locale, NonEmptyStringSchema]),
) as Record<SupportedLocale, typeof NonEmptyStringSchema>;

export const LocalizedTextSchema = z.object(localizedTextShape);

export const CoordinatesSchema = z.object({
  lat: z
    .number()
    .finite()
    .min(
      BANGLADESH_BOUNDS.minLat,
      `Latitude must be within Bangladesh bounds (${BANGLADESH_BOUNDS.minLat}–${BANGLADESH_BOUNDS.maxLat})`,
    )
    .max(
      BANGLADESH_BOUNDS.maxLat,
      `Latitude must be within Bangladesh bounds (${BANGLADESH_BOUNDS.minLat}–${BANGLADESH_BOUNDS.maxLat})`,
    ),
  lng: z
    .number()
    .finite()
    .min(
      BANGLADESH_BOUNDS.minLng,
      `Longitude must be within Bangladesh bounds (${BANGLADESH_BOUNDS.minLng}–${BANGLADESH_BOUNDS.maxLng})`,
    )
    .max(
      BANGLADESH_BOUNDS.maxLng,
      `Longitude must be within Bangladesh bounds (${BANGLADESH_BOUNDS.minLng}–${BANGLADESH_BOUNDS.maxLng})`,
    ),
});

export const NumericRangeSchema = z
  .object({
    min: z.number().finite().nonnegative(),
    max: z.number().finite().nonnegative(),
  })
  .refine((range) => range.min <= range.max, {
    message: "Range minimum must be less than or equal to maximum",
    path: ["min"],
  });

export const MonthSchema = z.number().int().min(1).max(12);

export const DivisionSchema = z.enum([
  "dhaka",
  "chattogram",
  "rajshahi",
  "khulna",
  "barishal",
  "sylhet",
  "rangpur",
  "mymensingh",
]);

export const DistrictTierSchema = z.enum(["flagship", "preview"]);

export const SearchAliasesSchema = z.array(NonEmptyStringSchema).default([]);

export const MediaLicenseSchema = z.enum(["own", "permissioned", "cc-by", "cc-by-sa", "cc0"]);

const SOURCE_URL_REQUIRED_LICENSES: ReadonlySet<z.infer<typeof MediaLicenseSchema>> = new Set([
  "cc-by",
  "cc-by-sa",
  "cc0",
]);

export const MediaAssetSchema = z
  .object({
    url: MediaUrlSchema,
    alt: LocalizedTextSchema,
    credit: NonEmptyStringSchema,
    license: MediaLicenseSchema,
    sourceUrl: HttpUrlSchema.optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    blurDataUrl: NonEmptyStringSchema.optional(),
  })
  .superRefine((asset, ctx) => {
    if (SOURCE_URL_REQUIRED_LICENSES.has(asset.license) && !asset.sourceUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `MediaAsset with license "${asset.license}" requires a valid sourceUrl`,
        path: ["sourceUrl"],
      });
    }
  });

export type LocalizedText = z.infer<typeof LocalizedTextSchema>;
export type Coordinates = z.infer<typeof CoordinatesSchema>;
export type NumericRange = z.infer<typeof NumericRangeSchema>;
export type Division = z.infer<typeof DivisionSchema>;
export type DistrictTier = z.infer<typeof DistrictTierSchema>;
export type MediaLicense = z.infer<typeof MediaLicenseSchema>;
export type MediaAsset = z.infer<typeof MediaAssetSchema>;
