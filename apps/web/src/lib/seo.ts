import { BRAND_NAME, type SupportedLocale } from "@64places/config";
import type {
  District,
  DistrictBundle,
  Division,
  Food,
  LocalizedText,
  Place,
  Product,
  Route,
} from "@64places/schema";
import { formatBdt, pickText, toBanglaDigits } from "./i18n.js";
import { PLACE_CATEGORY_LABELS, TRANSPORT_MODE_LABELS } from "./labels.js";
import {
  formatDurationRange,
  formatFareRange,
  formatMonthsLabel,
  sortDistrictRoutes,
} from "./routes.js";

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
  "@id"?: string;
  name: string;
  url: string;
  description: string;
  geo: GeoCoordinatesJsonLd;
  touristType?: string;
  image?: string;
  isAccessibleForFree?: boolean;
  alternateName?: string[];
  containedInPlace?: {
    "@type": "AdministrativeArea";
    name: string;
  };
}

export interface TouristDestinationJsonLd {
  "@type": "TouristDestination";
  "@id": string;
  name: string;
  alternateName?: string[];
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
  speakable?: {
    "@type": "SpeakableSpecification";
    cssSelector: string[];
  };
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

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FaqPageJsonLd {
  "@type": "FAQPage";
  "@id": string;
  mainEntity: Array<{
    "@type": "Question";
    name: string;
    acceptedAnswer: {
      "@type": "Answer";
      text: string;
    };
  }>;
}

export interface DistrictJsonLdGraph {
  "@context": "https://schema.org";
  "@graph": Array<TouristDestinationJsonLd | BreadcrumbListJsonLd | FaqPageJsonLd>;
}

const DEFAULT_ORIGIN = "https://cholobangla.vercel.app";

function resolveOrigin(canonicalUrl: string): string {
  try {
    return new URL(canonicalUrl).origin;
  } catch {
    return DEFAULT_ORIGIN;
  }
}

function withTrailingSlashUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname !== "/" && !parsed.pathname.endsWith("/")) {
      parsed.pathname = `${parsed.pathname}/`;
    }
    return parsed.href;
  } catch {
    return rawUrl;
  }
}

function toIsoDuration(totalMinutes: number): string {
  const safeMin = Math.max(15, Math.round(totalMinutes));
  const hours = Math.floor(safeMin / 60);
  const mins = safeMin % 60;
  if (hours === 0) return `PT${mins}M`;
  if (mins === 0) return `PT${hours}H`;
  return `PT${hours}H${mins}M`;
}

function collectAlternateNames(
  name: LocalizedText,
  aliases: readonly string[] | undefined,
  lang: SupportedLocale,
): string[] | undefined {
  const primary = pickText(name, lang).trim();
  const candidates = Array.from(
    new Set([name.en, name.bn, ...(aliases ?? [])].map((v) => v.trim()).filter(Boolean)),
  ).filter((v) => v.toLowerCase() !== primary.toLowerCase());
  return candidates.length > 0 ? candidates.slice(0, 12) : undefined;
}

function minMaxRouteFare(routes: readonly Route[]): { min: number; max: number } | undefined {
  if (routes.length === 0) return undefined;
  const min = Math.min(...routes.map((r) => r.totalFareBdt.min));
  const max = Math.max(...routes.map((r) => r.totalFareBdt.max));
  return { min, max };
}

export function buildBreadcrumbJsonLd(
  canonicalUrl: string,
  items: ReadonlyArray<{ name: string; url: string }>,
): BreadcrumbListJsonLd {
  const normalizedCanonical = withTrailingSlashUrl(canonicalUrl);
  return {
    "@type": "BreadcrumbList",
    "@id": `${normalizedCanonical}#breadcrumb`,
    itemListElement: items.map((entry, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: entry.name,
      item: withTrailingSlashUrl(entry.url),
    })),
  };
}

export function buildFaqPageJsonLd(canonicalUrl: string, faqs: readonly FaqItem[]): FaqPageJsonLd {
  return {
    "@type": "FAQPage",
    "@id": `${canonicalUrl}#faq`,
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function clampSeoTitle(raw: string, maxLen = 60): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return (
    (lastSpace > Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced).trimEnd() + "…"
  );
}

export function clampSeoDescription(
  raw: string,
  padSuffix = "",
  maxLen = 155,
  minLen = 115,
): string {
  let clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length < minLen && padSuffix) {
    clean = `${clean.replace(/[.।!?]+$/, "")}. ${padSuffix}`.replace(/\s+/g, " ").trim();
  }
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  return (
    (lastSpace > Math.floor(maxLen * 0.65) ? sliced.slice(0, lastSpace) : sliced).trimEnd() + "…"
  );
}

export function buildHomeJsonLd(lang: SupportedLocale, origin = DEFAULT_ORIGIN) {
  const isBangla = lang === "bn";
  const resolvedOrigin = resolveOrigin(origin);
  const homeUrl = lang === "en" ? `${resolvedOrigin}/` : `${resolvedOrigin}/${lang}/`;
  const envSameAs =
    typeof import.meta !== "undefined" && import.meta.env?.PUBLIC_SOCIAL_SAME_AS
      ? String(import.meta.env.PUBLIC_SOCIAL_SAME_AS)
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.startsWith("https://"))
      : [];

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${resolvedOrigin}/#organization`,
        name: BRAND_NAME,
        alternateName: ["Cholo Bangla", "চলোবাংলা", "CholoBangla Bangladesh Travel"],
        url: resolvedOrigin,
        logo: {
          "@type": "ImageObject",
          url: `${resolvedOrigin}/icons/icon-192.png`,
          width: 192,
          height: 192,
        },
        ...(envSameAs.length > 0 ? { sameAs: envSameAs } : {}),
        description: isBangla
          ? "বাংলাদেশের ৬৪ জেলার ইতিহাস, দর্শনীয় স্থান, ঐতিহ্যবাহী খাবার, জিআই পণ্য ও ঢাকা থেকে যাওয়ার সহজ পথনির্দেশিকা।"
          : "Bilingual travel, heritage, food, and verified Dhaka transport guide covering all 64 districts of Bangladesh.",
      },
      {
        "@type": "WebSite",
        "@id": `${resolvedOrigin}/#website`,
        url: homeUrl,
        name: BRAND_NAME,
        alternateName: ["Cholo Bangla", "চলোবাংলা"],
        inLanguage: ["en", "bn"],
        publisher: { "@id": `${resolvedOrigin}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${resolvedOrigin}/${lang}/search/?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function buildWebPageJsonLd(options: {
  canonicalUrl: string;
  title: string;
  description: string;
  lang: SupportedLocale;
  type?: "WebPage" | "AboutPage" | "ContactPage";
  breadcrumbs: ReadonlyArray<{ name: string; url: string }>;
}) {
  const origin = resolveOrigin(options.canonicalUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": options.type ?? "WebPage",
        "@id": `${options.canonicalUrl}#webpage`,
        url: options.canonicalUrl,
        name: options.title,
        description: options.description,
        inLanguage: options.lang,
        isPartOf: { "@id": `${origin}/#website` },
        about: { "@id": `${origin}/#organization` },
        speakable: {
          "@type": "SpeakableSpecification",
          cssSelector: ["h1", "[data-speakable-summary]"],
        },
      },
      buildBreadcrumbJsonLd(options.canonicalUrl, options.breadcrumbs),
    ],
  };
}

/**
 * Generates visible + Schema.org 1:1 matching FAQs for a district page.
 */
export function buildDistrictFaqItems(bundle: DistrictBundle, lang: SupportedLocale): FaqItem[] {
  const { district, places, foods, stays } = bundle;
  const routes = sortDistrictRoutes(bundle.routes);
  const isBangla = lang === "bn";
  const districtName = pickText(district.name, lang);
  const kmText = isBangla
    ? toBanglaDigits(district.distanceFromDhakaKm)
    : district.distanceFromDhakaKm.toLocaleString("en-US");
  const fareRange = minMaxRouteFare(routes);
  const fareText = fareRange ? formatFareRange(fareRange, lang) : "";
  const bestRoute = routes[0];
  const topPlaces = places.slice(0, 4).map((p) => pickText(p.name, lang));
  const topFoods = foods.slice(0, 3).map((f) => pickText(f.name, lang));
  const months = district.bestMonths ? formatMonthsLabel(district.bestMonths, lang) : "";

  if (isBangla) {
    return [
      {
        question: `ঢাকা থেকে ${districtName}-এর দূরত্ব কত এবং যেতে কত সময় ও ভাড়া লাগে?`,
        answer:
          district.distanceFromDhakaKm === 0
            ? `${districtName} বাংলাদেশের রাজধানী ও মূল যাত্রা কেন্দ্র। শহরের ভেতরে মেট্রোরেল, বাস ও সিএনজি সহজলভ্য।`
            : `ঢাকা থেকে ${districtName}-এর দূরত্ব প্রায় ${kmText} কিমি।${
                bestRoute
                  ? ` সবচেয়ে সহজ মাধ্যম (${pickText(TRANSPORT_MODE_LABELS[bestRoute.summaryMode], "bn")}) দিয়ে সময় লাগে ${formatDurationRange(bestRoute.totalDurationMin, "bn")}`
                  : ""
              }${fareText ? ` এবং রুটভেদে ভাড়া ${fareText}।` : "।"}`,
      },
      {
        question: `${districtName}-এ দর্শনীয় স্থান কী কী?`,
        answer:
          topPlaces.length > 0
            ? `${districtName}-এর অন্যতম সেরা দর্শনীয় স্থানগুলোর মধ্যে রয়েছে ${topPlaces.join(", ")}।`
            : `${districtName} তার প্রাকৃতিক সৌন্দর্য ও আঞ্চলিক ঐতিহ্যের জন্য পরিচিত।`,
      },
      {
        question: `${districtName}-এর বিখ্যাত খাবার কী এবং কোথায় থাকবেন?`,
        answer: `${
          topFoods.length > 0
            ? `${districtName}-এর জনপ্রিয় খাবারের মধ্যে রয়েছে ${topFoods.join(", ")}। `
            : ""
        }${
          stays.length > 0
            ? `এখানে বাজেট থেকে মাঝারি ও রিসোর্ট মানের ${toBanglaDigits(stays.length)}+টি আবাসনের ব্যবস্থা রয়েছে।`
            : `জেলা শহরে মানসম্মত হোটেল ও গেস্টহাউস রয়েছে।`
        }`,
      },
      {
        question: `${districtName} ভ্রমণের সেরা সময় কখন?`,
        answer: months
          ? `${districtName} ভ্রমণের সবচেয়ে উপযুক্ত সময় হলো ${months}।`
          : `${districtName} সারা বছরই ভ্রমণ করা যায়, তবে শীত ও শুষ্ক মৌসুম সবচেয়ে আরামদায়ক।`,
      },
    ];
  }

  return [
    {
      question: `What is the distance from Dhaka to ${districtName}, and how much is the fare?`,
      answer:
        district.distanceFromDhakaKm === 0
          ? `${districtName} is Bangladesh's capital and primary departure hub, served by Metro Rail, city buses, and ride-hailing.`
          : `${districtName} is approximately ${kmText} km from Dhaka.${
              bestRoute
                ? ` The easiest route (${pickText(TRANSPORT_MODE_LABELS[bestRoute.summaryMode], "en")}) takes ${formatDurationRange(bestRoute.totalDurationMin, "en")}`
                : ""
            }${fareText ? ` with fares across options ranging ${fareText}.` : "."}`,
    },
    {
      question: `What are the best places to visit in ${districtName}?`,
      answer:
        topPlaces.length > 0
          ? `Top attractions in ${districtName} include ${topPlaces.join(", ")}.`
          : `${districtName} offers distinctive local heritage, riverscapes, and cultural landmarks.`,
    },
    {
      question: `What food is ${districtName} famous for, and where can travelers stay?`,
      answer: `${
        topFoods.length > 0
          ? `Must-try dishes in ${districtName} include ${topFoods.join(", ")}. `
          : ""
      }${
        stays.length > 0
          ? `Travelers can choose from ${stays.length}+ curated budget, mid-range, and resort stays.`
          : `Standard hotels and local guesthouses are available near the town center.`
      }`,
    },
    {
      question: `When is the best time to visit ${districtName}?`,
      answer: months
        ? `The best months to visit ${districtName} are ${months}.`
        : `${districtName} can be visited year-round, with cooler dry months offering the clearest travel conditions.`,
    },
  ];
}

/**
 * Builds valid Schema.org `TouristDestination` + `FAQPage` + `BreadcrumbList` JSON-LD for a district page.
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
    alternateName: collectAlternateNames(district.name, district.searchAliases, lang),
    description,
    url: canonicalUrl,
    inLanguage: lang,
    touristType: touristTypes,
    containedInPlace: {
      "@type": "AdministrativeArea",
      name: isBangla ? `${divisionName} বিভাগ, বাংলাদেশ` : `${divisionName} Division, Bangladesh`,
    },
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "[data-speakable-summary]"],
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
        url: `${origin}/${lang}/places/${place.slug}/`,
        description: pickText(place.story, lang),
        geo: {
          "@type": "GeoCoordinates",
          latitude: place.coordinates.lat,
          longitude: place.coordinates.lng,
        },
      };
      if (place.media[0]?.url) {
        attraction.image = new URL(place.media[0].url, origin).href;
      }
      if (place.unescoFlag) {
        attraction.touristType = isBangla ? "ইউনেস্কো বিশ্ব ঐতিহ্য" : "UNESCO World Heritage";
      }
      return attraction;
    });
  }

  const breadcrumb = buildBreadcrumbJsonLd(canonicalUrl, [
    { name: isBangla ? "হোম" : "Home", url: `${origin}/${lang}/` },
    { name: isBangla ? "জেলাসমূহ" : "Districts", url: `${origin}/${lang}/districts` },
    { name: districtName, url: canonicalUrl },
  ]);

  const faqPage = buildFaqPageJsonLd(canonicalUrl, buildDistrictFaqItems(bundle, lang));

  return {
    "@context": "https://schema.org",
    "@graph": [destination, breadcrumb, faqPage],
  };
}

/**
 * Generates FAQs + `HowTo` + `BreadcrumbList` JSON-LD for `/[lang]/routes/dhaka-to-[slug]`.
 */
export function buildRouteFaqItems(bundle: DistrictBundle, lang: SupportedLocale): FaqItem[] {
  const { district } = bundle;
  const routes = sortDistrictRoutes(bundle.routes);
  const isBangla = lang === "bn";
  const districtName = pickText(district.name, lang);
  const kmText = isBangla
    ? toBanglaDigits(district.distanceFromDhakaKm)
    : district.distanceFromDhakaKm.toLocaleString("en-US");
  const fareRange = minMaxRouteFare(routes);
  const bestRoute = routes[0];
  const modesList = Array.from(
    new Set(routes.map((r) => pickText(TRANSPORT_MODE_LABELS[r.summaryMode], lang))),
  );
  const hubs = Array.from(
    new Set(routes.flatMap((r) => r.legs.map((l) => pickText(l.fromHub, lang)))),
  ).slice(0, 4);

  if (isBangla) {
    return [
      {
        question: `ঢাকা থেকে ${districtName}-এর দূরত্ব কত কিলোমিটার?`,
        answer: `ঢাকা থেকে ${districtName}-এর সড়ক/ভ্রমণ দূরত্ব প্রায় ${kmText} কিলোমিটার।`,
      },
      {
        question: `ঢাকা থেকে ${districtName} কীভাবে যাবেন?`,
        answer: `${districtName} যাওয়ার প্রধান মাধ্যম হলো ${modesList.join(", ") || "বাস ও স্থানীয় পরিবহন"}।${
          hubs.length > 0 ? ` ঢাকায় সাধারণত ${hubs.join(", ")} থেকে যাত্রা শুরু হয়।` : ""
        }`,
      },
      {
        question: `ঢাকা থেকে ${districtName} যেতে ভাড়া কত লাগে?`,
        answer: fareRange
          ? `মাথাপিছু সম্ভাব্য ভাড়া ${formatFareRange(fareRange, "bn")} (আসন শ্রেণি ও মাধ্যমভেদে পরিবর্তনশীল)।`
          : `ভ্রমণ শ্রেণি ও মৌসুমভেদে ভাড়া নির্ধারিত হয়।`,
      },
      {
        question: `ঢাকা থেকে ${districtName} যেতে কত সময় লাগে?`,
        answer: bestRoute
          ? `দ্রুততম বা সহজতম রুটে (${pickText(TRANSPORT_MODE_LABELS[bestRoute.summaryMode], "bn")}) প্রায় ${formatDurationRange(bestRoute.totalDurationMin, "bn")} সময় লাগে।`
          : `যানজট ও মাধ্যমভেদে সময় কমবেশি হতে পারে।`,
      },
    ];
  }

  return [
    {
      question: `How far is ${districtName} from Dhaka?`,
      answer: `${districtName} is approximately ${kmText} km from Dhaka.`,
    },
    {
      question: `How can I travel from Dhaka to ${districtName}?`,
      answer: `Available modes from Dhaka to ${districtName} include ${
        modesList.join(", ") || "intercity bus and regional transit"
      }.${hubs.length > 0 ? ` Common departure hubs in Dhaka are ${hubs.join(", ")}.` : ""}`,
    },
    {
      question: `What is the bus, train, or flight fare from Dhaka to ${districtName}?`,
      answer: fareRange
        ? `Per-person fares range between ${formatFareRange(fareRange, "en")} depending on coach class and mode.`
        : `Fares vary by coach class, season, and transport operator.`,
    },
    {
      question: `How long does it take to reach ${districtName} from Dhaka?`,
      answer: bestRoute
        ? `Via the easiest recommended option (${pickText(TRANSPORT_MODE_LABELS[bestRoute.summaryMode], "en")}), travel takes roughly ${formatDurationRange(bestRoute.totalDurationMin, "en")}.`
        : `Travel time varies based on highway traffic and chosen transport mode.`,
    },
  ];
}

export function buildRouteGuideJsonLd(
  bundle: DistrictBundle,
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const { district } = bundle;
  const routes = sortDistrictRoutes(bundle.routes);
  const origin = resolveOrigin(canonicalUrl);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";
  const bestRoute = routes[0];
  const fareRange = minMaxRouteFare(routes);

  const steps = bestRoute
    ? bestRoute.legs.map((leg, idx) => {
        const opText =
          leg.operators.length > 0
            ? leg.operators.slice(0, 3).join(", ")
            : leg.note
              ? pickText(leg.note, lang)
              : "";
        return {
          "@type": "HowToStep",
          position: idx + 1,
          name: `${pickText(leg.fromHub, lang)} → ${pickText(leg.toHub, lang)} (${pickText(TRANSPORT_MODE_LABELS[leg.mode], lang)})`,
          text: `${opText ? `${opText} · ` : ""}${formatDurationRange(leg.durationMin, lang)}, ${formatFareRange(leg.fareBdt, lang)}`,
        };
      })
    : [
        {
          "@type": "HowToStep",
          position: 1,
          name: isBangla ? `ঢাকা থেকে ${districtName} যাত্রা` : `Depart Dhaka for ${districtName}`,
          text: isBangla
            ? `ঢাকার প্রধান বাস টার্মিনাল বা রেল স্টেশন থেকে ${districtName}-এর উদ্দেশ্যে যাত্রা শুরু করুন।`
            : `Depart from a major Dhaka bus terminal or railway hub toward ${districtName}.`,
        },
      ];

  const howTo: Record<string, unknown> = {
    "@type": "HowTo",
    "@id": `${withTrailingSlashUrl(canonicalUrl)}#howto`,
    name: isBangla
      ? `ঢাকা থেকে ${districtName} যাওয়ার উপায়`
      : `How to Go from Dhaka to ${districtName}`,
    description: isBangla
      ? `ঢাকা থেকে ${districtName}-এর দূরত্ব, বাস/ট্রেন/বিমান/লঞ্চ ভাড়া ও সময়সূচি।`
      : `Complete Dhaka to ${districtName} distance, verified bus, rail, flight, or launch fares and travel steps.`,
    ...(bestRoute ? { totalTime: toIsoDuration(bestRoute.totalDurationMin.max) } : {}),
    ...(district.heroMedia?.url ? { image: new URL(district.heroMedia.url, origin).href } : {}),
    step: steps,
  };

  if (fareRange) {
    howTo.estimatedCost = {
      "@type": "MonetaryAmount",
      currency: "BDT",
      minValue: fareRange.min,
      maxValue: fareRange.max,
    };
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      howTo,
      buildBreadcrumbJsonLd(canonicalUrl, [
        { name: isBangla ? "হোম" : "Home", url: `${origin}/${lang}/` },
        { name: isBangla ? "জেলাসমূহ" : "Districts", url: `${origin}/${lang}/districts` },
        { name: districtName, url: `${origin}/${lang}/districts/${district.slug}` },
        {
          name: isBangla ? `ঢাকা → ${districtName}` : `Dhaka to ${districtName}`,
          url: canonicalUrl,
        },
      ]),
      buildFaqPageJsonLd(canonicalUrl, buildRouteFaqItems(bundle, lang)),
    ],
  };
}

export function buildPlaceFaqItems(
  place: Place,
  district: District,
  routes: readonly Route[],
  lang: SupportedLocale,
): FaqItem[] {
  const isBangla = lang === "bn";
  const placeName = pickText(place.name, lang);
  const districtName = pickText(district.name, lang);
  const isFree = place.entryFeeBdt && place.entryFeeBdt.min === 0 && place.entryFeeBdt.max === 0;
  const bestMonths = formatMonthsLabel(place.bestMonths, lang);
  const sorted = sortDistrictRoutes(routes);
  const firstRoute = sorted[0];

  const reachNote = place.howToReachFromSadar
    ? ` ${pickText(place.howToReachFromSadar, lang)}`
    : "";

  if (isBangla) {
    return [
      {
        question: `${placeName} কোথায় অবস্থিত এবং কীভাবে যাবেন?`,
        answer: `${placeName} ${districtName} জেলায় অবস্থিত।${reachNote}${
          firstRoute
            ? ` ঢাকা থেকে ${districtName} যেতে সাধারণত ${formatFareRange(firstRoute.totalFareBdt, "bn")} ভাড়া লাগে।`
            : ""
        }`,
      },
      {
        question: `${placeName}-এ প্রবেশ ফি ও খোলার সময় কী?`,
        answer: `${
          isFree
            ? "এখানে প্রবেশ বিনামূল্যে।"
            : place.entryFeeBdt
              ? `প্রবেশ ফি ${formatFareRange(place.entryFeeBdt, "bn")}।`
              : "প্রবেশ ফি সাধারণত প্রযোজ্য নয় বা স্থানীয়ভাবে নির্ধারিত।"
        }${place.openingHours ? ` সময়সূচি: ${pickText(place.openingHours, "bn")}।` : ""}`,
      },
      {
        question: `${placeName} ভ্রমণের সেরা সময় কখন?`,
        answer: `${placeName} ভ্রমণের সেরা মাস হলো ${bestMonths}।`,
      },
    ];
  }

  return [
    {
      question: `Where is ${placeName} located and how do I reach it?`,
      answer: `${placeName} is located in ${districtName} District.${reachNote}${
        firstRoute
          ? ` Travel from Dhaka to ${districtName} typically costs ${formatFareRange(firstRoute.totalFareBdt, "en")}.`
          : ""
      }`,
    },
    {
      question: `What are the entry fee and opening hours for ${placeName}?`,
      answer: `${
        isFree
          ? "Entry is free."
          : place.entryFeeBdt
            ? `Entry fee is ${formatFareRange(place.entryFeeBdt, "en")}.`
            : "Check locally at the gate for current access terms."
      }${place.openingHours ? ` Hours: ${pickText(place.openingHours, "en")}.` : ""}`,
    },
    {
      question: `When is the best time to visit ${placeName}?`,
      answer: `The recommended months to visit ${placeName} are ${bestMonths}.`,
    },
  ];
}

export function buildPlaceJsonLd(
  place: Place,
  district: District,
  routes: readonly Route[],
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const origin = resolveOrigin(canonicalUrl);
  const placeName = pickText(place.name, lang);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";
  const isFree = Boolean(
    place.entryFeeBdt && place.entryFeeBdt.min === 0 && place.entryFeeBdt.max === 0,
  );

  const attraction: TouristAttractionJsonLd = {
    "@type": "TouristAttraction",
    "@id": `${canonicalUrl}#attraction`,
    name: placeName,
    alternateName: collectAlternateNames(place.name, place.searchAliases, lang),
    url: canonicalUrl,
    description: pickText(place.story, lang),
    touristType: place.unescoFlag
      ? isBangla
        ? "ইউনেস্কো বিশ্ব ঐতিহ্য"
        : "UNESCO World Heritage"
      : pickText(PLACE_CATEGORY_LABELS[place.category], lang),
    isAccessibleForFree: isFree,
    geo: {
      "@type": "GeoCoordinates",
      latitude: place.coordinates.lat,
      longitude: place.coordinates.lng,
    },
    containedInPlace: {
      "@type": "AdministrativeArea",
      name: `${districtName}, Bangladesh`,
    },
  };
  if (place.media[0]?.url) {
    attraction.image = new URL(place.media[0].url, origin).href;
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      attraction,
      buildBreadcrumbJsonLd(canonicalUrl, [
        { name: isBangla ? "হোম" : "Home", url: `${origin}/${lang}/` },
        { name: districtName, url: `${origin}/${lang}/districts/${district.slug}` },
        { name: placeName, url: canonicalUrl },
      ]),
      buildFaqPageJsonLd(canonicalUrl, buildPlaceFaqItems(place, district, routes, lang)),
    ],
  };
}

export function buildFoodJsonLd(
  food: Food,
  district: District,
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const origin = resolveOrigin(canonicalUrl);
  const foodName = pickText(food.name, lang);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";

  const normCanonical = withTrailingSlashUrl(canonicalUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${normCanonical}#article`,
        mainEntityOfPage: { "@type": "WebPage", "@id": normCanonical },
        headline: isBangla
          ? `${foodName} (${districtName}) — আঞ্চলিক খাবার গাইড`
          : `${foodName} (${districtName}) — Regional Food Guide`,
        description: pickText(food.description, lang),
        inLanguage: lang,
        image: new URL(food.media.url, origin).href,
        author: { "@id": `${origin}/#organization` },
        publisher: { "@id": `${origin}/#organization` },
        about: {
          "@type": "Thing",
          name: foodName,
          alternateName: collectAlternateNames(food.name, food.searchAliases, lang),
        },
        contentLocation: {
          "@type": "Place",
          name: `${districtName}, Bangladesh`,
        },
        datePublished: food.updatedAt,
        dateModified: food.updatedAt,
      },
      buildBreadcrumbJsonLd(normCanonical, [
        {
          name: isBangla ? "হোম" : "Home",
          url: lang === "en" ? `${origin}/` : `${origin}/${lang}/`,
        },
        { name: isBangla ? "খাবার" : "Food", url: `${origin}/${lang}/food/` },
        { name: districtName, url: `${origin}/${lang}/food/in-${district.slug}/` },
        { name: foodName, url: normCanonical },
      ]),
    ],
  };
}

export function buildStayDirectoryFaqItems(
  bundle: DistrictBundle,
  lang: SupportedLocale,
): FaqItem[] {
  const { district, stays } = bundle;
  const isBangla = lang === "bn";
  const districtName = pickText(district.name, lang);
  const minPrice = Math.min(...stays.map((s) => s.priceBandBdt.min));
  const maxPrice = Math.max(...stays.map((s) => s.priceBandBdt.max));
  const areas = Array.from(new Set(stays.map((s) => pickText(s.area, lang)))).slice(0, 4);

  if (isBangla) {
    return [
      {
        question: `${districtName}-এ থাকার জন্য কোন এলাকা সবচেয়ে ভালো?`,
        answer: `${districtName}-এ ভ্রমণকারীদের জন্য জনপ্রিয় আবাসন এলাকাগুলোর মধ্যে রয়েছে ${areas.join(", ")}।`,
      },
      {
        question: `${districtName}-এ হোটেল ও রিসোর্টের ভাড়া কত?`,
        answer: `${districtName}-এ বাজেট গেস্টহাউস থেকে শুরু করে মাঝারি হোটেল ও ইকো-রিসোর্টের প্রতি রাতের ভাড়া সাধারণত ${formatBdt(minPrice, "bn")} থেকে ${formatBdt(maxPrice, "bn")} পর্যন্ত হয়।`,
      },
    ];
  }

  return [
    {
      question: `Which areas are best to stay in ${districtName}?`,
      answer: `Popular neighborhoods and stay zones in ${districtName} include ${areas.join(", ")}.`,
    },
    {
      question: `How much do hotels and resorts cost per night in ${districtName}?`,
      answer: `Across curated budget, mid-range, and resort properties in ${districtName}, nightly rates typically range from ${formatBdt(minPrice, "en")} to ${formatBdt(maxPrice, "en")}.`,
    },
  ];
}

export function buildStayDirectoryJsonLd(
  bundle: DistrictBundle,
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const { district, stays } = bundle;
  const origin = resolveOrigin(canonicalUrl);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#collection`,
        name: isBangla
          ? `${districtName}-এ থাকার জায়গা ও হোটেল`
          : `Best Places to Stay in ${districtName}`,
        inLanguage: lang,
        mainEntity: {
          "@type": "ItemList",
          itemListElement: stays.map((stay, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            item: {
              "@type": "LodgingBusiness",
              name: pickText(stay.name, lang),
              url: stay.bookingUrl ?? withTrailingSlashUrl(canonicalUrl),
              ...(district.heroMedia?.url
                ? { image: new URL(district.heroMedia.url, origin).href }
                : {}),
              priceRange: formatFareRange(stay.priceBandBdt, lang),
              address: {
                "@type": "PostalAddress",
                addressLocality: pickText(stay.area, lang),
                addressRegion: districtName,
                addressCountry: "BD",
              },
            },
          })),
        },
      },
      buildBreadcrumbJsonLd(canonicalUrl, [
        { name: isBangla ? "হোম" : "Home", url: `${origin}/${lang}/` },
        { name: districtName, url: `${origin}/${lang}/districts/${district.slug}` },
        { name: isBangla ? "থাকার জায়গা" : "Where to Stay", url: canonicalUrl },
      ]),
      buildFaqPageJsonLd(canonicalUrl, buildStayDirectoryFaqItems(bundle, lang)),
    ],
  };
}

export function buildFoodDirectoryFaqItems(
  bundle: DistrictBundle,
  lang: SupportedLocale,
): FaqItem[] {
  const { district, foods, restaurants = [] } = bundle;
  const isBangla = lang === "bn";
  const districtName = pickText(district.name, lang);
  const dishNames = foods.map((f) => pickText(f.name, lang));
  const areaNames = Array.from(new Set(restaurants.map((r) => pickText(r.area, lang)))).slice(0, 4);

  if (isBangla) {
    return [
      {
        question: `${districtName}-এর সবচেয়ে বিখ্যাত খাবার কী কী?`,
        answer: `${districtName}-এ অবশ্যই চেখে দেখার মতো খাবারের মধ্যে রয়েছে ${dishNames.join(", ")}।`,
      },
      {
        question: `${districtName}-এ ভালো খাবারের রেস্তোরাঁ কোথায় পাওয়া যায়?`,
        answer:
          areaNames.length > 0
            ? `${districtName}-এর ${areaNames.join(", ")} এলাকায় জনপ্রিয় ঐতিহ্যবাহী ও স্থানীয় রেস্তোরাঁ পাওয়া যায়।`
            : `${districtName} শহরের মূল বাজার ও কেন্দ্রস্থলে নির্ভরযোগ্য স্থানীয় রেস্তোরাঁ রয়েছে।`,
      },
    ];
  }

  return [
    {
      question: `What are the most famous foods to try in ${districtName}?`,
      answer: `Signature local specialties in ${districtName} include ${dishNames.join(", ")}.`,
    },
    {
      question: `Where are the best places to eat in ${districtName}?`,
      answer:
        areaNames.length > 0
          ? `Well-known local dining areas in ${districtName} include ${areaNames.join(", ")}.`
          : `Local eateries and sweet shops near central ${districtName} serve regional specialties daily.`,
    },
  ];
}

export function buildFoodDirectoryJsonLd(
  bundle: DistrictBundle,
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const { district, foods } = bundle;
  const origin = resolveOrigin(canonicalUrl);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#collection`,
        name: isBangla
          ? `${districtName}-এর বিখ্যাত খাবার ও রেস্তোরাঁ`
          : `Famous Foods & Restaurants in ${districtName}`,
        inLanguage: lang,
        mainEntity: {
          "@type": "ItemList",
          itemListElement: foods.map((food, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: pickText(food.name, lang),
            url: `${origin}/${lang}/food/${food.slug}/`,
          })),
        },
      },
      buildBreadcrumbJsonLd(canonicalUrl, [
        { name: isBangla ? "হোম" : "Home", url: `${origin}/${lang}/` },
        { name: isBangla ? "খাবার" : "Food", url: `${origin}/${lang}/food` },
        { name: districtName, url: canonicalUrl },
      ]),
      buildFaqPageJsonLd(canonicalUrl, buildFoodDirectoryFaqItems(bundle, lang)),
    ],
  };
}

export function buildProductJsonLd(
  product: Product,
  district: District,
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const origin = resolveOrigin(canonicalUrl);
  const productName = pickText(product.name, lang);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";

  const normCanonical = withTrailingSlashUrl(canonicalUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${normCanonical}#product`,
        name: productName,
        alternateName: collectAlternateNames(product.name, product.searchAliases, lang),
        description: pickText(product.craftStory, lang),
        image: new URL(product.media.url, origin).href,
        category: product.giCertified
          ? isBangla
            ? "ডিপিডিটি জিআই স্বীকৃত পণ্য"
            : "DPDT GI Certified Product"
          : isBangla
            ? "আঞ্চলিক কারুশিল্প"
            : "Regional Craft",
        brand: {
          "@type": "Brand",
          name: `${districtName} Artisans`,
        },
        offers: {
          "@type": "AggregateOffer",
          priceCurrency: "BDT",
          lowPrice: product.priceRangeBdt.min,
          highPrice: product.priceRangeBdt.max,
          availability: "https://schema.org/InStock",
          url: normCanonical,
        },
      },
      buildBreadcrumbJsonLd(normCanonical, [
        {
          name: isBangla ? "হোম" : "Home",
          url: lang === "en" ? `${origin}/` : `${origin}/${lang}/`,
        },
        { name: isBangla ? "জিআই পণ্য" : "GI Products", url: `${origin}/${lang}/gi-products/` },
        { name: productName, url: normCanonical },
      ]),
    ],
  };
}

export function buildHubCollectionJsonLd(options: {
  canonicalUrl: string;
  name: string;
  description: string;
  lang: SupportedLocale;
  items: ReadonlyArray<{ name: string; url: string }>;
  breadcrumbs: ReadonlyArray<{ name: string; url: string }>;
  faqs?: readonly FaqItem[];
}) {
  const normCanonical = withTrailingSlashUrl(options.canonicalUrl);
  const collectionNode = {
    "@type": "CollectionPage",
    "@id": `${normCanonical}#collection`,
    name: options.name,
    description: options.description,
    inLanguage: options.lang,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: options.items.slice(0, 64).map((item, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: item.name,
        url: withTrailingSlashUrl(item.url),
      })),
    },
  };
  const graph: Array<{ "@type": string }> = [
    collectionNode,
    buildBreadcrumbJsonLd(normCanonical, options.breadcrumbs),
  ];

  if (options.faqs && options.faqs.length > 0) {
    graph.push(buildFaqPageJsonLd(normCanonical, options.faqs));
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export function buildWebApplicationJsonLd(options: {
  canonicalUrl: string;
  name: string;
  description: string;
  lang: SupportedLocale;
  breadcrumbs: ReadonlyArray<{ name: string; url: string }>;
}) {
  const origin = resolveOrigin(options.canonicalUrl);
  const normCanonical = withTrailingSlashUrl(options.canonicalUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": `${normCanonical}#app`,
        name: options.name,
        description: options.description,
        url: normCanonical,
        applicationCategory: "TravelApplication",
        operatingSystem: "Any",
        inLanguage: options.lang,
        publisher: { "@id": `${origin}/#organization` },
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "BDT",
        },
      },
      buildBreadcrumbJsonLd(normCanonical, options.breadcrumbs),
    ],
  };
}

export function estimateTourBudgetRange(
  bundle: DistrictBundle,
  days: number,
): { min: number; max: number } {
  const routes = sortDistrictRoutes(bundle.routes);
  const minRoundTrip =
    routes.length > 0 ? Math.min(...routes.map((r) => r.totalFareBdt.min)) * 2 : 0;
  const maxRoundTrip =
    routes.length > 0 ? Math.max(...routes.map((r) => r.totalFareBdt.max)) * 2 : 0;
  const budget = bundle.district.dailyBudgetBdt;
  const dailyMin = budget ? budget.budget.min : 1500;
  const dailyMax = budget ? budget.mid.max : 4500;
  return {
    min: Math.round(dailyMin * days + minRoundTrip),
    max: Math.round(dailyMax * days + maxRoundTrip),
  };
}

export function buildTourFaqItems(
  bundle: DistrictBundle,
  days: number,
  lang: SupportedLocale,
): FaqItem[] {
  const { district, places } = bundle;
  const isBangla = lang === "bn";
  const districtName = pickText(district.name, lang);
  const cost = estimateTourBudgetRange(bundle, days);
  const costText = formatFareRange(cost, lang);
  const daysText = isBangla ? toBanglaDigits(days) : String(days);
  const topPlaces = places.slice(0, 4).map((p) => pickText(p.name, lang));
  const months = district.bestMonths ? formatMonthsLabel(district.bestMonths, lang) : "";

  if (isBangla) {
    return [
      {
        question: `${districtName} ${daysText} দিনের ভ্রমণে মোট কত খরচ হয়?`,
        answer: `ঢাকা থেকে যাতায়াত, হোটেল ও খাবারসহ ${daysText} দিনের ভ্রমণে মাথাপিছু সম্ভাব্য বাজেট ${costText} (বাজেট থেকে মাঝারি মানভেদে পরিবর্তনশীল)।`,
      },
      {
        question: `${daysText} দিনের ${districtName} ট্যুর প্ল্যানে কী কী দেখবেন?`,
        answer: `প্রস্তাবিত ভ্রমণসূচিতে রয়েছে ${topPlaces.join(", ")}।`,
      },
      {
        question: `${districtName} ট্যুরের জন্য সেরা সময় কখন?`,
        answer: months
          ? `সবচেয়ে উপযুক্ত সময় হলো ${months}।`
          : `শীত ও শুষ্ক মৌসুম ভ্রমণের জন্য সবচেয়ে আরামদায়ক।`,
      },
    ];
  }

  return [
    {
      question: `How much does a ${days}-day ${districtName} tour cost from Dhaka?`,
      answer: `Including round-trip Dhaka transport, stays, and meals, a ${days}-day trip typically costs ${costText} per person across budget to mid-range tiers.`,
    },
    {
      question: `What places are covered in this ${days}-day ${districtName} itinerary?`,
      answer: `Key stops include ${topPlaces.join(", ")}.`,
    },
    {
      question: `When is the best season for this ${districtName} tour plan?`,
      answer: months
        ? `Recommended months are ${months}.`
        : `Cooler, dry months generally provide the smoothest highway and sightseeing conditions.`,
    },
  ];
}

export function buildTouristTripJsonLd(
  bundle: DistrictBundle,
  days: number,
  lang: SupportedLocale,
  canonicalUrl: string,
) {
  const { district, places } = bundle;
  const origin = resolveOrigin(canonicalUrl);
  const normCanonical = withTrailingSlashUrl(canonicalUrl);
  const districtName = pickText(district.name, lang);
  const isBangla = lang === "bn";
  const cost = estimateTourBudgetRange(bundle, days);
  const daysText = isBangla ? toBanglaDigits(days) : String(days);

  const trip = {
    "@type": "TouristTrip",
    "@id": `${normCanonical}#trip`,
    name: isBangla
      ? `${districtName} ${daysText} দিনের ভ্রমণ পরিকল্পনা`
      : `${days}-Day ${districtName} Tour Plan & Itinerary`,
    description: isBangla
      ? `ঢাকা থেকে যাতায়াত, দিনভিত্তিক ভ্রমণসূচি ও বাজেটসহ ${districtName}-এর ${daysText} দিনের ট্যুর গাইড।`
      : `Day-by-day ${days}-day ${districtName} travel itinerary with Dhaka transport fares, stays, and BDT cost breakdown.`,
    url: normCanonical,
    inLanguage: lang,
    ...(district.heroMedia?.url ? { image: new URL(district.heroMedia.url, origin).href } : {}),
    touristType: isBangla ? "অবকাশ ও ঐতিহ্য ভ্রমণ" : "Sightseeing & Cultural Travel",
    itinerary: {
      "@type": "ItemList",
      numberOfItems: places.length,
      itemListElement: places.map((place, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: pickText(place.name, lang),
        url: `${origin}/${lang}/places/${place.slug}/`,
      })),
    },
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "BDT",
      lowPrice: cost.min,
      highPrice: cost.max,
      availability: "https://schema.org/InStock",
      url: normCanonical,
    },
    provider: { "@id": `${origin}/#organization` },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      trip,
      buildBreadcrumbJsonLd(normCanonical, [
        {
          name: isBangla ? "হোম" : "Home",
          url: lang === "en" ? `${origin}/` : `${origin}/${lang}/`,
        },
        { name: districtName, url: `${origin}/${lang}/districts/${district.slug}/` },
        {
          name: isBangla ? `${daysText} দিনের ট্যুর প্ল্যান` : `${days}-Day Tour Plan`,
          url: normCanonical,
        },
      ]),
      buildFaqPageJsonLd(normCanonical, buildTourFaqItems(bundle, days, lang)),
    ],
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
