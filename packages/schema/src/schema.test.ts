import { describe, expect, it } from "vitest";
import {
  CoordinatesSchema,
  DistrictBundleSchema,
  DistrictSchema,
  DivisionSchema,
  FoodSchema,
  ForeignVisitorInfoSchema,
  LocalizedTextSchema,
  MediaAssetSchema,
  MediaUrlSchema,
  PartnerSchema,
  PlaceSchema,
  ProductSchema,
  PromotionSchema,
  RestaurantSchema,
  RouteSchema,
  StaySchema,
  isRouteStale,
  parseDistrictBundle,
  validatePublishableDistrict,
  type DistrictBundle,
  type MediaAsset,
} from "./index.js";

function makeValidMedia(): MediaAsset {
  return {
    url: "https://media.64places.example/sylhet/ratargul.avif",
    alt: {
      en: "Boat moving through Ratargul swamp forest in Sylhet",
      bn: "সিলেটের রাতারগুল জলাবনে নৌকা ভ্রমণ",
    },
    credit: "64 Places Editorial Team",
    license: "own",
    width: 1600,
    height: 1067,
  };
}

function makeValidForeignVisitorInfo(overrides: Record<string, unknown> = {}) {
  return {
    permitRequired: false,
    atmAndCashNote: {
      en: "ATMs are available in Sylhet city; carry cash for rural spots.",
      bn: "সিলেট শহরে এটিএম পাওয়া যায়; গ্রামীণ এলাকায় নগদ টাকা সাথে রাখুন।",
    },
    networkCoverage: {
      en: "Strong 4G in the city; intermittent near border tea gardens.",
      bn: "শহরে ভালো ৪জি নেটওয়ার্ক; সীমান্তবর্তী চা বাগানে দুর্বল হতে পারে।",
    },
    etiquetteAndSafety: {
      en: "Dress modestly at shrines and follow boat safety guidance during monsoon.",
      bn: "মাজারে শালীন পোশাক পরুন এবং বর্ষায় নৌকা ভ্রমণে নিরাপত্তা নির্দেশনা মানুন।",
    },
    touristPoliceContact: "+8801320160000",
    ...overrides,
  };
}

function makeValidRoute(overrides: Record<string, unknown> = {}) {
  return {
    id: "dhaka-to-sylhet-train",
    districtSlug: "sylhet",
    origin: "dhaka",
    summaryMode: "train",
    easiestBadge: true,
    totalDistanceKm: 245,
    totalDurationMin: { min: 360, max: 450 },
    totalFareBdt: { min: 320, max: 1100 },
    tips: {
      en: "Book early on eticket.railway.gov.bd for weekends.",
      bn: "সপ্তাহান্তে ভ্রমণের জন্য আগেই রেলওয়ে ই-টিকিট কেটে নিন।",
    },
    bookingLinks: [
      {
        label: { en: "Bangladesh Railway e-Ticket", bn: "বাংলাদেশ রেলওয়ে ই-টিকিট" },
        url: "https://eticket.railway.gov.bd/",
      },
    ],
    legs: [
      {
        mode: "train",
        fromHub: { en: "Kamalapur Railway Station, Dhaka", bn: "কমলাপুর রেলওয়ে স্টেশন, ঢাকা" },
        toHub: { en: "Sylhet Railway Station", bn: "সিলেট রেলওয়ে স্টেশন" },
        operators: ["Parabat Express", "Joyantika Express"],
        durationMin: { min: 360, max: 450 },
        fareBdt: { min: 320, max: 1100 },
      },
    ],
    lastVerified: "2026-12-01",
    searchAliases: ["dhaka sylhet train", "parabat express", "কমলাপুর সিলেট ট্রেন"],
    ...overrides,
  };
}

function makeValidFlagshipBundle(overrides: Partial<DistrictBundle> = {}): DistrictBundle {
  return {
    district: {
      slug: "sylhet",
      name: { en: "Sylhet", bn: "সিলেট" },
      division: "sylhet",
      tier: "flagship",
      tagline: {
        en: "Tea gardens, swamp forests, and stone rivers",
        bn: "চা বাগান, জলাবন ও পাথুরে নদীর দেশ",
      },
      knownFor: [
        { en: "Tea gardens", bn: "চা বাগান" },
        { en: "Ratargul swamp forest", bn: "রাতারগুল জলাবন" },
      ],
      distanceFromDhakaKm: 245,
      coordinates: { lat: 24.8949, lng: 91.8687 },
      heroMedia: makeValidMedia(),
      introStory: {
        en: "Nestled in northeastern Bangladesh, Sylhet blends lush hills with riverine folklore.",
        bn: "বাংলাদেশের উত্তর-পূর্বাঞ্চলে অবস্থিত সিলেট সবুজ পাহাড় ও নদীর ঐতিহ্যে সমৃদ্ধ।",
      },
      bestMonths: [10, 11, 12, 1, 2, 3],
      climateSummary: {
        en: "Mild winters and heavy monsoon rainfall feeding waterfalls.",
        bn: "শীতকাল আরামদায়ক এবং বর্ষায় ভারী বৃষ্টিতে ঝর্ণা প্রাণ ফিরে পায়।",
      },
      foreignVisitorInfo: makeValidForeignVisitorInfo(),
      nearbyDistrictSlugs: ["moulvibazar", "sunamganj"],
      updatedAt: "2026-12-01",
      searchAliases: ["sylhet", "সিলেট", "silet"],
    } as DistrictBundle["district"],
    places: [
      {
        slug: "ratargul-swamp-forest",
        districtSlug: "sylhet",
        name: { en: "Ratargul Swamp Forest", bn: "রাতারগুল জলাবন" },
        category: "nature",
        coordinates: { lat: 25.0017, lng: 91.9333 },
        story: {
          en: "One of the few freshwater swamp forests in Bangladesh.",
          bn: "বাংলাদেশের হাতেগোনা মিঠাপানির জলাবনগুলোর একটি।",
        },
        entryFeeBdt: { min: 50, max: 50 },
        openingHours: { en: "7:00 AM – 5:00 PM", bn: "সকাল ৭টা – বিকাল ৫টা" },
        bestMonths: [7, 8, 9, 10],
        unescoFlag: false,
        media: [makeValidMedia()],
        updatedAt: "2026-12-01",
        searchAliases: ["ratargul", "রাতারগুল", "swamp forest"],
      },
    ],
    foods: [
      {
        slug: "satkora-beef",
        districtSlug: "sylhet",
        name: { en: "Satkora Beef", bn: "সাতকড়া মাংস" },
        description: {
          en: "Slow-cooked beef scented with native citrus rind.",
          bn: "স্থানীয় সাতকড়ার সুবাসে রান্না করা গরুর মাংস।",
        },
        priceRangeBdt: { min: 250, max: 500 },
        whereToTry: [
          {
            name: { en: "Panshi Restaurant", bn: "পানসি রেস্টুরেন্ট" },
            area: { en: "Zindabazar", bn: "জিন্দাবাজার" },
          },
        ],
        media: makeValidMedia(),
        updatedAt: "2026-12-01",
        searchAliases: ["satkora", "সাতকড়া", "sylhet food"],
      },
    ],
    products: [
      {
        slug: "sylhet-tea",
        districtSlug: "sylhet",
        name: { en: "Sylhet Orthodox Tea", bn: "সিলেটের চা" },
        giCertified: false,
        craftStory: {
          en: "Hand-plucked leaves from rolling estates across the Surma valley.",
          bn: "সুরমা উপত্যকার চা বাগান থেকে হাতে তোলা পাতা।",
        },
        whereToBuy: { en: "Ambarkhana tea stalls", bn: "আম্বরখানা চায়ের দোকান" },
        priceRangeBdt: { min: 200, max: 900 },
        media: makeValidMedia(),
        updatedAt: "2026-12-01",
        searchAliases: ["sylhet tea", "সিলেটের চা"],
      },
    ],
    routes: [makeValidRoute() as DistrictBundle["routes"][number]],
    stays: [
      {
        id: "sylhet-grand-palace",
        districtSlug: "sylhet",
        name: { en: "Grand Palace Hotel", bn: "গ্র্যান্ড প্যালেস হোটেল" },
        tier: "mid",
        area: { en: "Zindabazar", bn: "জিন্দাবাজার" },
        priceBandBdt: { min: 3500, max: 6500 },
        bookingUrl: "https://example.com/grand-palace",
        isSponsored: false,
        lastVerified: "2026-12-01",
        searchAliases: ["grand palace sylhet"],
      },
    ],
    ...overrides,
  };
}

describe("@64places/schema common primitives", () => {
  it("test_rejects_whitespace_only_localized_text", () => {
    const result = LocalizedTextSchema.safeParse({ en: "   ", bn: "সিলেট" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "en")).toBe(true);
    }

    const bnWhitespace = LocalizedTextSchema.safeParse({ en: "Sylhet", bn: "\t\n " });
    expect(bnWhitespace.success).toBe(false);
  });

  it("test_rejects_swapped_or_out_of_bounds_coordinates", () => {
    const swapped = CoordinatesSchema.safeParse({ lat: 91.86, lng: 24.89 });
    expect(swapped.success).toBe(false);
    if (!swapped.success) {
      const messages = swapped.error.issues.map((issue) => issue.message).join(" ");
      expect(messages.toLowerCase()).toContain("bounds");
    }

    const outside = CoordinatesSchema.safeParse({ lat: 19.9, lng: 93.5 });
    expect(outside.success).toBe(false);

    const valid = CoordinatesSchema.safeParse({ lat: 24.8949, lng: 91.8687 });
    expect(valid.success).toBe(true);
  });

  it("validates all 8 official divisions of Bangladesh", () => {
    expect(DivisionSchema.options).toEqual([
      "dhaka",
      "chattogram",
      "rajshahi",
      "khulna",
      "barishal",
      "sylhet",
      "rangpur",
      "mymensingh",
    ]);
  });

  it("enforces MediaAsset alt, credit, and explicit license", () => {
    expect(MediaAssetSchema.safeParse(makeValidMedia()).success).toBe(true);
    expect(
      MediaAssetSchema.safeParse({ ...makeValidMedia(), url: "/images/sylhet/ratargul.avif" })
        .success,
    ).toBe(true);
    expect(
      MediaAssetSchema.safeParse({ ...makeValidMedia(), url: "//evil.example/image.jpg" }).success,
    ).toBe(false);
    expect(
      MediaAssetSchema.safeParse({ ...makeValidMedia(), url: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(MediaAssetSchema.safeParse({ ...makeValidMedia(), license: "unknown" }).success).toBe(
      false,
    );
    expect(MediaAssetSchema.safeParse({ ...makeValidMedia(), credit: "   " }).success).toBe(false);
    expect(
      MediaAssetSchema.safeParse({ ...makeValidMedia(), alt: { en: " ", bn: "রাতারগুল" } }).success,
    ).toBe(false);
  });

  it("rejects backslashes and ASCII control characters in MediaUrlSchema", () => {
    expect(MediaUrlSchema.safeParse("/images/sylhet/ratargul.avif").success).toBe(true);
    expect(MediaUrlSchema.safeParse("/\\evil.example/img.webp").success).toBe(false);
    expect(MediaUrlSchema.safeParse("/images/dir\\file.webp").success).toBe(false);
    expect(MediaUrlSchema.safeParse("/images/a\u0000b.webp").success).toBe(false);
    expect(MediaUrlSchema.safeParse("/images/a\u001fb.webp").success).toBe(false);
    expect(MediaUrlSchema.safeParse("/images/a\u007fb.webp").success).toBe(false);
    expect(MediaUrlSchema.safeParse("/images/a\nb.webp").success).toBe(false);
  });

  it("requires valid sourceUrl for cc-by, cc-by-sa, and cc0 MediaAsset licenses", () => {
    for (const license of ["cc-by", "cc-by-sa", "cc0"] as const) {
      const missingSource = MediaAssetSchema.safeParse({ ...makeValidMedia(), license });
      expect(missingSource.success).toBe(false);
      if (!missingSource.success) {
        expect(missingSource.error.issues.some((issue) => issue.path[0] === "sourceUrl")).toBe(
          true,
        );
      }

      const withSource = MediaAssetSchema.safeParse({
        ...makeValidMedia(),
        license,
        sourceUrl: "https://commons.wikimedia.org/wiki/File:Ratargul.jpg",
      });
      expect(withSource.success).toBe(true);
    }

    expect(MediaAssetSchema.safeParse({ ...makeValidMedia(), license: "own" }).success).toBe(true);
    expect(
      MediaAssetSchema.safeParse({ ...makeValidMedia(), license: "permissioned" }).success,
    ).toBe(true);
  });
});

describe("@64places/schema entities", () => {
  it("test_rejects_invalid_route_fare_range_and_empty_legs", () => {
    const emptyLegs = RouteSchema.safeParse(makeValidRoute({ legs: [] }));
    expect(emptyLegs.success).toBe(false);

    const reversedFare = RouteSchema.safeParse(
      makeValidRoute({ totalFareBdt: { min: 1500, max: 900 } }),
    );
    expect(reversedFare.success).toBe(false);

    const reversedDuration = RouteSchema.safeParse(
      makeValidRoute({ totalDurationMin: { min: 500, max: 300 } }),
    );
    expect(reversedDuration.success).toBe(false);

    const invalidDate = RouteSchema.safeParse(makeValidRoute({ lastVerified: "2026-02-30" }));
    expect(invalidDate.success).toBe(false);

    expect(RouteSchema.safeParse(makeValidRoute()).success).toBe(true);
  });

  it("test_validates_promotion_requires_disclosure_and_valid_date_window", () => {
    const basePromo = {
      partnerId: "partner-sylhet-resort",
      placement: "stay-slot",
      districtSlugs: ["sylhet"],
      startsAt: "2026-12-01",
      endsAt: "2026-12-31",
      targetUrl: "https://example.com/offer",
      disclosureLabel: { en: "Sponsored", bn: "প্রচারিত" },
      active: true,
    };

    expect(PromotionSchema.safeParse(basePromo).success).toBe(true);
    expect(
      PromotionSchema.safeParse({
        ...basePromo,
        disclosureLabel: { en: "   ", bn: "প্রচারিত" },
      }).success,
    ).toBe(false);
    expect(
      PromotionSchema.safeParse({
        ...basePromo,
        startsAt: "2026-12-31",
        endsAt: "2026-12-31",
      }).success,
    ).toBe(false);
    expect(
      PromotionSchema.safeParse({
        ...basePromo,
        startsAt: "2027-01-05",
        endsAt: "2026-12-31",
      }).success,
    ).toBe(false);
  });

  it("test_accepts_minimal_preview_district_without_full_routes", () => {
    const previewDistrict = {
      slug: "bogura",
      name: { en: "Bogura", bn: "বগুড়া" },
      division: "rajshahi",
      tier: "preview",
      knownFor: [
        { en: "Bogurar Doi (GI)", bn: "বগুড়ার দই (জিআই)" },
        { en: "Mahasthangarh", bn: "মহাস্থানগড়" },
      ],
      distanceFromDhakaKm: 197,
      updatedAt: "2026-12-01",
      searchAliases: ["bogura", "bogurar doi", "বগুড়া"],
    };

    const parsed = DistrictSchema.safeParse(previewDistrict);
    expect(parsed.success).toBe(true);

    const previewBundle: DistrictBundle = {
      district: previewDistrict as DistrictBundle["district"],
      places: [],
      foods: [],
      products: [],
      routes: [],
      stays: [],
    };
    expect(DistrictBundleSchema.safeParse(previewBundle).success).toBe(true);
    expect(validatePublishableDistrict(previewBundle, new Date("2026-12-24"))).toEqual({
      valid: true,
      errors: [],
    });
  });

  it("parses Place, Food, Product, Stay, Partner, and ForeignVisitorInfo schemas", () => {
    const bundle = makeValidFlagshipBundle();
    expect(ForeignVisitorInfoSchema.safeParse(makeValidForeignVisitorInfo()).success).toBe(true);
    expect(PlaceSchema.safeParse(bundle.places[0]).success).toBe(true);
    expect(FoodSchema.safeParse(bundle.foods[0]).success).toBe(true);
    expect(ProductSchema.safeParse(bundle.products[0]).success).toBe(true);
    expect(StaySchema.safeParse(bundle.stays[0]).success).toBe(true);
    expect(
      PartnerSchema.safeParse({
        id: "partner-1",
        name: { en: "Valley Eco Resort", bn: "ভ্যালি ইকো রিসোর্ট" },
        category: "stay",
        websiteUrl: "https://example.com/resort",
        active: true,
      }).success,
    ).toBe(true);
  });

  it("requires non-empty bilingual permitDetails when ForeignVisitorInfo permitRequired is true", () => {
    const missingPermitDetails = ForeignVisitorInfoSchema.safeParse(
      makeValidForeignVisitorInfo({ permitRequired: true }),
    );
    expect(missingPermitDetails.success).toBe(false);
    if (!missingPermitDetails.success) {
      expect(
        missingPermitDetails.error.issues.some((issue) => issue.path[0] === "permitDetails"),
      ).toBe(true);
    }

    const blankPermitDetails = ForeignVisitorInfoSchema.safeParse(
      makeValidForeignVisitorInfo({
        permitRequired: true,
        permitDetails: { en: "   ", bn: "পারমিট প্রয়োজন" },
      }),
    );
    expect(blankPermitDetails.success).toBe(false);

    const validPermitDetails = ForeignVisitorInfoSchema.safeParse(
      makeValidForeignVisitorInfo({
        permitRequired: true,
        permitDetails: {
          en: "Register with the district administration prior to travel.",
          bn: "ভ্রমণের আগে জেলা প্রশাসনের কাছে নিবন্ধন করতে হবে।",
        },
      }),
    );
    expect(validPermitDetails.success).toBe(true);
  });
});

describe("@64places/schema validators", () => {
  it("test_detects_stale_route_over_90_days_and_blocks_publish_over_12_months", () => {
    const refDate = new Date("2026-12-24T00:00:00Z");
    expect(isRouteStale("2026-01-01", refDate, 90)).toBe(true);
    expect(isRouteStale("2026-11-01", refDate, 90)).toBe(false);
    expect(isRouteStale("2026-09-25", refDate, 90)).toBe(false);
    expect(isRouteStale("not-a-date", refDate, 90)).toBe(true);

    const staleBundle = makeValidFlagshipBundle({
      routes: [makeValidRoute({ lastVerified: "2025-11-01" }) as DistrictBundle["routes"][number]],
    });
    const staleResult = validatePublishableDistrict(staleBundle, refDate);
    expect(staleResult.valid).toBe(false);
    expect(staleResult.errors.some((err) => err.toLowerCase().includes("365"))).toBe(true);

    const noPlacesBundle = makeValidFlagshipBundle({ places: [] });
    const noPlacesResult = validatePublishableDistrict(noPlacesBundle, refDate);
    expect(noPlacesResult.valid).toBe(false);

    const noRoutesBundle = makeValidFlagshipBundle({ routes: [] });
    const noRoutesResult = validatePublishableDistrict(noRoutesBundle, refDate);
    expect(noRoutesResult.valid).toBe(false);
  });

  it("parses valid DistrictBundle with optional collections and rejects malformed input", () => {
    const fullBundle = makeValidFlagshipBundle({
      traditions: [
        {
          slug: "manipuri-ras-leela",
          districtSlug: "sylhet",
          name: { en: "Ras Leela", bn: "রাসলীলা" },
          description: {
            en: "Traditional autumn festival celebrated with music and dance.",
            bn: "নৃত্য ও সঙ্গীতের মাধ্যমে উদযাপিত ঐতিহ্যবাহী শরৎ উৎসব।",
          },
          updatedAt: "2026-12-01",
          searchAliases: ["ras leela", "রাসলীলা"],
        },
      ],
      stories: [
        {
          slug: "surma-river-tales",
          districtSlug: "sylhet",
          title: { en: "Tales Along the Surma", bn: "সুরমা পাড়ের গল্প" },
          summary: { en: "River life in Sylhet town.", bn: "সিলেট শহরের নদীর জীবন।" },
          body: {
            en: "From Keane Bridge to quiet riverbanks at dusk.",
            bn: "কিন ব্রিজ থেকে গোধূলির শান্ত নদীর তীর।",
          },
          updatedAt: "2026-12-01",
          searchAliases: ["surma"],
        },
      ],
      heritages: [
        {
          slug: "keane-bridge",
          districtSlug: "sylhet",
          name: { en: "Keane Bridge", bn: "কিন ব্রিজ" },
          heritageType: "architectural",
          summary: {
            en: "Historic iron arch bridge spanning the Surma River.",
            bn: "সুরমা নদীর ওপর ঐতিহাসিক লোহার সেতু।",
          },
          unescoFlag: false,
          coordinates: { lat: 24.8891, lng: 91.8685 },
          updatedAt: "2026-12-01",
          searchAliases: ["keane bridge", "কিন ব্রিজ"],
        },
      ],
      itineraries: [
        {
          slug: "sylhet-2-day-classic",
          districtSlug: "sylhet",
          title: { en: "2-Day Sylhet Classic", bn: "সিলেটে ২ দিনের ভ্রমণ" },
          durationDays: 2,
          summary: {
            en: "Highlights across swamp forest, river stones, and local food.",
            bn: "জলাবন, পাথুরে নদী ও স্থানীয় খাবারের সেরা অভিজ্ঞতা।",
          },
          days: [
            {
              dayNumber: 1,
              title: { en: "Ratargul & City Shrines", bn: "রাতারগুল ও শহর ভ্রমণ" },
              placeSlugs: ["ratargul-swamp-forest"],
              summary: {
                en: "Morning boat ride followed by evening local dinner.",
                bn: "সকালে নৌকা ভ্রমণ ও সন্ধ্যায় স্থানীয় খাবার।",
              },
            },
          ],
          updatedAt: "2026-12-01",
          searchAliases: ["sylhet itinerary"],
        },
      ],
      events: [
        {
          slug: "tea-garden-winter-fair",
          districtSlug: "sylhet",
          name: { en: "Winter Craft Fair", bn: "শীতকালীন কারুমেলা" },
          description: {
            en: "Annual community fair celebrating local crafts.",
            bn: "স্থানীয় কারুশিল্প নিয়ে বার্ষিক মেলা।",
          },
          months: [12, 1],
          updatedAt: "2026-12-01",
          searchAliases: ["sylhet winter fair"],
        },
      ],
      promotions: [
        {
          partnerId: "partner-1",
          placement: "stay-slot",
          districtSlugs: ["sylhet"],
          startsAt: "2026-12-01",
          endsAt: "2026-12-31",
          targetUrl: "https://example.com/resort",
          disclosureLabel: { en: "Sponsored", bn: "প্রচারিত" },
          active: true,
        },
      ],
    });

    const parsed = parseDistrictBundle(fullBundle);
    expect(parsed.district.slug).toBe("sylhet");
    expect(parsed.traditions).toHaveLength(1);
    expect(validatePublishableDistrict(parsed, new Date("2026-12-24T00:00:00Z"))).toEqual({
      valid: true,
      errors: [],
    });

    expect(() => parseDistrictBundle({ district: { slug: "INVALID SLUG" } })).toThrow();
  });

  it("blocks flagship publish when flagship-only fields are missing", () => {
    const incompleteFlagship: DistrictBundle = {
      district: {
        slug: "sylhet",
        name: { en: "Sylhet", bn: "সিলেট" },
        division: "sylhet",
        tier: "flagship",
        knownFor: [{ en: "Tea gardens", bn: "চা বাগান" }],
        distanceFromDhakaKm: 245,
        updatedAt: "2026-12-01",
        searchAliases: ["sylhet"],
      },
      places: makeValidFlagshipBundle().places,
      foods: [],
      products: [],
      routes: [makeValidRoute() as DistrictBundle["routes"][number]],
      stays: [],
    };

    const result = validatePublishableDistrict(
      incompleteFlagship,
      new Date("2026-12-24T00:00:00Z"),
    );
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(5);
  });

  it("rejects cross-district slug mismatch in validatePublishableDistrict", () => {
    const mismatched = makeValidFlagshipBundle({
      places: [
        {
          ...makeValidFlagshipBundle().places[0]!,
          districtSlug: "khulna",
        },
      ],
    });

    const result = validatePublishableDistrict(mismatched, new Date("2026-12-24T00:00:00Z"));
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes("khulna"))).toBe(true);
  });

  it("rejects promotions whose districtSlugs omit the bundle district slug", () => {
    const mismatchedPromo = makeValidFlagshipBundle({
      promotions: [
        {
          id: "promo-wrong-district",
          partnerId: "partner-coxs-resort",
          placement: "stay-slot",
          districtSlugs: ["coxs-bazar"],
          startsAt: "2026-12-01",
          endsAt: "2026-12-31",
          targetUrl: "https://example.com/offer",
          disclosureLabel: { en: "Sponsored", bn: "প্রচারিত" },
          active: true,
        },
      ],
    });

    const result = validatePublishableDistrict(mismatchedPromo, new Date("2026-12-24T00:00:00Z"));
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((err) => err.includes("promo-wrong-district") && err.includes("sylhet")),
    ).toBe(true);
  });

  it("validates v2 directory schemas: RestaurantSchema, FareClasses, localTransportGuide, and dailyBudgetBdt", () => {
    const validRestaurant = {
      id: "rest-sylhet-panshi",
      districtSlug: "sylhet",
      name: { en: "Panshi Restaurant", bn: "পানসী রেস্টুরেন্ট" },
      type: "restaurant" as const,
      area: { en: "Zindabazar, Sylhet", bn: "জিন্দাবাজার, সিলেট" },
      address: { en: "Jallarpar Road, Zindabazar", bn: "জল্লারপাড় রোড, জিন্দাবাজার" },
      coordinates: { lat: 24.8949, lng: 91.8687 },
      signatureDishes: [
        { en: "Satkora Beef Bhuna", bn: "সাতকরা গরুর ভুনা" },
        { en: "Haor Fish & Bhorta Platter", bn: "হাওরের মাছ ও ভর্তা" },
      ],
      pricePerPersonBdt: { min: 220, max: 480 },
      openingHours: { en: "08:00–23:30 daily", bn: "প্রতিদিন সকাল ৮:০০–রাত ১১:৩০" },
      isSponsored: false,
      lastVerified: "2026-12-27",
      updatedAt: "2026-12-27",
      searchAliases: ["panshi", "zindabazar", "পানসী"],
    };

    expect(RestaurantSchema.parse(validRestaurant).id).toBe("rest-sylhet-panshi");
    expect(() =>
      RestaurantSchema.parse({
        ...validRestaurant,
        pricePerPersonBdt: { min: 500, max: 100 },
      }),
    ).toThrow();

    const fullV2Bundle = makeValidFlagshipBundle({
      district: {
        ...makeValidFlagshipBundle().district,
        upazilas: [{ en: "Sylhet Sadar", bn: "সিলেট সদর" }],
        localTransportGuide: {
          en: "CNG auto-rickshaws from Amberkhana to Ratargul cost BDT 350–500 one way.",
          bn: "আম্বরখানা থেকে রাতারগুল সিএনজিতে একমুখী ভাড়া ৩৫০–৫০০ টাকা।",
        },
        dailyBudgetBdt: {
          budget: { min: 1400, max: 2200 },
          mid: { min: 3200, max: 5500 },
          luxury: { min: 9000, max: 22000 },
        },
        emergencyContacts: {
          touristPolice: "+8801320160000",
          districtHospital: "+880821713667",
          fireService: "16163",
        },
        directoryTags: ["nature", "haor", "food", "craft"],
      },
      routes: [
        makeValidRoute({
          fareClasses: [
            {
              className: { en: "Shovon Chair", bn: "শোভন চেয়ার" },
              fareBdt: { min: 320, max: 375 },
            },
            {
              className: { en: "Snigdha (AC)", bn: "স্নিগ্ধা (এসি)" },
              fareBdt: { min: 610, max: 730 },
            },
          ],
          departureWindow: {
            en: "06:30, 11:15, 15:20, 21:50",
            bn: "সকাল ৬:৩০, ১১:১৫, বিকাল ৩:২০, রাত ৯:৫০",
          },
          localLastMile: {
            en: "Take shared CNG from Sylhet Railway Station to Bandarbazar (BDT 20–30).",
            bn: "সিলেট রেলস্টেশন থেকে বন্দরবাজার সিএনজি ভাড়া ২০–৩০ টাকা।",
          },
        }) as DistrictBundle["routes"][number],
      ],
      restaurants: [validRestaurant],
    });

    const parsed = parseDistrictBundle(fullV2Bundle);
    expect(parsed.restaurants).toHaveLength(1);
    expect(parsed.routes[0]?.fareClasses).toHaveLength(2);
    expect(validatePublishableDistrict(parsed, new Date("2026-12-27T00:00:00Z")).valid).toBe(true);

    const badRestaurantSlug = parseDistrictBundle({
      ...fullV2Bundle,
      restaurants: [{ ...validRestaurant, districtSlug: "dhaka" }],
    });
    expect(
      validatePublishableDistrict(badRestaurantSlug, new Date("2026-12-27T00:00:00Z")).valid,
    ).toBe(false);
  });
});
