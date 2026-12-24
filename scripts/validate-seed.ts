import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  parseDistrictBundle,
  validatePublishableDistrict,
  type DistrictBundle,
  type Division,
} from "@64places/schema";

const DEFAULT_SEED_DIR = fileURLToPath(new URL("../data/seed/districts", import.meta.url));
const DEFAULT_PUBLIC_DIR = fileURLToPath(new URL("../apps/web/public", import.meta.url));
const MAX_SVG_BYTES = 5120;
const MAX_RASTER_BYTES = 409_600;

export const OFFICIAL_DIVISIONS: readonly Division[] = [
  "dhaka",
  "chattogram",
  "rajshahi",
  "khulna",
  "barishal",
  "sylhet",
  "rangpur",
  "mymensingh",
] as const;

export const OFFICIAL_DISTRICT_SLUGS_BY_DIVISION: Record<Division, readonly string[]> = {
  dhaka: [
    "dhaka",
    "faridpur",
    "gazipur",
    "gopalganj",
    "kishoreganj",
    "madaripur",
    "manikganj",
    "munshiganj",
    "narayanganj",
    "narsingdi",
    "rajbari",
    "shariatpur",
    "tangail",
  ],
  chattogram: [
    "bandarban",
    "brahmanbaria",
    "chandpur",
    "chattogram",
    "comilla",
    "coxs-bazar",
    "feni",
    "khagrachari",
    "lakshmipur",
    "noakhali",
    "rangamati",
  ],
  rajshahi: [
    "bogura",
    "chapainawabganj",
    "joypurhat",
    "naogaon",
    "natore",
    "pabna",
    "rajshahi",
    "sirajganj",
  ],
  khulna: [
    "bagerhat",
    "chuadanga",
    "jashore",
    "jhenaidah",
    "khulna",
    "kushtia",
    "magura",
    "meherpur",
    "narail",
    "satkhira",
  ],
  barishal: ["barguna", "barishal", "bhola", "jhalokathi", "patuakhali", "pirojpur"],
  sylhet: ["habiganj", "moulvibazar", "sunamganj", "sylhet"],
  rangpur: [
    "dinajpur",
    "gaibandha",
    "kurigram",
    "lalmonirhat",
    "nilphamari",
    "panchagarh",
    "rangpur",
    "thakurgaon",
  ],
  mymensingh: ["jamalpur", "mymensingh", "netrokona", "sherpur"],
};

export const EXPECTED_DIVISION_COUNTS: Record<Division, number> = {
  dhaka: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.dhaka.length,
  chattogram: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.chattogram.length,
  rajshahi: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.rajshahi.length,
  khulna: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.khulna.length,
  barishal: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.barishal.length,
  sylhet: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.sylhet.length,
  rangpur: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.rangpur.length,
  mymensingh: OFFICIAL_DISTRICT_SLUGS_BY_DIVISION.mymensingh.length,
};

export const EXPECTED_DISTRICT_COUNT = 64;

export const FLAGSHIP_SLUGS = [
  "dhaka",
  "coxs-bazar",
  "sylhet",
  "bandarban",
  "rangamati",
  "khulna",
  "bagerhat",
  "bogura",
  "naogaon",
  "patuakhali",
] as const;

const FLAGSHIP_SLUG_SET: ReadonlySet<string> = new Set(FLAGSHIP_SLUGS);

const EXPECTED_DIVISION_BY_SLUG: ReadonlyMap<string, Division> = new Map(
  OFFICIAL_DIVISIONS.flatMap((division) =>
    OFFICIAL_DISTRICT_SLUGS_BY_DIVISION[division].map((slug) => [slug, division] as const),
  ),
);

export interface ValidateSeedOptions {
  publicDir?: string;
  referenceDate?: Date;
}

export interface SeedValidationResult {
  valid: boolean;
  seedDir: string;
  totalFiles: number;
  validCount: number;
  districts: DistrictBundle[];
  errors: string[];
}

function collectLocalMediaUrls(bundle: DistrictBundle): string[] {
  const urls: string[] = [];
  if (bundle.district.heroMedia?.url.startsWith("/")) {
    urls.push(bundle.district.heroMedia.url);
  }
  for (const place of bundle.places) {
    for (const asset of place.media) {
      if (asset.url.startsWith("/")) {
        urls.push(asset.url);
      }
    }
  }
  for (const food of bundle.foods) {
    if (food.media.url.startsWith("/")) {
      urls.push(food.media.url);
    }
  }
  for (const product of bundle.products) {
    if (product.media.url.startsWith("/")) {
      urls.push(product.media.url);
    }
  }
  for (const collection of [bundle.traditions, bundle.stories, bundle.heritages]) {
    for (const item of collection ?? []) {
      if (item.media?.url.startsWith("/")) {
        urls.push(item.media.url);
      }
    }
  }
  return urls;
}

/**
 * Validates all district seed JSON bundles in `seedDir`:
 * - Schema validity (`parseDistrictBundle`) and publish readiness (`validatePublishableDistrict`)
 * - No duplicate district slugs
 * - Exact set of 64 official Bangladesh districts across all 8 divisions
 * - Exact 10 flagship slugs with `tier === "flagship"` and 54 remaining with `tier === "preview"`
 * - Optionally verifies every referenced root-relative media path exists inside `options.publicDir`
 *   and SVG placeholders stay below 5 KB.
 */
export async function validateAllSeedDistricts(
  seedDir: string = DEFAULT_SEED_DIR,
  options: ValidateSeedOptions = {},
): Promise<SeedValidationResult> {
  const entries = await readdir(seedDir, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const seenSlugs = new Map<string, string>();
  const divisionCounts = new Map<Division, number>();
  const districts: DistrictBundle[] = [];
  const errors: string[] = [];
  const checkedMedia = new Set<string>();

  if (jsonFiles.length === 0) {
    return {
      valid: false,
      seedDir,
      totalFiles: 0,
      validCount: 0,
      districts: [],
      errors: [`No seed JSON files found in ${seedDir}`],
    };
  }

  for (const fileName of jsonFiles) {
    const filePath = path.join(seedDir, fileName);
    try {
      const rawText = await readFile(filePath, "utf8");
      const rawJson: unknown = JSON.parse(rawText);
      const bundle = parseDistrictBundle(rawJson);
      const { slug, division, tier } = bundle.district;

      const previousFile = seenSlugs.get(slug);
      if (previousFile !== undefined) {
        errors.push(`${fileName}: duplicate district slug "${slug}" (already in ${previousFile})`);
        continue;
      }
      seenSlugs.set(slug, fileName);

      const expectedDivision = EXPECTED_DIVISION_BY_SLUG.get(slug);
      if (!expectedDivision) {
        errors.push(`${fileName}: unknown district slug "${slug}" is not one of the 64 districts`);
      } else if (division !== expectedDivision) {
        errors.push(
          `${fileName}: district "${slug}" has division "${division}", expected "${expectedDivision}"`,
        );
      }

      const expectedTier = FLAGSHIP_SLUG_SET.has(slug) ? "flagship" : "preview";
      if (tier !== expectedTier) {
        errors.push(
          `${fileName}: district "${slug}" has tier "${tier}", expected "${expectedTier}"`,
        );
      }

      const publishCheck = validatePublishableDistrict(bundle, options.referenceDate);
      if (!publishCheck.valid) {
        for (const err of publishCheck.errors) {
          errors.push(`${fileName}: ${err}`);
        }
        continue;
      }

      if (options.publicDir) {
        for (const url of collectLocalMediaUrls(bundle)) {
          if (checkedMedia.has(url)) {
            continue;
          }
          checkedMedia.add(url);
          const assetPath = path.join(options.publicDir, url.replace(/^\//, ""));
          try {
            const fileStat = await stat(assetPath);
            if (!fileStat.isFile()) {
              errors.push(`${fileName}: media path "${url}" is not a regular file`);
            } else if (url.endsWith(".svg") && fileStat.size >= MAX_SVG_BYTES) {
              errors.push(
                `${fileName}: SVG media "${url}" is ${fileStat.size} bytes (must be < ${MAX_SVG_BYTES} bytes)`,
              );
            } else if (/\.(webp|jpg|jpeg|png)$/i.test(url) && fileStat.size >= MAX_RASTER_BYTES) {
              errors.push(
                `${fileName}: raster media "${url}" is ${fileStat.size} bytes (must be < ${MAX_RASTER_BYTES} bytes)`,
              );
            }
          } catch {
            errors.push(`${fileName}: missing local media file "${url}" at ${assetPath}`);
          }
        }
      }

      divisionCounts.set(division, (divisionCounts.get(division) ?? 0) + 1);
      districts.push(bundle);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`${fileName}: ${message}`);
    }
  }

  for (const [slug, expectedDivision] of EXPECTED_DIVISION_BY_SLUG.entries()) {
    if (!seenSlugs.has(slug)) {
      errors.push(`Missing district "${slug}" (${expectedDivision} division)`);
    }
  }

  for (const division of OFFICIAL_DIVISIONS) {
    const actual = divisionCounts.get(division) ?? 0;
    const expected = EXPECTED_DIVISION_COUNTS[division];
    if (actual !== expected) {
      errors.push(`Division "${division}" has ${actual} valid districts, expected ${expected}`);
    }
  }

  if (districts.length !== EXPECTED_DISTRICT_COUNT) {
    errors.push(
      `Expected exactly ${EXPECTED_DISTRICT_COUNT} valid unique districts, found ${districts.length}`,
    );
  }

  return {
    valid: errors.length === 0,
    seedDir,
    totalFiles: jsonFiles.length,
    validCount: districts.length,
    districts,
    errors,
  };
}

async function main(): Promise<void> {
  const result = await validateAllSeedDistricts(DEFAULT_SEED_DIR, {
    publicDir: DEFAULT_PUBLIC_DIR,
  });

  for (const bundle of result.districts) {
    const { slug, division, tier } = bundle.district;
    console.log(`✓ ${slug} (${division}, ${tier})`);
  }

  if (!result.valid) {
    console.error("\nSeed validation failed:");
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `\n${result.validCount}/${EXPECTED_DISTRICT_COUNT} districts valid across ${OFFICIAL_DIVISIONS.length} divisions (${FLAGSHIP_SLUGS.length} flagship, ${EXPECTED_DISTRICT_COUNT - FLAGSHIP_SLUGS.length} preview).`,
  );
}

const entryArg = process.argv[1];
const isMain =
  entryArg !== undefined && pathToFileURL(path.resolve(entryArg)).href === import.meta.url;

if (isMain) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
