import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalJsonContentSource, getContentSource } from "./index.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "64places-seed-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("LocalJsonContentSource", () => {
  it("test_lists_seeded_districts_and_filters_by_division_and_tier", async () => {
    const source = getContentSource();
    expect(source).toBeInstanceOf(LocalJsonContentSource);

    const allDistricts = await source.listDistricts();
    const slugs = allDistricts.map((district) => district.slug);
    expect(slugs).toHaveLength(64);
    expect(slugs).toContain("sylhet");
    expect(slugs).toContain("coxs-bazar");
    expect(slugs).toContain("bogura");

    const bySlug = new Map(allDistricts.map((district) => [district.slug, district]));
    expect(bySlug.get("sylhet")?.tier).toBe("flagship");
    expect(bySlug.get("coxs-bazar")?.tier).toBe("flagship");
    expect(bySlug.get("bogura")?.tier).toBe("flagship");

    const sylhetFlagship = await source.listDistricts({
      division: "sylhet",
      tier: "flagship",
    });
    expect(sylhetFlagship).toHaveLength(1);
    expect(sylhetFlagship[0]?.slug).toBe("sylhet");

    const flagships = await source.listDistricts({ tier: "flagship" });
    expect(flagships).toHaveLength(10);

    const previews = await source.listDistricts({ tier: "preview" });
    expect(previews).toHaveLength(54);

    const chattogramDistricts = await source.listDistricts({ division: "chattogram" });
    expect(chattogramDistricts).toHaveLength(11);
    expect(chattogramDistricts.map((district) => district.slug)).toEqual(
      expect.arrayContaining(["bandarban", "coxs-bazar", "rangamati", "khagrachari"]),
    );

    const allPlaces = await source.listAllPlaces();
    const allFoods = await source.listAllFoods();
    const allProducts = await source.listAllProducts();
    expect(allPlaces.length).toBeGreaterThanOrEqual(2);
    expect(allFoods.length).toBeGreaterThanOrEqual(2);
    expect(allProducts.length).toBeGreaterThanOrEqual(1);
  });

  it("test_returns_full_bundle_for_sylhet_and_null_for_unknown_slug", async () => {
    const source = new LocalJsonContentSource();

    const sylhet = await source.getDistrictBundle("sylhet");
    expect(sylhet).not.toBeNull();
    if (!sylhet) {
      return;
    }

    expect(sylhet.district.slug).toBe("sylhet");
    expect(sylhet.district.tier).toBe("flagship");
    expect(sylhet.district.name.en).toBe("Sylhet");
    expect(sylhet.district.name.bn).toBeTruthy();
    expect(sylhet.district.foreignVisitorInfo).toBeDefined();
    expect(sylhet.district.searchAliases.length).toBeGreaterThan(0);

    expect(sylhet.places.length).toBeGreaterThanOrEqual(2);
    expect(sylhet.places.some((place) => place.slug === "ratargul-swamp-forest")).toBe(true);
    expect(sylhet.places.some((place) => place.slug === "jaflong")).toBe(true);

    expect(sylhet.foods.length).toBeGreaterThanOrEqual(2);
    expect(sylhet.products.length).toBeGreaterThanOrEqual(1);
    expect(sylhet.routes.length).toBeGreaterThanOrEqual(3);
    expect(
      sylhet.routes.some((route) => route.summaryMode === "multi" || route.legs.length > 1),
    ).toBe(true);
    expect(sylhet.stays.length).toBeGreaterThanOrEqual(1);

    const unknown = await source.getDistrictBundle("atlantis");
    expect(unknown).toBeNull();
  });

  it("test_throws_explicit_error_on_malformed_seed_file", async () => {
    const missingSource = new LocalJsonContentSource(
      join(tmpdir(), "non-existent-64places-seed-dir-999999"),
    );
    await expect(missingSource.listDistricts()).rejects.toThrow(/seed directory/i);

    const syntaxErrorDir = await makeTempDir();
    await writeFile(join(syntaxErrorDir, "broken.json"), "{ not valid json", "utf8");
    const syntaxSource = new LocalJsonContentSource(syntaxErrorDir);
    await expect(syntaxSource.listDistricts()).rejects.toThrow(/broken\.json/);

    const schemaErrorDir = await makeTempDir();
    await writeFile(
      join(schemaErrorDir, "invalid-schema.json"),
      JSON.stringify({ district: { slug: "INVALID SLUG" } }),
      "utf8",
    );
    const schemaSource = new LocalJsonContentSource(schemaErrorDir);
    await expect(schemaSource.listDistricts()).rejects.toThrow(/invalid-schema\.json/);
  });
});
