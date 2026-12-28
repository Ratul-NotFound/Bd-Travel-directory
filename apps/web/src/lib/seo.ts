import type { SupportedLocale } from "@64places/config";
import type { DistrictBundle, Division, LocalizedText } from "@64places/schema";
import { pickText } from "./i18n.js";
import { PLACE_CATEGORY_LABELS } from "./labels.js";

const DIVISION_NAMES: Record<Division, LocalizedText> = {
  dhaka: { en: "Dhaka", bn: "ঢাকা" },
  chattogram: { en: "Chattogram", bn: "চট্টগ্রাম" },
  rajshahi: { en: "Rajshahi", bn: "রাজশাহী" },
  khulna: { en: "Khulna", bn: "খুলনা" },
  barishal: { en: "Barishal", bn: "বরিশাল" },
  sylhet: { en: "Sylhet", bn: "সিলেট" },
  rangpur: { en: "Rangpur", bn: "রংপুর" },
  mymensingh: { en: "Mymensingh", bn: "ময়মনসিংহ" },
};

export interface GeoCoordinatesJsonLd {
  "@type": "GeoCoordinates";
  latitude: number;
  longitude: number;
}

export interface TouristAttractionJsonLd {
  "@type": "TouristAttraction";
  name: string;
  url: string;
  description: string;
  geo: GeoCoordinatesJsonLd;
  touristType?: string;
}

export interface TouristDestinationJsonLd {
  "@type": "TouristDestination";
  "@id": string;
  name: string;
  description: string;
  url: string;
  inLanguage: SupportedLocale;
  touristType: string[];
  containedInPlace: {
    "@type": "AdministrativeArea";
    name: string;
  };
  geo?: GeoCoordinatesJsonLd;
  image?: string;
  includesAttraction?: TouristAttractionJsonLd[];
}

export interface BreadcrumbListItemJsonLd {
  "@type": "ListItem";
  position: number;
  name: string;
  item: string;
}

export interface BreadcrumbListJsonLd {
  "@type": "BreadcrumbList";
  "@id": string;
  itemListElement: BreadcrumbListItemJsonLd[];
}

export interface DistrictJsonLdGraph {
  "@context": "https://schema.org";
  "@graph": [TouristDestinationJsonLd, BreadcrumbListJsonLd];
}

const DEFAULT_ORIGIN = "https://cholobangla.com";

function resolveOrigin(canonicalUrl: string): string {
  try {
    return new URL(canonicalUrl).origin;
  } catch {
    return DEFAULT_ORIGIN;
  }
}

/**
 * Builds valid Schema.org `TouristDestination` + `BreadcrumbList` JSON-LD for a district page.
 */
export function buildDistrictJsonLd(
  bundle: DistrictBundle,
  lang: SupportedLocale,
  canonicalUrl: string,
): DistrictJsonLdGraph {
  const { district, places } = bundle;
  const origin = resolveOrigin(canonicalUrl);
  const districtName = pickText(district.name, lang);
  const divisionName = pickText(DIVISION_NAMES[district.division], lang);
  const isBangla = lang === "bn";

  const description = district.tagline
    ? pickText(district.tagline, lang)
    : district.introStory
      ? pickText(district.introStory, lang)
      : isBangla
        ? `${districtName} জেলার ভ্রমণ গাইড, দর্শনীয় স্থান, ঐতিহ্যবাহী খাবার ও যাতায়াত তথ্য।`
        : `Travel guide for ${districtName}, ${divisionName} Division, Bangladesh — highlights, food, and routes.`;

  const touristTypes = Array.from(
    new Set(places.map((place) => pickText(PLACE_CATEGORY_LABELS[place.category], lang))),
  );
  if (touristTypes.length === 0) {
    touristTypes.push(isBangla ? "ভ্রমণ" : "Sightseeing");
  }

  const destination: TouristDestinationJsonLd = {
    "@type": "TouristDestination",
    "@id": `${canonicalUrl}#destination`,
    name: districtName,
    description,
    url: canonicalUrl,
    inLanguage: lang,
    touristType: touristTypes,
    containedInPlace: {
      "@type": "AdministrativeArea",
      name: isBangla ? `${divisionName} বিভাগ, বাংলাদেশ` : `${divisionName} Division, Bangladesh`,
    },
  };

  if (district.coordinates) {
    destination.geo = {
      "@type": "GeoCoordinates",
      latitude: district.coordinates.lat,
      longitude: district.coordinates.lng,
    };
  }

  if (district.heroMedia?.url) {
    destination.image = new URL(district.heroMedia.url, origin).href;
  }

  if (places.length > 0) {
    destination.includesAttraction = places.map((place) => {
      const attraction: TouristAttractionJsonLd = {
        "@type": "TouristAttraction",
        name: pickText(place.name, lang),
        url: `${origin}/${lang}/places/${place.slug}`,
        description: pickText(place.story, lang),
        geo: {
          "@type": "GeoCoordinates",
          latitude: place.coordinates.lat,
          longitude: place.coordinates.lng,
        },
      };
      if (place.unescoFlag) {
        attraction.touristType = isBangla ? "ইউনেস্কো বিশ্ব ঐতিহ্য" : "UNESCO World Heritage";
      }
      return attraction;
    });
  }

  const breadcrumb: BreadcrumbListJsonLd = {
    "@type": "BreadcrumbList",
    "@id": `${canonicalUrl}#breadcrumb`,
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: isBangla ? "হোম" : "Home",
        item: `${origin}/${lang}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: isBangla ? "জেলাসমূহ" : "Districts",
        item: `${origin}/${lang}/districts`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: districtName,
        item: canonicalUrl,
      },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [destination, breadcrumb],
  };
}

/**
 * Safely serializes JSON-LD so embedded content can never break out of a `<script>` tag.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
