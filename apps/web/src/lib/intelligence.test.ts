import { describe, expect, it } from "vitest";
import {
  buildDirectoryIndexEntry,
  estimateTripBudget,
  normalizeBanglishQuery,
  recommendDistricts,
  type DirectoryIndexEntry,
} from "./intelligence.js";

function makeSampleEntries(): DirectoryIndexEntry[] {
  return [
    {
      slug: "sylhet",
      name: { en: "Sylhet", bn: "সিলেট" },
      tagline: { en: "Tea hills and swamp forests", bn: "চা বাগান ও জলাবন" },
      division: "sylhet",
      tier: "flagship",
      distanceKm: 245,
      bestMonths: [10, 11, 12, 1, 2, 3],
      tags: ["nature", "haor", "food", "craft"],
      permitRequired: false,
      dailyBudgetBdt: {
        budget: { min: 1500, max: 2400 },
        mid: { min: 3200, max: 5800 },
        luxury: { min: 8500, max: 18000 },
      },
      routes: [
        {
          mode: "train",
          easiest: true,
          durationMin: { min: 360, max: 420 },
          fareBdt: { min: 320, max: 1100 },
        },
        {
          mode: "air",
          easiest: false,
          durationMin: { min: 55, max: 60 },
          fareBdt: { min: 4500, max: 9000 },
        },
      ],
      counts: { places: 6, foods: 4, restaurants: 6, stays: 4 },
      heroUrl: "/images/photos/sylhet.webp",
      aliases: ["sylhet", "সিলেট", "ratargul", "jaflong"],
    },
    {
      slug: "bandarban",
      name: { en: "Bandarban", bn: "বান্দরবান" },
      tagline: { en: "Cloud ridges and indigenous valleys", bn: "মেঘের পাহাড় বান্দরবান" },
      division: "chattogram",
      tier: "flagship",
      distanceKm: 316,
      bestMonths: [11, 12, 1, 2],
      tags: ["hill", "nature"],
      permitRequired: true,
      dailyBudgetBdt: {
        budget: { min: 2200, max: 3200 },
        mid: { min: 4200, max: 7200 },
        luxury: { min: 10000, max: 24000 },
      },
      routes: [
        {
          mode: "bus",
          easiest: true,
          durationMin: { min: 480, max: 600 },
          fareBdt: { min: 900, max: 2000 },
        },
      ],
      counts: { places: 6, foods: 4, restaurants: 5, stays: 4 },
      heroUrl: "/images/photos/bandarban.webp",
      aliases: ["bandarban", "বান্দরবান", "nilgiri", "boga lake"],
    },
    {
      slug: "narayanganj",
      name: { en: "Narayanganj", bn: "নারায়ণগঞ্জ" },
      tagline: { en: "Panam Nagar & Jamdani weavers", bn: "পানাম নগর ও জামদানি" },
      division: "dhaka",
      tier: "preview",
      distanceKm: 22,
      bestMonths: [10, 11, 12, 1, 2, 3],
      tags: ["heritage", "craft", "day-trip"],
      permitRequired: false,
      dailyBudgetBdt: {
        budget: { min: 800, max: 1400 },
        mid: { min: 1800, max: 3200 },
        luxury: { min: 4500, max: 8500 },
      },
      routes: [
        {
          mode: "bus",
          easiest: true,
          durationMin: { min: 60, max: 95 },
          fareBdt: { min: 60, max: 120 },
        },
      ],
      counts: { places: 5, foods: 3, restaurants: 5, stays: 3 },
      heroUrl: "/images/photos/narayanganj-hero.webp",
      aliases: ["narayanganj", "sonargaon", "panam nagar", "jamdani"],
    },
  ];
}

describe("intelligence engine", () => {
  it("normalizes Banglish and colonial district spellings cleanly", () => {
    expect(normalizeBanglishQuery("Chittagong")).toContain("chattogram");
    expect(normalizeBanglishQuery("Comilla rasmalai")).toContain("cumilla");
    expect(normalizeBanglishQuery("Jessore flower")).toContain("jashore");
    expect(normalizeBanglishQuery("Bogra doi")).toContain("bogura");
    expect(normalizeBanglishQuery("Barisal launch")).toContain("barishal");
    expect(normalizeBanglishQuery("koks bazar")).toContain("coxs-bazar");
    expect(normalizeBanglishQuery("Padma ilish")).toContain("hilsa");
  });

  it("ranks and filters districts by season, max travel hours, budget, permit-free, and query", () => {
    const entries = makeSampleEntries();
    const dayTrips = recommendDistricts(entries, {
      month: 12,
      maxHours: 3,
      surfaceOnly: true,
      permitFreeOnly: true,
    });
    expect(dayTrips.map((r) => r.entry.slug)).toEqual(["narayanganj"]);

    const permitFreeNature = recommendDistricts(entries, {
      month: 12,
      tags: ["nature"],
      permitFreeOnly: true,
    });
    expect(permitFreeNature.map((r) => r.entry.slug)).toEqual(["sylhet"]);

    const searchByQuery = recommendDistricts(entries, { query: "Panam Nagar" });
    expect(searchByQuery[0]?.entry.slug).toBe("narayanganj");
    expect(typeof buildDirectoryIndexEntry).toBe("function");
  });

  it("estimates itemized BDT and converted FX trip budget accurately", () => {
    const sylhet = makeSampleEntries()[0]!;
    const cost = estimateTripBudget(sylhet, {
      days: 2,
      travelers: 2,
      stayTier: "mid",
      routeMode: "train",
      fxRates: { USD: 0.0083, EUR: 0.0078, GBP: 0.0066 },
    });

    expect(cost.transportBdt.min).toBeGreaterThan(0);
    expect(cost.stayBdt.min).toBeGreaterThan(0);
    expect(cost.totalBdt.min).toBeLessThanOrEqual(cost.totalBdt.max);
    expect(cost.converted?.USD.min).toBeCloseTo(cost.totalBdt.min * 0.0083, 1);
  });
});
