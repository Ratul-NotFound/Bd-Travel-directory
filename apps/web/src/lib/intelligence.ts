import type { DistrictBundle, Division, LocalizedText, NumericRange } from "@64places/schema";

export interface DirectoryRouteSummary {
  mode: string;
  easiest: boolean;
  durationMin: NumericRange;
  fareBdt: NumericRange;
}

export interface DirectoryIndexEntry {
  slug: string;
  name: LocalizedText;
  tagline: LocalizedText;
  division: Division;
  tier: "flagship" | "preview";
  distanceKm: number;
  bestMonths: number[];
  tags: string[];
  permitRequired: boolean;
  dailyBudgetBdt: {
    budget: NumericRange;
    mid: NumericRange;
    luxury: NumericRange;
  };
  routes: DirectoryRouteSummary[];
  counts: {
    places: number;
    foods: number;
    restaurants: number;
    stays: number;
  };
  heroUrl: string;
  aliases: string[];
}

export interface RecommendationCriteria {
  month?: number;
  maxHours?: number;
  surfaceOnly?: boolean;
  maxDailyBudgetBdt?: number;
  tags?: readonly string[];
  permitFreeOnly?: boolean;
  division?: Division;
  query?: string;
}

export interface RankedDistrictResult {
  entry: DirectoryIndexEntry;
  score: number;
  reasons: string[];
}

export interface TripBudgetOptions {
  days: number;
  travelers: number;
  stayTier: "budget" | "mid" | "luxury";
  routeMode?: string;
  fxRates?: {
    USD: number;
    EUR: number;
    GBP: number;
  };
}

export interface TripCostBreakdown {
  transportBdt: NumericRange;
  stayBdt: NumericRange;
  foodAndLocalBdt: NumericRange;
  totalBdt: NumericRange;
  converted?: {
    USD: NumericRange;
    EUR: NumericRange;
    GBP: NumericRange;
  };
}

const BANGLISH_SYNONYMS: Readonly<Record<string, string>> = {
  chittagong: "chattogram",
  comilla: "cumilla",
  jessore: "jashore",
  bogra: "bogura",
  barisal: "barishal",
  "koks bazar": "coxs-bazar",
  "cox's bazar": "coxs-bazar",
  cox: "coxs-bazar",
  coxsbazar: "coxs-bazar",
  "st martin": "saint martin",
  ilish: "hilsa",
  hilsha: "hilsa",
  kacchi: "kachchi",
  kachchi: "kacchi",
  sundarban: "sundarbans",
  dakka: "dhaka",
  narayangonj: "narayanganj",
  sirajgonj: "sirajganj",
  kishoregonj: "kishoreganj",
  gopalganj: "gopalganj",
  chapai: "chapainawabganj",
  panchagar: "panchagarh",
  kuakata: "patuakhali",
  srimangal: "moulvibazar",
  sreemangal: "moulvibazar",
  tangua: "sunamganj",
  paharpur: "naogaon",
  mahasthangarh: "bogura",
  shatgombuj: "bagerhat",
};

/**
 * Normalizes user search text across Banglish, colonial spellings, and district aliases.
 */
export function normalizeBanglishQuery(raw: string): string {
  const lower = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!lower) return "";
  const extraTokens: string[] = [lower];
  for (const [variant, canonical] of Object.entries(BANGLISH_SYNONYMS)) {
    if (lower.includes(variant)) {
      extraTokens.push(canonical);
    }
  }
  return Array.from(new Set(extraTokens)).join(" ");
}

function deriveDefaultDailyBudget(distanceKm: number, tier: "flagship" | "preview") {
  const base = tier === "flagship" || distanceKm > 200 ? 1800 : 1200;
  return {
    budget: { min: base, max: base + 900 },
    mid: { min: base * 2, max: base * 3 + 600 },
    luxury: { min: base * 4 + 1000, max: base * 8 + 4000 },
  };
}

/**
 * Converts a validated full DistrictBundle into a compact index record for discovery & calculators.
 */
export function buildDirectoryIndexEntry(bundle: DistrictBundle): DirectoryIndexEntry {
  const { district } = bundle;
  const tagSet = new Set<string>(district.directoryTags ?? []);
  for (const pl of bundle.places) {
    if (pl.category === "beach" || pl.category === "island") tagSet.add(pl.category);
    if (
      pl.category === "hill" ||
      pl.category === "haor" ||
      pl.category === "heritage" ||
      pl.category === "nature"
    ) {
      tagSet.add(pl.category);
    }
  }
  if (bundle.foods.length > 0) tagSet.add("food");
  if (bundle.products.length > 0) tagSet.add("craft");
  if (district.distanceFromDhakaKm > 0 && district.distanceFromDhakaKm <= 120)
    tagSet.add("day-trip");

  const aliasSet = new Set<string>([
    district.slug,
    district.name.en.toLowerCase(),
    district.name.bn,
    ...district.searchAliases.map((a) => a.toLowerCase()),
    ...bundle.places.map((p) => p.name.en.toLowerCase()),
    ...bundle.foods.map((f) => f.name.en.toLowerCase()),
    ...bundle.products.map((p) => p.name.en.toLowerCase()),
  ]);

  return {
    slug: district.slug,
    name: district.name,
    tagline: district.tagline ?? district.knownFor[0] ?? district.name,
    division: district.division,
    tier: district.tier,
    distanceKm: district.distanceFromDhakaKm,
    bestMonths: district.bestMonths ?? [11, 12, 1, 2],
    tags: Array.from(tagSet).sort(),
    permitRequired: Boolean(district.foreignVisitorInfo?.permitRequired),
    dailyBudgetBdt:
      district.dailyBudgetBdt ??
      deriveDefaultDailyBudget(district.distanceFromDhakaKm, district.tier),
    routes: bundle.routes.map((r) => ({
      mode: r.summaryMode,
      easiest: r.easiestBadge,
      durationMin: r.totalDurationMin,
      fareBdt: r.totalFareBdt,
    })),
    counts: {
      places: bundle.places.length,
      foods: bundle.foods.length,
      restaurants: bundle.restaurants?.length ?? 0,
      stays: bundle.stays.length,
    },
    heroUrl:
      district.heroMedia?.url ?? bundle.places[0]?.media[0]?.url ?? "/images/photos/dhaka.webp",
    aliases: Array.from(aliasSet).slice(0, 14),
  };
}

/**
 * Filters and ranks indexed districts against traveler intent (season, transit time, budget, tags, query).
 */
export function recommendDistricts(
  entries: readonly DirectoryIndexEntry[],
  criteria: RecommendationCriteria = {},
): RankedDistrictResult[] {
  const expandedQuery = criteria.query ? normalizeBanglishQuery(criteria.query) : "";
  const queryTerms = expandedQuery ? expandedQuery.split(/\s+/).filter(Boolean) : [];
  const desiredTags = criteria.tags?.map((t) => t.toLowerCase()) ?? [];

  const results: RankedDistrictResult[] = [];

  for (const entry of entries) {
    if (criteria.permitFreeOnly && entry.permitRequired) continue;
    if (criteria.division && entry.division !== criteria.division) continue;

    if (criteria.maxHours !== undefined && criteria.maxHours > 0) {
      const maxMin = criteria.maxHours * 60;
      const candidateRoutes = criteria.surfaceOnly
        ? entry.routes.filter((r) => r.mode !== "air")
        : entry.routes;
      const fastestMin =
        candidateRoutes.length > 0
          ? Math.min(...candidateRoutes.map((r) => r.durationMin.min))
          : Math.round((entry.distanceKm / 45) * 60);
      if (fastestMin > maxMin) continue;
    }

    if (criteria.maxDailyBudgetBdt !== undefined && criteria.maxDailyBudgetBdt > 0) {
      if (entry.dailyBudgetBdt.budget.min > criteria.maxDailyBudgetBdt) continue;
    }

    if (desiredTags.length > 0) {
      const entryTags = new Set(entry.tags.map((t) => t.toLowerCase()));
      const matchesAll = desiredTags.every((t) => entryTags.has(t));
      if (!matchesAll) continue;
    }

    if (queryTerms.length > 0) {
      const haystack =
        `${entry.slug} ${entry.name.en} ${entry.name.bn} ${entry.tagline.en} ${entry.tagline.bn} ${entry.aliases.join(" ")}`.toLowerCase();
      const anyMatch = queryTerms.some((term) => haystack.includes(term));
      if (!anyMatch) continue;
    }

    let score = entry.tier === "flagship" ? 30 : 15;
    const reasons: string[] = [];

    if (criteria.month && entry.bestMonths.includes(criteria.month)) {
      score += 25;
      reasons.push("peak-season");
    }
    if (desiredTags.length > 0) {
      score += desiredTags.length * 15;
      reasons.push("style-match");
    }
    if (entry.distanceKm > 0 && entry.distanceKm <= 120) {
      score += 5;
    }
    score += Math.min(20, entry.counts.places * 2 + entry.counts.restaurants);

    results.push({ entry, score, reasons });
  }

  return results.sort((a, b) => b.score - a.score || a.entry.distanceKm - b.entry.distanceKm);
}

/**
 * Estimates itemized round-trip BDT & optional foreign currency budget for a single district stop.
 */
export function estimateTripBudget(
  entry: DirectoryIndexEntry,
  opts: TripBudgetOptions,
): TripCostBreakdown {
  const days = Math.max(1, Math.round(opts.days || 1));
  const nights = Math.max(0, days - 1);
  const travelers = Math.max(1, Math.round(opts.travelers || 1));

  const chosenRoute =
    entry.routes.find((r) => r.mode === opts.routeMode) ??
    entry.routes.find((r) => r.easiest) ??
    entry.routes[0];

  const baseFare = chosenRoute?.fareBdt ?? { min: 0, max: 0 };
  // Round-trip per traveler
  const transportBdt: NumericRange = {
    min: baseFare.min * 2 * travelers,
    max: baseFare.max * 2 * travelers,
  };

  const dailyPerPerson = entry.dailyBudgetBdt[opts.stayTier] ?? entry.dailyBudgetBdt.mid;
  // Split daily estimate ~60% lodging (per room/2 travelers) and ~40% food & local transport (per person)
  const rooms = Math.ceil(travelers / 2);
  const stayBdt: NumericRange = {
    min: Math.round(dailyPerPerson.min * 0.6) * nights * rooms,
    max: Math.round(dailyPerPerson.max * 0.6) * nights * rooms,
  };
  const foodAndLocalBdt: NumericRange = {
    min: Math.round(dailyPerPerson.min * 0.4) * days * travelers,
    max: Math.round(dailyPerPerson.max * 0.4) * days * travelers,
  };

  const totalBdt: NumericRange = {
    min: transportBdt.min + stayBdt.min + foodAndLocalBdt.min,
    max: transportBdt.max + stayBdt.max + foodAndLocalBdt.max,
  };

  if (!opts.fxRates) {
    return { transportBdt, stayBdt, foodAndLocalBdt, totalBdt };
  }

  const conv = (rate: number): NumericRange => ({
    min: Number((totalBdt.min * rate).toFixed(2)),
    max: Number((totalBdt.max * rate).toFixed(2)),
  });

  return {
    transportBdt,
    stayBdt,
    foodAndLocalBdt,
    totalBdt,
    converted: {
      USD: conv(opts.fxRates.USD),
      EUR: conv(opts.fxRates.EUR),
      GBP: conv(opts.fxRates.GBP),
    },
  };
}
