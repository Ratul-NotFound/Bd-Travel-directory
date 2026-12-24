import type { DistrictBundle } from "@64places/schema";
import { describe, expect, it } from "vitest";
import { buildDistrictJsonLd, serializeJsonLd } from "./seo.js";

const sampleBundle: DistrictBundle = {
  district: {
    slug: "bagerhat",
    name: { en: "Bagerhat", bn: "বাগেরহাট" },
    division: "khulna",
    tier: "flagship",
    tagline: {
      en: "Historic mosque city and southern edge of the Sundarbans",
      bn: "ঐতিহাসিক মসজিদের শহর ও সুন্দরবনের দক্ষিণ প্রবেশদ্বার",
    },
    knownFor: [{ en: "Sixty Dome Mosque", bn: "ষাট গম্বুজ মসজিদ" }],
    distanceFromDhakaKm: 205,
    coordinates: { lat: 22.6558, lng: 89.7897 },
    heroMedia: {
      url: "/images/seed/bagerhat-hero.svg",
      alt: { en: "Sixty Dome Mosque", bn: "ষাট গম্বুজ মসজিদ" },
      credit: "64 Places Editorial Team",
      license: "own",
    },
    updatedAt: "2026-12-15",
    searchAliases: ["bagerhat", "বাগেরহাট", "shat gombuj"],
  },
  places: [
    {
      slug: "sixty-dome-mosque",
      districtSlug: "bagerhat",
      name: { en: "Sixty Dome Mosque", bn: "ষাট গম্বুজ মসজিদ" },
      category: "heritage",
      coordinates: { lat: 22.6746, lng: 89.742 },
      story: {
        en: "A 15th-century UNESCO World Heritage terracotta mosque.",
        bn: "পঞ্চদশ শতকের ইউনেস্কো বিশ্ব ঐতিহ্যবাহী পোড়ামাটির মসজিদ।",
      },
      bestMonths: [11, 12, 1, 2],
      unescoFlag: true,
      media: [],
      updatedAt: "2026-12-15",
      searchAliases: ["shat gombuj", "sixty dome"],
    },
  ],
  foods: [],
  products: [],
  routes: [],
  stays: [],
};

describe("buildDistrictJsonLd", () => {
  it("produces a valid Schema.org @graph with TouristDestination and BreadcrumbList for EN", () => {
    const canonicalUrl = "https://64places.bd/en/districts/bagerhat";
    const jsonLd = buildDistrictJsonLd(sampleBundle, "en", canonicalUrl);

    expect(jsonLd["@context"]).toBe("https://schema.org");
    expect(Array.isArray(jsonLd["@graph"])).toBe(true);
    expect(jsonLd["@graph"]).toHaveLength(2);

    const destination = jsonLd["@graph"][0];
    expect(destination).toMatchObject({
      "@type": "TouristDestination",
      name: "Bagerhat",
      description: "Historic mosque city and southern edge of the Sundarbans",
      url: canonicalUrl,
      inLanguage: "en",
      geo: {
        "@type": "GeoCoordinates",
        latitude: 22.6558,
        longitude: 89.7897,
      },
      image: "https://64places.bd/images/seed/bagerhat-hero.svg",
    });
    expect(destination.touristType).toContain("Heritage");
    expect(destination.includesAttraction).toEqual([
      expect.objectContaining({
        "@type": "TouristAttraction",
        name: "Sixty Dome Mosque",
        url: "https://64places.bd/en/places/sixty-dome-mosque",
        geo: {
          "@type": "GeoCoordinates",
          latitude: 22.6746,
          longitude: 89.742,
        },
      }),
    ]);

    const breadcrumb = jsonLd["@graph"][1];
    expect(breadcrumb).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://64places.bd/en/" },
        {
          "@type": "ListItem",
          position: 2,
          name: "Districts",
          item: "https://64places.bd/en/districts",
        },
        { "@type": "ListItem", position: 3, name: "Bagerhat", item: canonicalUrl },
      ],
    });
  });

  it("localizes names, descriptions, attractions, and breadcrumbs for BN", () => {
    const canonicalUrl = "https://64places.bd/bn/districts/bagerhat";
    const jsonLd = buildDistrictJsonLd(sampleBundle, "bn", canonicalUrl);

    const destination = jsonLd["@graph"][0];
    expect(destination.name).toBe("বাগেরহাট");
    expect(destination.description).toBe("ঐতিহাসিক মসজিদের শহর ও সুন্দরবনের দক্ষিণ প্রবেশদ্বার");
    expect(destination.inLanguage).toBe("bn");
    expect(destination.touristType).toContain("ঐতিহ্য");
    expect(destination.includesAttraction).toEqual([
      expect.objectContaining({
        "@type": "TouristAttraction",
        name: "ষাট গম্বুজ মসজিদ",
        url: "https://64places.bd/bn/places/sixty-dome-mosque",
      }),
    ]);

    const breadcrumb = jsonLd["@graph"][1];
    expect(breadcrumb.itemListElement[0]).toMatchObject({
      position: 1,
      name: "হোম",
      item: "https://64places.bd/bn/",
    });
    expect(breadcrumb.itemListElement[2]).toMatchObject({
      position: 3,
      name: "বাগেরহাট",
      item: canonicalUrl,
    });
  });

  it("omits geo and includesAttraction cleanly when absent on preview bundles", () => {
    const previewBundle: DistrictBundle = {
      ...sampleBundle,
      district: {
        ...sampleBundle.district,
        slug: "narail",
        tier: "preview",
        name: { en: "Narail", bn: "নড়াইল" },
        tagline: undefined,
        coordinates: undefined,
        heroMedia: undefined,
      },
      places: [],
    };

    const jsonLd = buildDistrictJsonLd(
      previewBundle,
      "en",
      "https://64places.bd/en/districts/narail",
    );
    const destination = jsonLd["@graph"][0];

    expect(destination.geo).toBeUndefined();
    expect(destination.image).toBeUndefined();
    expect(destination.includesAttraction).toBeUndefined();
    expect(destination.description).toContain("Narail");
    expect(destination.touristType).toEqual(["Sightseeing"]);
  });

  it("escapes script-breaking characters in serializeJsonLd", () => {
    const serialized = serializeJsonLd({ text: "</script><script>alert(1)&</script>" });
    expect(serialized).not.toContain("</script>");
    expect(serialized).not.toContain("<script>");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(serialized).toContain("\\u0026");
  });
});
