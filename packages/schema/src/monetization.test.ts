import {
  BOOST_SLOTS,
  DEFAULT_MONETIZATION_PUBLIC_CONFIG,
  DISTRICT_PRICING_TIERS,
  DISTRICT_TIER_A_SLUGS,
  DISTRICT_TIER_B_SLUGS,
  OFFICIAL_DISTRICT_SLUGS,
  PARTNER_CATEGORIES,
  PAYMENT_PROVIDERS,
  SLOT_MAX_CAPACITY,
  TIER_PACKAGE_MATRIX,
  getDistrictPricingTier,
  getPackagePriceBdt,
} from "@64places/config";
import { describe, expect, it } from "vitest";
import {
  DistrictLiveOverrideInputSchema,
  MonetizationSettingsSchema,
  PartnerApplyInputSchema,
  PlacementTrackInputSchema,
  PublicPlacementsResponseSchema,
  SafeContactHrefSchema,
  SafeHttpsUrlSchema,
  normalizeTrxId,
  resolveBilingualTextFallback,
} from "./monetization.js";

function makeValidPartnerPayload(overrides: Record<string, unknown> = {}) {
  return {
    districtSlug: "coxs-bazar",
    category: "hotel",
    slot: "stay-slot",
    durationDays: 30,
    nameEn: "Sea Crown Resort",
    nameBn: "সী ক্রাউন রিসোর্ট",
    taglineEn: "Oceanfront family stay near Kolatoli Beach",
    taglineBn: "কলাতলী সৈকতের পাশে সমুদ্রমুখী রিসোর্ট",
    addressEn: "Marine Drive, Kolatoli, Cox's Bazar",
    addressBn: "মেরিন ড্রাইভ, কলাতলী, কক্সবাজার",
    priceRangeBdt: "৳3,500 - ৳7,000",
    phone: "+8801711000000",
    whatsapp: "+8801711000000",
    mapsUrl: "https://maps.google.com/?q=21.4272,92.0058",
    websiteUrl: "https://example.com",
    imageUrl: "https://cdn.example.com/sea-crown.jpg",
    ownerName: "Karim Uddin",
    ownerEmail: "karim@example.com",
    ownerPhone: "+8801711000000",
    paymentProvider: "manual_bkash",
    trxId: "8G7H6K5L",
    senderNumber: "01711000000",
    ...overrides,
  };
}

describe("@64places/config monetization constants", () => {
  it("defines exact slot capacities, categories, providers, and 64 districts", () => {
    expect(BOOST_SLOTS).toEqual(["stay-slot", "food-slot", "shop-slot", "hero-banner"]);
    expect(PARTNER_CATEGORIES).toEqual(["hotel", "restaurant", "shop", "tour_operator"]);
    expect(PAYMENT_PROVIDERS).toEqual([
      "manual_bkash",
      "manual_nagad",
      "sslcommerz",
      "stripe",
      "complimentary",
    ]);
    expect(DISTRICT_PRICING_TIERS).toEqual(["tier_a", "tier_b", "tier_c"]);
    expect(SLOT_MAX_CAPACITY).toEqual({
      "stay-slot": 2,
      "food-slot": 2,
      "shop-slot": 2,
      "hero-banner": 1,
    });

    expect(new Set(OFFICIAL_DISTRICT_SLUGS).size).toBe(64);
    expect(DISTRICT_TIER_A_SLUGS).toHaveLength(13);
    expect(DISTRICT_TIER_B_SLUGS).toHaveLength(22);

    const tierASet = new Set<string>(DISTRICT_TIER_A_SLUGS);
    const tierBSet = new Set<string>(DISTRICT_TIER_B_SLUGS);
    const officialSet = new Set<string>(OFFICIAL_DISTRICT_SLUGS);

    expect(tierASet.size).toBe(13);
    expect(tierBSet.size).toBe(22);

    for (const slug of tierASet) {
      expect(officialSet.has(slug)).toBe(true);
      expect(tierBSet.has(slug)).toBe(false);
    }
    for (const slug of tierBSet) {
      expect(officialSet.has(slug)).toBe(true);
    }
  });

  it("classifies districts into Tier A, Tier B, and Tier C accurately", () => {
    expect(getDistrictPricingTier("coxs-bazar")).toBe("tier_a");
    expect(getDistrictPricingTier("comilla")).toBe("tier_a");
    expect(getDistrictPricingTier("dhaka")).toBe("tier_a");
    expect(getDistrictPricingTier("tangail")).toBe("tier_b");
    expect(getDistrictPricingTier("barishal")).toBe("tier_b");
    expect(getDistrictPricingTier("meherpur")).toBe("tier_c");
    expect(getDistrictPricingTier("panchagarh")).toBe("tier_c");
  });

  it("exposes BDT package pricing matching the design spec", () => {
    expect(TIER_PACKAGE_MATRIX.tier_a["stay-slot"]).toEqual({
      30: 4500,
      90: 11500,
      180: 20000,
    });
    expect(TIER_PACKAGE_MATRIX.tier_a["hero-banner"][30]).toBe(12000);
    expect(TIER_PACKAGE_MATRIX.tier_b["food-slot"]).toEqual({
      30: 2500,
      90: 6500,
      180: 11500,
    });
    expect(TIER_PACKAGE_MATRIX.tier_b["hero-banner"][30]).toBe(6500);
    expect(TIER_PACKAGE_MATRIX.tier_c["shop-slot"]).toEqual({
      30: 1500,
      90: 3900,
      180: 7000,
    });
    expect(TIER_PACKAGE_MATRIX.tier_c["hero-banner"][30]).toBe(4000);

    expect(getPackagePriceBdt("tier_a", "stay-slot", 90)).toBe(11500);
    expect(getPackagePriceBdt("tier_c", "hero-banner", 30)).toBe(4000);
    expect(getPackagePriceBdt("tier_a", "hero-banner", 90)).toBeNull();
  });
});

describe("@64places/schema monetization contracts", () => {
  it("normalizes bKash/Nagad transaction IDs by trimming, stripping whitespace, and uppercasing", () => {
    expect(normalizeTrxId("  ab9x77kp ")).toBe("AB9X77KP");
    expect(normalizeTrxId(" 8g 7h\t6k5l ")).toBe("8G7H6K5L");
  });

  it("enforces strict https-only URLs in SafeHttpsUrlSchema", () => {
    expect(SafeHttpsUrlSchema.safeParse("https://example.com").success).toBe(true);
    expect(SafeHttpsUrlSchema.safeParse("https://hotel.bd/rooms?id=1").success).toBe(true);
    expect(SafeHttpsUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(SafeHttpsUrlSchema.safeParse("JAVASCRIPT:alert(1)").success).toBe(false);
    expect(SafeHttpsUrlSchema.safeParse("data:text/html,<script>alert(1)</script>").success).toBe(
      false,
    );
    expect(SafeHttpsUrlSchema.safeParse("http://example.com").success).toBe(false);
    expect(SafeHttpsUrlSchema.safeParse("").success).toBe(false);
    expect(SafeHttpsUrlSchema.safeParse("not-a-url").success).toBe(false);
  });

  it("allows only https and tel schemes in SafeContactHrefSchema", () => {
    expect(SafeContactHrefSchema.safeParse("https://example.com").success).toBe(true);
    expect(SafeContactHrefSchema.safeParse("tel:+8801711000000").success).toBe(true);
    expect(SafeContactHrefSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(SafeContactHrefSchema.safeParse("data:text/plain,hello").success).toBe(false);
    expect(SafeContactHrefSchema.safeParse("http://example.com").success).toBe(false);
    expect(SafeContactHrefSchema.safeParse("tel:javascript:alert(1)").success).toBe(false);
  });

  it("rejects javascript: and non-https URLs in PartnerApplyInputSchema", () => {
    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({ websiteUrl: "javascript:alert(1)" }),
      ).success,
    ).toBe(false);
    expect(
      PartnerApplyInputSchema.safeParse(makeValidPartnerPayload({ mapsUrl: "javascript:alert(1)" }))
        .success,
    ).toBe(false);
    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({ imageUrl: "http://example.com/photo.jpg" }),
      ).success,
    ).toBe(false);
  });

  it("validates manual bKash/Nagad TrxID and senderNumber requirements and normalizes trxId", () => {
    const validResult = PartnerApplyInputSchema.safeParse(
      makeValidPartnerPayload({
        websiteUrl: "https://example.com",
        paymentProvider: "manual_bkash",
        trxId: "  8g7h 6k5l ",
        senderNumber: "01711000000",
      }),
    );
    expect(validResult.success).toBe(true);
    if (validResult.success) {
      expect(validResult.data.trxId).toBe("8G7H6K5L");
    }

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "manual_bkash",
          trxId: undefined,
        }),
      ).success,
    ).toBe(false);

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "manual_nagad",
          trxId: "  ab12 ",
        }),
      ).success,
    ).toBe(false);

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "manual_bkash",
          senderNumber: undefined,
        }),
      ).success,
    ).toBe(false);

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "manual_nagad",
          senderNumber: "01711",
        }),
      ).success,
    ).toBe(false);

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "manual_bkash",
          senderNumber: "abcdefghij",
        }),
      ).success,
    ).toBe(false);

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "manual_nagad",
          senderNumber: "01711-abc-000",
        }),
      ).success,
    ).toBe(false);

    const dashedSender = PartnerApplyInputSchema.safeParse(
      makeValidPartnerPayload({
        paymentProvider: "manual_bkash",
        senderNumber: "+880 1711-000000",
      }),
    );
    expect(dashedSender.success).toBe(true);
    if (dashedSender.success) {
      expect(dashedSender.data.senderNumber).toBe("+8801711000000");
    }

    expect(
      PartnerApplyInputSchema.safeParse(
        makeValidPartnerPayload({
          paymentProvider: "sslcommerz",
          trxId: undefined,
          senderNumber: undefined,
        }),
      ).success,
    ).toBe(true);
  });

  it("supports single-language partner submissions with bilingual fallback helper and rejects invalid districts", () => {
    const singleLang = PartnerApplyInputSchema.safeParse(
      makeValidPartnerPayload({
        nameBn: undefined,
        taglineBn: undefined,
        addressBn: undefined,
      }),
    );
    expect(singleLang.success).toBe(true);

    const missingBothNames = PartnerApplyInputSchema.safeParse(
      makeValidPartnerPayload({
        nameEn: "   ",
        nameBn: undefined,
      }),
    );
    expect(missingBothNames.success).toBe(false);

    const invalidDistrict = PartnerApplyInputSchema.safeParse(
      makeValidPartnerPayload({ districtSlug: "atlantis" }),
    );
    expect(invalidDistrict.success).toBe(false);

    expect(resolveBilingualTextFallback("Sea Crown", undefined)).toEqual({
      en: "Sea Crown",
      bn: "Sea Crown",
      needsTranslationPolish: true,
    });
    expect(resolveBilingualTextFallback(undefined, "সী ক্রাউন")).toEqual({
      en: "সী ক্রাউন",
      bn: "সী ক্রাউন",
      needsTranslationPolish: true,
    });
    expect(resolveBilingualTextFallback("Sea Crown", "সী ক্রাউন")).toEqual({
      en: "Sea Crown",
      bn: "সী ক্রাউন",
      needsTranslationPolish: false,
    });
  });

  it("validates PlacementTrackInputSchema", () => {
    expect(
      PlacementTrackInputSchema.safeParse({
        campaignId: "550e8400-e29b-41d4-a716-446655440000",
        kind: "click",
      }).success,
    ).toBe(true);
    expect(
      PlacementTrackInputSchema.safeParse({
        campaignId: "not-a-uuid",
        kind: "impression",
      }).success,
    ).toBe(false);
    expect(
      PlacementTrackInputSchema.safeParse({
        campaignId: "550e8400-e29b-41d4-a716-446655440000",
        kind: "hover",
      }).success,
    ).toBe(false);
  });

  it("validates MonetizationSettingsSchema including AdSense publisherId regex when enabled", () => {
    expect(MonetizationSettingsSchema.safeParse(DEFAULT_MONETIZATION_PUBLIC_CONFIG).success).toBe(
      true,
    );

    expect(
      MonetizationSettingsSchema.safeParse({
        ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
        adsense: {
          ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.adsense,
          enabled: true,
          publisherId: "ca-pub-1234567890123456",
        },
      }).success,
    ).toBe(true);

    expect(
      MonetizationSettingsSchema.safeParse({
        ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
        adsense: {
          ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.adsense,
          enabled: true,
          publisherId: "ca-pub-1234",
        },
      }).success,
    ).toBe(false);

    expect(
      MonetizationSettingsSchema.safeParse({
        ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
        adsense: {
          ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.adsense,
          enabled: true,
          publisherId: "",
        },
      }).success,
    ).toBe(false);
  });

  it("validates PublicPlacementsResponseSchema", () => {
    expect(
      PublicPlacementsResponseSchema.safeParse({
        ok: true,
        degraded: true,
        districtSlug: "comilla",
        placements: {},
        overrides: [],
        monetization: DEFAULT_MONETIZATION_PUBLIC_CONFIG,
      }).success,
    ).toBe(true);

    expect(
      PublicPlacementsResponseSchema.safeParse({
        ok: true,
        degraded: false,
        districtSlug: "comilla",
        placements: {
          "stay-slot": [
            {
              campaignId: "550e8400-e29b-41d4-a716-446655440000",
              partnerId: "660e8400-e29b-41d4-a716-446655440000",
              slot: "stay-slot",
              category: "hotel",
              name: { en: "Comilla Inn", bn: "কুমিল্লা ইন" },
              tagline: { en: "Central stay", bn: "কেন্দ্রীয় আবাসন" },
              address: { en: "Kandirpar, Cumilla", bn: "কান্দিরপাড়, কুমিল্লা" },
              priceRangeBdt: "৳2,500 - ৳4,500",
              phone: "+8801711000000",
              websiteUrl: "javascript:alert(1)",
              verified: true,
              disclosure: { en: "Featured Partner", bn: "প্রচারিত অংশীদার" },
            },
          ],
        },
        overrides: [],
        monetization: DEFAULT_MONETIZATION_PUBLIC_CONFIG,
      }).success,
    ).toBe(false);
  });

  it("validates DistrictLiveOverrideInputSchema", () => {
    expect(
      DistrictLiveOverrideInputSchema.safeParse({
        districtSlug: "bandarban",
        overrideType: "permit_alert",
        titleEn: "Update on Thanchi access",
        titleBn: "থানচি ভ্রমণ সংক্রান্ত আপডেট",
        bodyEn: "Carry original NID or passport for checkpoint verification.",
        bodyBn: "চেকপোস্ট যাচাইয়ের জন্য মূল এনআইডি বা পাসপোর্ট সাথে রাখুন।",
        severity: "warning",
        expiresAt: "2026-12-31T23:59:59Z",
      }).success,
    ).toBe(true);

    expect(
      DistrictLiveOverrideInputSchema.safeParse({
        districtSlug: "bandarban",
        overrideType: "unknown_type",
        titleEn: "Title",
        titleBn: "শিরোনাম",
        bodyEn: "Body",
        bodyBn: "বিস্তারিত",
        severity: "info",
        expiresAt: null,
      }).success,
    ).toBe(false);
  });
});
