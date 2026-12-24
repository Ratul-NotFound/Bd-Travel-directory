import { copyFile, mkdtemp, readdir, rm, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validatePublishableDistrict } from "@64places/schema";
import { afterEach, describe, expect, it } from "vitest";
import {
  EXPECTED_DIVISION_COUNTS,
  FLAGSHIP_SLUGS,
  OFFICIAL_DIVISIONS,
  validateAllSeedDistricts,
} from "./validate-seed.js";

const SEED_DIR = fileURLToPath(new URL("../data/seed/districts", import.meta.url));
const PUBLIC_DIR = fileURLToPath(new URL("../apps/web/public", import.meta.url));

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function copyAllSeedFiles(targetDir: string): Promise<string[]> {
  const entries = await readdir(SEED_DIR, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  for (const fileName of jsonFiles) {
    await copyFile(path.join(SEED_DIR, fileName), path.join(targetDir, fileName));
  }
  return jsonFiles;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("validateAllSeedDistricts", () => {
  it("validates all 64 unique districts across all 8 official divisions", async () => {
    const result = await validateAllSeedDistricts(SEED_DIR, { publicDir: PUBLIC_DIR });

    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.totalFiles).toBe(64);
    expect(result.validCount).toBe(64);
    expect(result.districts).toHaveLength(64);

    const divisionCounts = new Map<string, number>();
    for (const bundle of result.districts) {
      const div = bundle.district.division;
      divisionCounts.set(div, (divisionCounts.get(div) ?? 0) + 1);
    }

    for (const division of OFFICIAL_DIVISIONS) {
      expect(divisionCounts.get(division)).toBe(EXPECTED_DIVISION_COUNTS[division]);
    }
    expect(divisionCounts.size).toBe(8);
  });

  it("ensures all 10 flagship slugs are tier flagship and pass validatePublishableDistrict", async () => {
    const result = await validateAllSeedDistricts(SEED_DIR);
    expect(result.valid).toBe(true);

    const bySlug = new Map(result.districts.map((bundle) => [bundle.district.slug, bundle]));
    const flagshipSet = new Set<string>(FLAGSHIP_SLUGS);

    expect(FLAGSHIP_SLUGS).toHaveLength(10);
    for (const slug of FLAGSHIP_SLUGS) {
      const bundle = bySlug.get(slug);
      expect(bundle, `Expected flagship district "${slug}"`).toBeDefined();
      expect(bundle?.district.tier).toBe("flagship");
      if (bundle) {
        const check = validatePublishableDistrict(bundle);
        expect(check.valid, `${slug}: ${check.errors.join("; ")}`).toBe(true);
      }
    }

    const previewDistricts = result.districts.filter(
      (bundle) => !flagshipSet.has(bundle.district.slug),
    );
    expect(previewDistricts).toHaveLength(54);
    for (const bundle of previewDistricts) {
      expect(bundle.district.tier).toBe("preview");
    }
  });

  it("enforces domain accuracy for permits, UNESCO flags, GI tags, and seasonal routes", async () => {
    const result = await validateAllSeedDistricts(SEED_DIR);
    expect(result.valid).toBe(true);

    const bySlug = new Map(result.districts.map((bundle) => [bundle.district.slug, bundle]));

    // CHT foreign permits
    for (const slug of ["bandarban", "rangamati", "khagrachari"]) {
      const info = bySlug.get(slug)?.district.foreignVisitorInfo;
      expect(info?.permitRequired, `${slug} must require foreign permit`).toBe(true);
      expect(info?.permitDetails?.en.trim().length).toBeGreaterThan(0);
      expect(info?.permitDetails?.bn.trim().length).toBeGreaterThan(0);
    }

    // Sundarbans gateways Forest Dept clearance
    for (const slug of ["khulna", "bagerhat", "satkhira"]) {
      const info = bySlug.get(slug)?.district.foreignVisitorInfo;
      expect(info?.permitRequired, `${slug} must note Forest Dept permit`).toBe(true);
      expect(info?.permitDetails?.en).toMatch(/forest/i);
    }

    // UNESCO World Heritage flags
    for (const slug of ["bagerhat", "naogaon", "khulna"]) {
      const bundle = bySlug.get(slug);
      const hasUnesco =
        bundle?.places.some((p) => p.unescoFlag) ||
        (bundle?.heritages?.some((h) => h.unescoFlag) ?? false);
      expect(hasUnesco, `${slug} must include a UNESCO-flagged site`).toBe(true);
    }

    // Saint Martin's seasonal Nov-Mar route under Cox's Bazar
    const coxsBazar = bySlug.get("coxs-bazar");
    const hasSaintMartinSeasonal = coxsBazar?.routes.some(
      (route) =>
        route.seasonalMonths &&
        [11, 12, 1, 2, 3].every((m) => route.seasonalMonths?.includes(m)) &&
        route.legs.some((leg) => leg.mode === "launch"),
    );
    expect(hasSaintMartinSeasonal).toBe(true);

    // Bogurar Doi GI-certified product
    const bogura = bySlug.get("bogura");
    expect(
      bogura?.products.some((product) => product.giCertified && /doi/i.test(product.name.en)),
    ).toBe(true);
  });

  it("ensures all referenced local seed media files exist under apps/web/public and SVGs are < 5 KB", async () => {
    const result = await validateAllSeedDistricts(SEED_DIR, { publicDir: PUBLIC_DIR });
    expect(result.valid).toBe(true);

    const referencedUrls = new Set<string>();
    for (const bundle of result.districts) {
      if (bundle.district.heroMedia?.url.startsWith("/")) {
        referencedUrls.add(bundle.district.heroMedia.url);
      }
      for (const place of bundle.places) {
        for (const asset of place.media) {
          if (asset.url.startsWith("/")) referencedUrls.add(asset.url);
        }
      }
      for (const food of bundle.foods) {
        if (food.media.url.startsWith("/")) referencedUrls.add(food.media.url);
      }
      for (const product of bundle.products) {
        if (product.media.url.startsWith("/")) referencedUrls.add(product.media.url);
      }
    }

    expect(referencedUrls.size).toBeGreaterThan(0);
    for (const url of referencedUrls) {
      const filePath = path.join(PUBLIC_DIR, url.replace(/^\//, ""));
      const fileStat = await stat(filePath);
      expect(fileStat.isFile(), `Missing asset ${url}`).toBe(true);
      if (url.endsWith(".svg")) {
        expect(fileStat.size, `${url} exceeds 5 KB`).toBeLessThan(5120);
      }
    }
  });

  it("fails when a district is missing (63 instead of 64)", async () => {
    const tempDir = await makeTempDir("64places-missing-district-");
    const files = await copyAllSeedFiles(tempDir);
    expect(files.length).toBe(64);
    await rm(path.join(tempDir, "gazipur.preview.json"));

    const result = await validateAllSeedDistricts(tempDir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /64/.test(e) || /gazipur/i.test(e))).toBe(true);
  });

  it("fails when a district slug is duplicated", async () => {
    const tempDir = await makeTempDir("64places-dup-district-");
    await copyAllSeedFiles(tempDir);
    await copyFile(path.join(SEED_DIR, "sylhet.json"), path.join(tempDir, "sylhet-copy.json"));

    const result = await validateAllSeedDistricts(tempDir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /duplicate/i.test(e) && /sylhet/i.test(e))).toBe(true);
  });

  it("fails when a flagship district is downgraded to preview", async () => {
    const tempDir = await makeTempDir("64places-downgraded-flagship-");
    await copyAllSeedFiles(tempDir);
    const sylhetPath = path.join(tempDir, "sylhet.json");
    const sylhet = JSON.parse(await readFile(sylhetPath, "utf8")) as {
      district: { tier: string };
    };
    sylhet.district.tier = "preview";
    await writeFile(sylhetPath, JSON.stringify(sylhet, null, 2), "utf8");

    const result = await validateAllSeedDistricts(tempDir);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /sylhet/i.test(e) && /flagship/i.test(e))).toBe(true);
  });
});
