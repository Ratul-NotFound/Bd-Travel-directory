import { parseIsoDateMs } from "./common.js";
import { DistrictBundleSchema, type DistrictBundle } from "./entities.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_STALE_DAYS = 90;
const MAX_PUBLISH_ROUTE_AGE_DAYS = 365;

/**
 * Validates and parses an unknown input as a typed {@link DistrictBundle}.
 */
export function parseDistrictBundle(input: unknown): DistrictBundle {
  return DistrictBundleSchema.parse(input);
}

/**
 * Returns `true` when `lastVerifiedIso` is invalid or strictly older than `maxDays`
 * relative to `referenceDate`.
 */
export function isRouteStale(
  lastVerifiedIso: string,
  referenceDate: Date = new Date(),
  maxDays: number = DEFAULT_STALE_DAYS,
): boolean {
  const verifiedMs = parseIsoDateMs(lastVerifiedIso);
  const referenceMs = referenceDate.getTime();
  if (verifiedMs === null || Number.isNaN(referenceMs)) {
    return true;
  }
  return (referenceMs - verifiedMs) / MS_PER_DAY > maxDays;
}

/**
 * Runs publish-readiness rules on a district bundle.
 * Preview districts only require valid structure and fresh routes (if present),
 * while flagship districts require complete narrative metadata, places, and routes.
 */
export function validatePublishableDistrict(
  bundle: DistrictBundle,
  referenceDate: Date = new Date(),
): { valid: boolean; errors: string[] } {
  const parsed = DistrictBundleSchema.safeParse(bundle);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }

  const data = parsed.data;
  const { district } = data;
  const errors: string[] = [];

  for (const route of data.routes) {
    if (isRouteStale(route.lastVerified, referenceDate, MAX_PUBLISH_ROUTE_AGE_DAYS)) {
      errors.push(
        `Route "${route.id}" lastVerified (${route.lastVerified}) is older than ${MAX_PUBLISH_ROUTE_AGE_DAYS} days`,
      );
    }
  }

  const scopedCollections: Array<{
    label: string;
    items: ReadonlyArray<{ districtSlug: string; slug?: string; id?: string }>;
  }> = [
    { label: "place", items: data.places },
    { label: "food", items: data.foods },
    { label: "product", items: data.products },
    { label: "route", items: data.routes },
    { label: "stay", items: data.stays },
    { label: "restaurant", items: data.restaurants ?? [] },
    { label: "tradition", items: data.traditions ?? [] },
    { label: "story", items: data.stories ?? [] },
    { label: "heritage", items: data.heritages ?? [] },
    { label: "itinerary", items: data.itineraries ?? [] },
    { label: "event", items: data.events ?? [] },
  ];

  for (const { label, items } of scopedCollections) {
    for (const item of items) {
      if (item.districtSlug !== district.slug) {
        const key = item.slug ?? item.id ?? "unknown";
        errors.push(
          `${label} "${key}" references districtSlug "${item.districtSlug}", expected "${district.slug}"`,
        );
      }
    }
  }

  for (const promo of data.promotions ?? []) {
    if (!promo.districtSlugs.includes(district.slug)) {
      const key = promo.id ?? promo.partnerId;
      errors.push(
        `promotion "${key}" districtSlugs [${promo.districtSlugs.join(", ")}] does not include "${district.slug}"`,
      );
    }
  }

  if (district.tier === "flagship") {
    if (!district.tagline) {
      errors.push(`Flagship district "${district.slug}" requires tagline`);
    }
    if (!district.coordinates) {
      errors.push(`Flagship district "${district.slug}" requires coordinates`);
    }
    if (!district.heroMedia) {
      errors.push(`Flagship district "${district.slug}" requires heroMedia`);
    }
    if (!district.introStory) {
      errors.push(`Flagship district "${district.slug}" requires introStory`);
    }
    if (!district.bestMonths || district.bestMonths.length === 0) {
      errors.push(`Flagship district "${district.slug}" requires at least one bestMonth`);
    }
    if (!district.climateSummary) {
      errors.push(`Flagship district "${district.slug}" requires climateSummary`);
    }
    if (!district.foreignVisitorInfo) {
      errors.push(`Flagship district "${district.slug}" requires foreignVisitorInfo`);
    }
    if (data.places.length === 0) {
      errors.push(`Flagship district "${district.slug}" requires at least 1 place`);
    }
    if (data.routes.length === 0) {
      errors.push(`Flagship district "${district.slug}" requires at least 1 route`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
