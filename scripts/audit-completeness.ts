import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isRouteStale, parseDistrictBundle, type DistrictBundle } from "@64places/schema";

const DEFAULT_SEED_DIR = fileURLToPath(new URL("../data/seed/districts", import.meta.url));
const MAX_ROUTE_STALE_DAYS = 90;

export const PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /heritage kitchen/i,
  /central bazaar & heritage hotels/i,
  /editorial vector vista/i,
  /baishakhi & winter folk fair/i,
  /district heritage hotels/i,
];

export interface AuditOptions {
  referenceDate?: Date;
  minProductionScore?: number;
}

export interface DistrictAuditResult {
  slug: string;
  division: string;
  tier: string;
  score: number;
  maxScore: number;
  passedProduction: boolean;
  gaps: string[];
  pillarScores: Record<string, number>;
}

function collectTextValues(input: unknown, out: string[] = []): string[] {
  if (typeof input === "string") {
    out.push(input);
    return out;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      collectTextValues(item, out);
    }
    return out;
  }
  if (typeof input === "object" && input !== null) {
    for (const val of Object.values(input)) {
      collectTextValues(val, out);
    }
  }
  return out;
}

function isSyntheticOffset(
  lat: number,
  lng: number,
  centerLat?: number,
  centerLng?: number,
): boolean {
  if (centerLat === undefined || centerLng === undefined) {
    return false;
  }
  const dLat = Number((lat - centerLat).toFixed(4));
  const dLng = Number((lng - centerLng).toFixed(4));
  if (Math.abs(dLat - dLng) > 0.0002) {
    return false;
  }
  return [0.014, 0.015, 0.028, 0.03].some((step) => Math.abs(dLat - step) < 0.0002);
}

/**
 * Scores a validated DistrictBundle against the 10-pillar / 100-point production directory rubric.
 */
export function scoreDistrictBundle(
  bundle: DistrictBundle,
  options: AuditOptions = {},
): DistrictAuditResult {
  const referenceDate = options.referenceDate ?? new Date();
  const minProductionScore = options.minProductionScore ?? 95;
  const { district } = bundle;
  const gaps: string[] = [];
  const pillarScores: Record<string, number> = {};

  // Check placeholder leakage globally
  const allTexts = collectTextValues(bundle).join("\n");
  const matchedPlaceholders = PLACEHOLDER_PATTERNS.filter((re) => re.test(allTexts));
  if (matchedPlaceholders.length > 0) {
    gaps.push(
      `Contains placeholder text matching: ${matchedPlaceholders.map((p) => p.source).join(", ")}`,
    );
  }

  // 1. Overview & Essentials (10 pts)
  let p1 = 0;
  if (district.tagline) p1 += 1;
  else gaps.push("Missing district.tagline");
  if (district.introStory) p1 += 2;
  else gaps.push("Missing district.introStory");
  if (district.climateSummary) p1 += 1;
  else gaps.push("Missing district.climateSummary");
  if ((district.upazilas?.length ?? 0) >= 3) p1 += 2;
  else gaps.push("Requires >= 3 upazilas on district");
  if (district.foreignVisitorInfo) p1 += 2;
  else gaps.push("Missing district.foreignVisitorInfo");
  if (district.emergencyContacts?.touristPolice && district.dailyBudgetBdt) p1 += 2;
  else gaps.push("Missing district.emergencyContacts or district.dailyBudgetBdt");
  pillarScores.overview = p1;

  // 2. Must-See Places Depth (15 pts)
  const targetPlaces = district.tier === "flagship" ? 6 : 5;
  let p2 = Math.min(8, Math.round((bundle.places.length / targetPlaces) * 8));
  if (bundle.places.length < targetPlaces) {
    gaps.push(`Has ${bundle.places.length}/${targetPlaces} places`);
  }
  const hasRichPlaces =
    bundle.places.length > 0 &&
    bundle.places.every((pl) => Boolean(pl.upazila && pl.howToReachFromSadar && pl.openingHours));
  if (hasRichPlaces) p2 += 4;
  else gaps.push("Places missing upazila, howToReachFromSadar, or openingHours");

  const syntheticPlaces = bundle.places.filter((pl) =>
    isSyntheticOffset(
      pl.coordinates.lat,
      pl.coordinates.lng,
      district.coordinates?.lat,
      district.coordinates?.lng,
    ),
  );
  if (syntheticPlaces.length === 0 && bundle.places.length > 0) p2 += 3;
  else if (syntheticPlaces.length > 0) {
    gaps.push(
      `Places with synthetic coordinate offsets: ${syntheticPlaces.map((p) => p.slug).join(", ")}`,
    );
  }
  pillarScores.places = p2;

  // 3. Unique Real Photography (10 pts)
  const placeImageUrls = new Set(bundle.places.flatMap((pl) => pl.media.map((m) => m.url)));
  const allMediaUrls = new Set([
    ...(district.heroMedia ? [district.heroMedia.url] : []),
    ...placeImageUrls,
    ...bundle.foods.map((f) => f.media.url),
  ]);
  let p3 = 0;
  if (allMediaUrls.size >= 5) p3 += 6;
  else if (allMediaUrls.size >= 3) p3 += 3;
  if (placeImageUrls.size >= 2) p3 += 4;
  else {
    gaps.push(
      `Requires >= 2 distinct images across places and >= 5 distinct images overall (found ${placeImageUrls.size} place imgs, ${allMediaUrls.size} total)`,
    );
  }
  pillarScores.photography = p3;

  // 4. Authentic Local Foods (10 pts)
  let p4 = Math.min(7, Math.round((bundle.foods.length / 3) * 7));
  if (bundle.foods.length < 3) {
    gaps.push(`Has ${bundle.foods.length}/3 signature foods`);
  }
  if (matchedPlaceholders.length === 0 && bundle.foods.length > 0) p4 += 3;
  pillarScores.foods = p4;

  // 5. Named Restaurants & Eateries (12 pts)
  const restaurants = bundle.restaurants ?? [];
  let p5 = Math.min(9, Math.round((restaurants.length / 5) * 9));
  if (restaurants.length < 5) {
    gaps.push(`Has ${restaurants.length}/5 named restaurants in restaurants[]`);
  }
  const restaurantsHaveAddresses =
    restaurants.length > 0 && restaurants.every((r) => Boolean(r.address));
  if (restaurantsHaveAddresses) p5 += 3;
  else if (restaurants.length > 0) gaps.push("Some restaurants lack street/bazaar address");
  pillarScores.restaurants = p5;

  // 6. Multi-Tier Stays (10 pts)
  const stays = bundle.stays;
  const distinctTiers = new Set(stays.map((s) => s.tier));
  let p6 = Math.min(5, Math.round((stays.length / 3) * 5));
  if (stays.length < 3) gaps.push(`Has ${stays.length}/3 named stays`);
  if (distinctTiers.size >= 2) p6 += 3;
  else gaps.push("Stays must span >= 2 tiers (e.g., budget + mid/luxury)");
  if (stays.some((s) => Boolean(s.address && (s.amenities?.length ?? 0) > 0))) p6 += 2;
  else gaps.push("Stays missing address and amenities");
  pillarScores.stays = p6;

  // 7. Multi-Modal Dhaka Routes & Fares (12 pts)
  let p7 = bundle.routes.length >= 2 ? 4 : bundle.routes.length === 1 ? 2 : 0;
  if (bundle.routes.length < 2) gaps.push(`Has ${bundle.routes.length}/2 Dhaka routes`);
  const allLegsHaveOperators =
    bundle.routes.length > 0 &&
    bundle.routes.every((r) => r.legs.length > 0 && r.legs.every((l) => l.operators.length > 0));
  if (allLegsHaveOperators) p7 += 4;
  else gaps.push("Routes contain legs with empty operators[]");
  const hasFareClasses = bundle.routes.some((r) => (r.fareClasses?.length ?? 0) >= 1);
  if (hasFareClasses) p7 += 2;
  else gaps.push("Routes missing class-wise fareClasses[] breakdown");
  const anyStale = bundle.routes.some((r) =>
    isRouteStale(r.lastVerified, referenceDate, MAX_ROUTE_STALE_DAYS),
  );
  if (!anyStale && bundle.routes.length > 0) p7 += 2;
  else if (anyStale) gaps.push("Route lastVerified exceeds 90-day freshness threshold");
  pillarScores.routes = p7;

  // 8. Intra-Zilla Local Transport Guide (5 pts)
  const p8 = district.localTransportGuide ? 5 : 0;
  if (!district.localTransportGuide) gaps.push("Missing district.localTransportGuide");
  pillarScores.localTransport = p8;

  // 9. History, Traditions & Heritages (8 pts)
  const traditions = bundle.traditions ?? [];
  const stories = bundle.stories ?? [];
  const heritages = bundle.heritages ?? [];
  let p9 = 0;
  if (stories.length >= 2) p9 += 3;
  else gaps.push(`Has ${stories.length}/2 stories`);
  if (traditions.length >= 2) p9 += 3;
  else gaps.push(`Has ${traditions.length}/2 traditions`);
  if (heritages.length >= 1) p9 += 2;
  else gaps.push("Missing heritages[] entry");
  pillarScores.historyCulture = p9;

  // 10. Specific Festivals & Multi-Stop Itineraries (8 pts)
  const events = bundle.events ?? [];
  const itineraries = bundle.itineraries ?? [];
  const uniqueItineraryPlaces = new Set(
    itineraries.flatMap((it) => it.days.flatMap((d) => d.placeSlugs)),
  );
  let p10 = 0;
  if (events.length >= 1 && matchedPlaceholders.length === 0) p10 += 4;
  else if (events.length === 0) gaps.push("Missing district events[]");
  if (itineraries.length >= 1 && uniqueItineraryPlaces.size >= 4) p10 += 4;
  else gaps.push(`Itineraries reference ${uniqueItineraryPlaces.size}/4 distinct district places`);
  pillarScores.eventsItineraries = p10;

  const rawScore = Object.values(pillarScores).reduce((sum, v) => sum + v, 0);
  // Penalty if placeholder text leaked anywhere
  const finalScore = matchedPlaceholders.length > 0 ? Math.max(0, rawScore - 15) : rawScore;

  return {
    slug: district.slug,
    division: district.division,
    tier: district.tier,
    score: finalScore,
    maxScore: 100,
    passedProduction: finalScore >= minProductionScore && gaps.length === 0,
    gaps,
    pillarScores,
  };
}

export async function auditSeedDirectory(
  options: {
    seedDir?: string;
    district?: string;
    division?: string;
    minScore?: number;
  } = {},
): Promise<DistrictAuditResult[]> {
  const seedDir = options.seedDir ?? DEFAULT_SEED_DIR;
  const files = (await readdir(seedDir)).filter((f) => f.endsWith(".json")).sort();
  const results: DistrictAuditResult[] = [];

  for (const file of files) {
    const raw = JSON.parse(await readFile(path.join(seedDir, file), "utf8"));
    const bundle = parseDistrictBundle(raw);
    if (options.district && bundle.district.slug !== options.district) continue;
    if (options.division && bundle.district.division !== options.division) continue;
    results.push(scoreDistrictBundle(bundle, { minProductionScore: options.minScore }));
  }
  return results;
}

function parseCliArgs(argv: string[]) {
  let district: string | undefined;
  let division: string | undefined;
  let minScore = 0;

  for (const arg of argv) {
    if (arg.startsWith("--district=")) district = arg.slice("--district=".length);
    else if (arg.startsWith("--division=")) division = arg.slice("--division=".length);
    else if (arg.startsWith("--min-score=")) minScore = Number(arg.slice("--min-score=".length));
  }
  return { district, division, minScore };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const results = await auditSeedDirectory(args);
  if (results.length === 0) {
    console.error("No matching districts found.");
    process.exitCode = 1;
    return;
  }

  let failed = 0;
  for (const r of results) {
    const ok = r.score >= args.minScore;
    if (!ok) failed++;
    const tag = ok ? "PASS" : "FAIL";
    console.log(
      `[${tag}] ${r.slug.padEnd(16)} (${r.division.padEnd(10)}) score=${String(r.score).padStart(3)}/100` +
        (r.gaps.length > 0 && args.district ? `\n   Gaps: ${r.gaps.join(" | ")}` : ""),
    );
  }

  const avg = Math.round(results.reduce((s, r) => s + r.score, 0) / results.length);
  console.log(
    `\nAudited ${results.length} district(s). Average score: ${avg}/100. Failed threshold (${args.minScore}): ${failed}.`,
  );
  if (failed > 0 && args.minScore > 0) {
    process.exitCode = 1;
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  void main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
