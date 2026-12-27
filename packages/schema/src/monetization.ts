import {
  BOOST_SLOTS,
  DISTRICT_PRICING_TIERS,
  OFFICIAL_DISTRICT_SLUGS,
  PARTNER_CATEGORIES,
  PAYMENT_PROVIDERS,
} from "@64places/config";
import { z } from "zod";
import { IsoDateSchema, LocalizedTextSchema, MonthSchema, NonEmptyStringSchema } from "./common.js";

const ADSENSE_PUBLISHER_ID_RE = /^ca-pub-\d{16}$/;
const TEL_PATHNAME_RE = /^[+\d\s().-]{3,32}$/;

/**
 * Normalizes a bKash/Nagad Transaction ID (`TrxID`) by trimming, removing all whitespace,
 * and converting to uppercase so duplicate checks cannot be bypassed by casing or spaces.
 */
export function normalizeTrxId(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

/**
 * Resolves single-language merchant input into bilingual `{ en, bn }` strings,
 * marking `needsTranslationPolish` when either locale fell back to the other.
 */
export function resolveBilingualTextFallback(
  en?: string | null,
  bn?: string | null,
): { en: string; bn: string; needsTranslationPolish: boolean } {
  const cleanEn = en?.trim() ?? "";
  const cleanBn = bn?.trim() ?? "";
  if (cleanEn && cleanBn) {
    return { en: cleanEn, bn: cleanBn, needsTranslationPolish: false };
  }
  const fallback = cleanEn || cleanBn;
  return {
    en: cleanEn || fallback,
    bn: cleanBn || fallback,
    needsTranslationPolish: true,
  };
}

function parseSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function parseSafeContactHref(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:") {
      return parsed.hostname.length > 0;
    }
    if (parsed.protocol === "tel:") {
      return TEL_PATHNAME_RE.test(parsed.pathname.trim());
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Strict `https://` URL validator that rejects `http:`, `javascript:`, `data:`, and malformed URLs.
 */
export const SafeHttpsUrlSchema = z
  .string()
  .trim()
  .refine(parseSafeHttpsUrl, "Must be a valid https:// URL");

/**
 * Render/link safety validator allowing strictly `https:` or `tel:` contact links.
 */
export const SafeContactHrefSchema = z
  .string()
  .trim()
  .refine(parseSafeContactHref, "Must be a valid https:// or tel: link");

export const OfficialDistrictSlugSchema = z.enum(OFFICIAL_DISTRICT_SLUGS);
export const BoostSlotSchema = z.enum(BOOST_SLOTS);
export const BoostDurationDaysSchema = z.union([z.literal(30), z.literal(90), z.literal(180)]);
export const PartnerCategoryKindSchema = z.enum(PARTNER_CATEGORIES);
export const PaymentProviderSchema = z.enum(PAYMENT_PROVIDERS);
export const DistrictPricingTierSchema = z.enum(DISTRICT_PRICING_TIERS);

function requireAtLeastOneLocaleText(
  enValue: string | undefined,
  bnValue: string | undefined,
  fieldLabel: string,
  enPath: string,
  ctx: z.RefinementCtx,
): void {
  const hasEn = (enValue?.trim().length ?? 0) > 0;
  const hasBn = (bnValue?.trim().length ?? 0) > 0;
  if (!hasEn && !hasBn) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${fieldLabel} is required in English or Bangla`,
      path: [enPath],
    });
  }
}

export const PartnerApplyInputSchema = z
  .object({
    districtSlug: OfficialDistrictSlugSchema,
    category: PartnerCategoryKindSchema,
    slot: BoostSlotSchema,
    durationDays: BoostDurationDaysSchema,
    nameEn: z.string().trim().max(160).optional(),
    nameBn: z.string().trim().max(160).optional(),
    taglineEn: z.string().trim().max(240).optional(),
    taglineBn: z.string().trim().max(240).optional(),
    addressEn: z.string().trim().max(280).optional(),
    addressBn: z.string().trim().max(280).optional(),
    priceRangeBdt: NonEmptyStringSchema.max(80),
    phone: NonEmptyStringSchema.min(7).max(24),
    whatsapp: z.string().trim().min(7).max(24).optional(),
    mapsUrl: SafeHttpsUrlSchema.optional(),
    websiteUrl: SafeHttpsUrlSchema.optional(),
    imageUrl: SafeHttpsUrlSchema.optional(),
    ownerName: NonEmptyStringSchema.max(120),
    ownerEmail: z.string().trim().email().max(160).optional(),
    ownerPhone: NonEmptyStringSchema.min(7).max(24),
    paymentProvider: PaymentProviderSchema,
    trxId: z
      .string()
      .transform((value) => normalizeTrxId(value))
      .optional(),
    senderNumber: z
      .string()
      .trim()
      .max(24)
      .transform((value) => value.replace(/[\s-]+/g, ""))
      .optional(),
  })
  .superRefine((data, ctx) => {
    requireAtLeastOneLocaleText(data.nameEn, data.nameBn, "Business name", "nameEn", ctx);
    requireAtLeastOneLocaleText(
      data.taglineEn,
      data.taglineBn,
      "Business tagline",
      "taglineEn",
      ctx,
    );
    requireAtLeastOneLocaleText(
      data.addressEn,
      data.addressBn,
      "Business address",
      "addressEn",
      ctx,
    );

    if (data.paymentProvider === "manual_bkash" || data.paymentProvider === "manual_nagad") {
      if (!data.trxId || data.trxId.length < 6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Transaction ID (TrxID) must be at least 6 characters for bKash/Nagad",
          path: ["trxId"],
        });
      }
      const normalizedSender = data.senderNumber?.replace(/[\s-]+/g, "") ?? "";
      if (!/^\+?\d{10,15}$/.test(normalizedSender)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Sender mobile number must be 10 to 15 digits (optional leading +) for bKash/Nagad",
          path: ["senderNumber"],
        });
      }
    }
  });

export const PlacementTrackInputSchema = z.object({
  campaignId: z.string().uuid(),
  kind: z.enum(["impression", "click"]),
});

export const MonetizationSettingsSchema = z
  .object({
    adsense: z.object({
      enabled: z.boolean(),
      publisherId: z.string().trim(),
      density: z.enum(["minimal", "balanced", "high"]),
      slotIds: z.record(z.string(), z.string()),
    }),
    affiliates: z.object({
      enabled: z.boolean(),
      bookingAid: z.string().trim(),
      agodaCid: z.string().trim(),
      gozayaanRef: z.string().trim(),
      sharetripRef: z.string().trim(),
      shohozRef: z.string().trim(),
    }),
    payments: z.object({
      bkashNumber: z.string().trim(),
      bkashType: z.enum(["personal", "merchant", "agent"]),
      nagadNumber: z.string().trim(),
      nagadType: z.enum(["personal", "merchant", "agent"]),
      sslcommerzEnabled: z.boolean(),
      sslcommerzSandbox: z.boolean(),
    }),
    seasonalSpotlight: z.object({
      month: MonthSchema,
      featuredDistrictSlugs: z.array(OfficialDistrictSlugSchema),
      autoRotate: z.boolean(),
    }),
  })
  .superRefine((settings, ctx) => {
    if (settings.adsense.enabled && !ADSENSE_PUBLISHER_ID_RE.test(settings.adsense.publisherId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "AdSense publisherId must match ca-pub-XXXXXXXXXXXXXXXX when AdSense is enabled",
        path: ["adsense", "publisherId"],
      });
    }
  });

export const OverrideTypeSchema = z.enum([
  "advisory",
  "fare_update",
  "seasonal_notice",
  "permit_alert",
]);

export const OverrideSeveritySchema = z.enum(["info", "warning", "critical"]);

export const DistrictLiveOverrideInputSchema = z.object({
  districtSlug: OfficialDistrictSlugSchema,
  overrideType: OverrideTypeSchema,
  titleEn: NonEmptyStringSchema.max(160),
  titleBn: NonEmptyStringSchema.max(160),
  bodyEn: NonEmptyStringSchema.max(1000),
  bodyBn: NonEmptyStringSchema.max(1000),
  severity: OverrideSeveritySchema,
  active: z.boolean().default(true),
  expiresAt: IsoDateSchema.nullable().optional(),
});

export const PublicPlacedPartnerSchema = z.object({
  campaignId: z.string().uuid(),
  partnerId: z.string().uuid(),
  slot: BoostSlotSchema,
  category: PartnerCategoryKindSchema,
  name: LocalizedTextSchema,
  tagline: LocalizedTextSchema,
  address: LocalizedTextSchema,
  priceRangeBdt: NonEmptyStringSchema,
  phone: NonEmptyStringSchema,
  whatsapp: NonEmptyStringSchema.nullable().optional(),
  mapsUrl: SafeHttpsUrlSchema.nullable().optional(),
  websiteUrl: SafeHttpsUrlSchema.nullable().optional(),
  imageUrl: SafeHttpsUrlSchema.nullable().optional(),
  verified: z.boolean(),
  disclosure: LocalizedTextSchema,
});

export const PublicDistrictOverrideSchema = z.object({
  id: z.string().uuid(),
  districtSlug: OfficialDistrictSlugSchema,
  overrideType: OverrideTypeSchema,
  title: LocalizedTextSchema,
  body: LocalizedTextSchema,
  severity: OverrideSeveritySchema,
  expiresAt: IsoDateSchema.nullable().optional(),
});

export const PublicPlacementsResponseSchema = z.object({
  ok: z.literal(true),
  degraded: z.boolean(),
  districtSlug: OfficialDistrictSlugSchema,
  placements: z.record(BoostSlotSchema, z.array(PublicPlacedPartnerSchema)),
  overrides: z.array(PublicDistrictOverrideSchema),
  monetization: MonetizationSettingsSchema,
});

export const SslcommerzIpnPayloadSchema = z.object({
  val_id: NonEmptyStringSchema,
  tran_id: NonEmptyStringSchema,
  amount: z.union([z.number().positive(), NonEmptyStringSchema]),
  currency: NonEmptyStringSchema.default("BDT"),
  status: NonEmptyStringSchema,
});

export type OfficialDistrictSlugValue = z.infer<typeof OfficialDistrictSlugSchema>;
export type BoostSlotValue = z.infer<typeof BoostSlotSchema>;
export type BoostDurationDaysValue = z.infer<typeof BoostDurationDaysSchema>;
export type PartnerCategoryKindValue = z.infer<typeof PartnerCategoryKindSchema>;
export type PaymentProviderValue = z.infer<typeof PaymentProviderSchema>;
export type DistrictPricingTierValue = z.infer<typeof DistrictPricingTierSchema>;
export type PartnerApplyInput = z.infer<typeof PartnerApplyInputSchema>;
export type PlacementTrackInput = z.infer<typeof PlacementTrackInputSchema>;
export type MonetizationSettings = z.infer<typeof MonetizationSettingsSchema>;
export type OverrideType = z.infer<typeof OverrideTypeSchema>;
export type OverrideSeverity = z.infer<typeof OverrideSeveritySchema>;
export type DistrictLiveOverrideInput = z.infer<typeof DistrictLiveOverrideInputSchema>;
export type PublicPlacedPartner = z.infer<typeof PublicPlacedPartnerSchema>;
export type PublicDistrictOverride = z.infer<typeof PublicDistrictOverrideSchema>;
export type PublicPlacementsResponse = z.infer<typeof PublicPlacementsResponseSchema>;
export type SslcommerzIpnPayload = z.infer<typeof SslcommerzIpnPayloadSchema>;
