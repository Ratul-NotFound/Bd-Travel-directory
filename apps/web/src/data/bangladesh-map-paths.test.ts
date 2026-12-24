import { DIVISION_CODES } from "./bangladesh-map-paths.js";
import { LocalJsonContentSource } from "../lib/content/local-source.js";
import { BANGLADESH_MAP_DISTRICTS } from "./bangladesh-map-paths.js";
import { describe, expect, it } from "vitest";

const EXPECTED_DIVISIONS = [
  "dhaka",
  "chattogram",
  "rajshahi",
  "khulna",
  "barishal",
  "sylhet",
  "rangpur",
  "mymensingh",
] as const;

describe("BANGLADESH_MAP_DISTRICTS", () => {
  it("contains exactly 64 unique entries matching every seeded district", async () => {
    const source = new LocalJsonContentSource();
    const seeded = await source.listDistricts();
    const seededBySlug = new Map(seeded.map((d) => [d.slug, d]));

    expect(BANGLADESH_MAP_DISTRICTS).toHaveLength(64);
    expect(seeded).toHaveLength(64);

    const mapSlugs = new Set<string>();
    for (const entry of BANGLADESH_MAP_DISTRICTS) {
      expect(mapSlugs.has(entry.slug), `Duplicate map slug: ${entry.slug}`).toBe(false);
      mapSlugs.add(entry.slug);

      const district = seededBySlug.get(entry.slug);
      expect(district, `Map slug not found in seed dataset: ${entry.slug}`).toBeDefined();
      if (!district) continue;

      expect(entry.division).toBe(district.division);
      expect(entry.name.en).toBe(district.name.en);
      expect(entry.name.bn).toBe(district.name.bn);
      expect(entry.path.trim().length).toBeGreaterThan(10);
      expect(entry.path).toMatch(/^M[\d.,\s-]+L.*Z$/);
      expect(Number.isFinite(entry.centroid.x)).toBe(true);
      expect(Number.isFinite(entry.centroid.y)).toBe(true);
      expect(entry.centroid.x).toBeGreaterThan(0);
      expect(entry.centroid.y).toBeGreaterThan(0);
    }

    for (const slug of seededBySlug.keys()) {
      expect(mapSlugs.has(slug), `Seeded district missing from map: ${slug}`).toBe(true);
    }
  });

  it("represents all 8 official divisions with exact district counts", () => {
    expect([...DIVISION_CODES].sort()).toEqual([...EXPECTED_DIVISIONS].sort());

    const counts = new Map<string, number>();
    for (const entry of BANGLADESH_MAP_DISTRICTS) {
      counts.set(entry.division, (counts.get(entry.division) ?? 0) + 1);
    }

    expect(counts.size).toBe(8);
    expect(counts.get("dhaka")).toBe(13);
    expect(counts.get("chattogram")).toBe(11);
    expect(counts.get("khulna")).toBe(10);
    expect(counts.get("rajshahi")).toBe(8);
    expect(counts.get("rangpur")).toBe(8);
    expect(counts.get("barishal")).toBe(6);
    expect(counts.get("sylhet")).toBe(4);
    expect(counts.get("mymensingh")).toBe(4);
  });

  it("places divisions in accurate relative geographic quadrants", () => {
    const avg = (division: string, axis: "x" | "y"): number => {
      const members = BANGLADESH_MAP_DISTRICTS.filter((d) => d.division === division);
      return members.reduce((sum, d) => sum + d.centroid[axis], 0) / members.length;
    };

    // North-south orientation (smaller y = further north)
    expect(avg("rangpur", "y")).toBeLessThan(avg("rajshahi", "y"));
    expect(avg("mymensingh", "y")).toBeLessThan(avg("dhaka", "y"));
    expect(avg("sylhet", "y")).toBeLessThan(avg("chattogram", "y"));
    expect(avg("dhaka", "y")).toBeLessThan(avg("barishal", "y"));
    expect(avg("khulna", "y")).toBeLessThan(avg("barishal", "y") + 40);

    // West-east orientation (smaller x = further west)
    expect(avg("rajshahi", "x")).toBeLessThan(avg("dhaka", "x"));
    expect(avg("rangpur", "x")).toBeLessThan(avg("mymensingh", "x"));
    expect(avg("khulna", "x")).toBeLessThan(avg("barishal", "x"));
    expect(avg("dhaka", "x")).toBeLessThan(avg("sylhet", "x"));
    expect(avg("barishal", "x")).toBeLessThan(avg("chattogram", "x"));
  });

  it("keeps distinct centroids so no two districts collapse onto the same point", () => {
    for (let i = 0; i < BANGLADESH_MAP_DISTRICTS.length; i += 1) {
      for (let j = i + 1; j < BANGLADESH_MAP_DISTRICTS.length; j += 1) {
        const a = BANGLADESH_MAP_DISTRICTS[i]!;
        const b = BANGLADESH_MAP_DISTRICTS[j]!;
        const dist = Math.hypot(a.centroid.x - b.centroid.x, a.centroid.y - b.centroid.y);
        expect(
          dist,
          `Districts ${a.slug} and ${b.slug} centroids too close (${dist})`,
        ).toBeGreaterThan(8);
      }
    }
  });
});
