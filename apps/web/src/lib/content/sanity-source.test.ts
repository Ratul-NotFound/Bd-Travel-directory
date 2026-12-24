import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalJsonContentSource, SanityContentSource, getContentSource } from "./index.js";

const SAMPLE_DISTRICT = {
  slug: "sylhet",
  name: { en: "Sylhet", bn: "সিলেট" },
  division: "sylhet",
  tier: "flagship",
  knownFor: [{ en: "Tea gardens", bn: "চা বাগান" }],
  distanceFromDhakaKm: 245,
  coordinates: { lat: 24.8949, lng: 91.8687 },
  updatedAt: "2026-12-01",
  searchAliases: ["silet", "সিলেট"],
};

const SAMPLE_PLACE = {
  slug: "ratargul-swamp-forest",
  districtSlug: "sylhet",
  name: { en: "Ratargul Swamp Forest", bn: "রাতারগুল জলাবন" },
  category: "nature",
  coordinates: { lat: 25.0044, lng: 91.9333 },
  story: {
    en: "Freshwater swamp forest in Gowainghat.",
    bn: "গোয়াইনঘাটের মিঠাপানির জলাবন।",
  },
  updatedAt: "2026-12-01",
  searchAliases: ["ratargul"],
};

const SAMPLE_FOOD = {
  slug: "satkora-beef",
  districtSlug: "sylhet",
  name: { en: "Satkora Beef", bn: "সাতকড়া গরুর মাংস" },
  description: {
    en: "Slow-cooked beef with aromatic citrus rind.",
    bn: "সুবাসিত সাতকড়া দিয়ে রান্না করা গরুর মাংস।",
  },
  priceRangeBdt: { min: 250, max: 500 },
  media: {
    url: "/images/placeholder/sylhet-food.svg",
    alt: { en: "Satkora dish", bn: "সাতকড়া পদ" },
    credit: "64 Places",
    license: "own",
  },
  updatedAt: "2026-12-01",
  searchAliases: ["satkora"],
};

const SAMPLE_PRODUCT = {
  slug: "sylhet-orthodox-tea",
  districtSlug: "sylhet",
  name: { en: "Sylhet Orthodox Tea", bn: "সিলেট অর্থোডক্স চা" },
  giCertified: false,
  craftStory: {
    en: "Whole-leaf tea processed from valley estates.",
    bn: "উপত্যকার বাগান থেকে প্রক্রিয়াজাত পূর্ণপাতার চা।",
  },
  whereToBuy: { en: "Zindabazar tea shops", bn: "জিন্দাবাজারের চায়ের দোকান" },
  priceRangeBdt: { min: 300, max: 900 },
  media: {
    url: "/images/placeholder/sylhet-product.svg",
    alt: { en: "Loose leaf tea", bn: "চা পাতা" },
    credit: "64 Places",
    license: "own",
  },
  updatedAt: "2026-12-01",
  searchAliases: ["tea"],
};

const ORIGINAL_PROJECT_ID = process.env.SANITY_PROJECT_ID;
const ORIGINAL_DATASET = process.env.SANITY_DATASET;

afterEach(() => {
  vi.restoreAllMocks();
  if (ORIGINAL_PROJECT_ID === undefined) {
    delete process.env.SANITY_PROJECT_ID;
  } else {
    process.env.SANITY_PROJECT_ID = ORIGINAL_PROJECT_ID;
  }
  if (ORIGINAL_DATASET === undefined) {
    delete process.env.SANITY_DATASET;
  } else {
    process.env.SANITY_DATASET = ORIGINAL_DATASET;
  }
});

describe("SanityContentSource", () => {
  it("lists districts with GROQ query parameters and validates through DistrictSchema", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      );
      expect(url.hostname).toBe("abc123.apicdn.sanity.io");
      expect(url.pathname).toContain("/data/query/production");
      expect(url.searchParams.get("$division")).toBe(JSON.stringify("sylhet"));
      expect(url.searchParams.get("$tier")).toBe(JSON.stringify("flagship"));

      return new Response(
        JSON.stringify({
          result: [
            {
              _id: "district-sylhet",
              _type: "district",
              ...SAMPLE_DISTRICT,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const source = new SanityContentSource({
      projectId: "abc123",
      dataset: "production",
      fetchImpl: fetchMock,
    });

    const districts = await source.listDistricts({ division: "sylhet", tier: "flagship" });
    expect(districts).toHaveLength(1);
    expect(districts[0]?.slug).toBe("sylhet");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps GROQ district bundle through DistrictBundleSchema and returns null when missing", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            result: {
              district: { _id: "district-sylhet", _type: "district", ...SAMPLE_DISTRICT },
              places: [{ _id: "p1", ...SAMPLE_PLACE }],
              foods: [{ _id: "f1", ...SAMPLE_FOOD }],
              products: [{ _id: "pr1", ...SAMPLE_PRODUCT }],
              routes: [],
              stays: [],
              traditions: null,
              stories: null,
              heritages: null,
              itineraries: null,
              events: null,
              promotions: null,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const source = new SanityContentSource({
      projectId: "abc123",
      dataset: "production",
      token: "read-token",
      fetchImpl: fetchMock,
    });

    const bundle = await source.getDistrictBundle("sylhet");
    expect(bundle).not.toBeNull();
    expect(bundle?.district.slug).toBe("sylhet");
    expect(bundle?.places).toHaveLength(1);
    expect(bundle?.foods).toHaveLength(1);
    expect(bundle?.products).toHaveLength(1);
    expect(bundle?.traditions).toBeUndefined();

    const firstCallInit = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(firstCallInit?.headers);
    expect(headers.get("Authorization")).toBe("Bearer read-token");

    const missing = await source.getDistrictBundle("atlantis");
    expect(missing).toBeNull();
  });

  it("lists places, foods, and products and throws on non-OK HTTP responses", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: [SAMPLE_PLACE] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: [SAMPLE_FOOD] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: [SAMPLE_PRODUCT] }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));

    const source = new SanityContentSource({
      projectId: "abc123",
      dataset: "production",
      fetchImpl: fetchMock,
    });

    expect((await source.listAllPlaces())[0]?.slug).toBe("ratargul-swamp-forest");
    expect((await source.listAllFoods())[0]?.slug).toBe("satkora-beef");
    expect((await source.listAllProducts())[0]?.slug).toBe("sylhet-orthodox-tea");
    await expect(source.listDistricts()).rejects.toThrow(/401/);
  });

  it("getContentSource selects SanityContentSource only when both SANITY_PROJECT_ID and SANITY_DATASET are set", () => {
    delete process.env.SANITY_PROJECT_ID;
    delete process.env.SANITY_DATASET;
    expect(getContentSource()).toBeInstanceOf(LocalJsonContentSource);

    process.env.SANITY_PROJECT_ID = "abc123";
    delete process.env.SANITY_DATASET;
    expect(getContentSource()).toBeInstanceOf(LocalJsonContentSource);

    process.env.SANITY_DATASET = "production";
    expect(getContentSource()).toBeInstanceOf(SanityContentSource);
  });
});
