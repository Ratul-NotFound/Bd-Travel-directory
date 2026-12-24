import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_TRIP_ITEMS,
  SAVED_TRIP_STORAGE_KEY,
  parseSavedTrip,
  serializeSavedTrip,
} from "./trip-plan.js";

const VALID_SLUGS = new Set([
  "dhaka",
  "khulna",
  "bagerhat",
  "bandarban",
  "rangamati",
  "khagrachari",
  "coxs-bazar",
  "sylhet",
  "bogura",
  "naogaon",
  "patuakhali",
  "satkhira",
  "rajshahi",
  "barishal",
  "chattogram",
]);

describe("trip-plan serialization utilities", () => {
  it("exports the expected default cap and storage key", () => {
    expect(DEFAULT_MAX_TRIP_ITEMS).toBe(12);
    expect(SAVED_TRIP_STORAGE_KEY).toBe("64places-saved-trip");
  });

  describe("serializeSavedTrip", () => {
    it("deduplicates slugs while preserving first-seen order", () => {
      expect(serializeSavedTrip(["khulna", "bandarban", "khulna", "sylhet", "bandarban"])).toBe(
        "khulna,bandarban,sylhet",
      );
    });

    it("caps serialized slugs at default maxItems (12)", () => {
      const fifteenSlugs = [
        "d-1",
        "d-2",
        "d-3",
        "d-4",
        "d-5",
        "d-6",
        "d-7",
        "d-8",
        "d-9",
        "d-10",
        "d-11",
        "d-12",
        "d-13",
        "d-14",
        "d-15",
      ];
      const serialized = serializeSavedTrip(fifteenSlugs);
      expect(serialized.split(",")).toHaveLength(12);
      expect(serialized).toBe("d-1,d-2,d-3,d-4,d-5,d-6,d-7,d-8,d-9,d-10,d-11,d-12");
    });

    it("supports custom maxItems including zero", () => {
      expect(serializeSavedTrip(["dhaka", "khulna", "sylhet"], 2)).toBe("dhaka,khulna");
      expect(serializeSavedTrip(["dhaka", "khulna"], 0)).toBe("");
    });

    it("strips empty, malformed, or malicious slug values and normalizes case/whitespace", () => {
      expect(
        serializeSavedTrip([
          " Khulna ",
          "",
          "   ",
          "../etc/passwd",
          "<script>alert(1)</script>",
          "coxs-bazar",
          "dhaka,sylhet",
          "BANDARBAN",
        ]),
      ).toBe("khulna,coxs-bazar,bandarban");
    });
  });

  describe("parseSavedTrip", () => {
    it("returns an empty array for null, empty, or comma-only inputs", () => {
      expect(parseSavedTrip(null, VALID_SLUGS)).toEqual([]);
      expect(parseSavedTrip("", VALID_SLUGS)).toEqual([]);
      expect(parseSavedTrip(" , , , ", VALID_SLUGS)).toEqual([]);
    });

    it("deduplicates valid slugs in original order and normalizes casing/whitespace", () => {
      expect(
        parseSavedTrip(" Khulna ,bandarban,KHULNA, coxs-bazar ,bandarban", VALID_SLUGS),
      ).toEqual(["khulna", "bandarban", "coxs-bazar"]);
    });

    it("filters out unknown and malicious slugs", () => {
      const payload = [
        "khulna",
        "not-a-district",
        "../admin",
        "<img src=x onerror=alert(1)>",
        "dhaka' OR '1'='1",
        "javascript:alert(1)",
        "__proto__",
        "constructor",
        "toString",
        "bandarban",
        "sylhet?foo=bar",
      ].join(",");

      expect(parseSavedTrip(payload, VALID_SLUGS)).toEqual(["khulna", "bandarban"]);
    });

    it("caps parsed items at maxItems default (12) and custom caps", () => {
      const query = Array.from(VALID_SLUGS).join(",");
      expect(parseSavedTrip(query, VALID_SLUGS)).toHaveLength(12);
      expect(parseSavedTrip(query, VALID_SLUGS, 3)).toEqual(["dhaka", "khulna", "bagerhat"]);
      expect(parseSavedTrip(query, VALID_SLUGS, 0)).toEqual([]);
    });

    it("ignores invalid slugs before counting toward maxItems", () => {
      expect(
        parseSavedTrip("evil,<script>,unknown,dhaka,bad slug,khulna,sylhet", VALID_SLUGS, 2),
      ).toEqual(["dhaka", "khulna"]);
    });

    it("round-trips cleanly with serializeSavedTrip", () => {
      const input = ["coxs-bazar", "bandarban", "khulna", "coxs-bazar", "unknown", "bogura"];
      const serialized = serializeSavedTrip(input);
      expect(parseSavedTrip(serialized, VALID_SLUGS)).toEqual([
        "coxs-bazar",
        "bandarban",
        "khulna",
        "bogura",
      ]);
    });
  });
});
