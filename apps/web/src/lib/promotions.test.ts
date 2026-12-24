import type { Promotion } from "@64places/schema";
import { describe, expect, it } from "vitest";
import { filterActivePromotions } from "./promotions.js";

function makePromo(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: "promo-1",
    partnerId: "delta-eco-lodge",
    placement: "stay-slot",
    districtSlugs: ["sylhet"],
    startsAt: "2026-12-01",
    endsAt: "2026-12-31",
    targetUrl: "https://example.com/partner",
    disclosureLabel: { en: "Sponsored", bn: "প্রচারিত" },
    active: true,
    ...overrides,
  };
}

describe("filterActivePromotions", () => {
  const now = new Date("2026-12-15T12:00:00Z");

  it("keeps active promotions matching placement, districtSlug, and inclusive date window", () => {
    const active = makePromo({ id: "active" });
    const startsToday = makePromo({
      id: "starts-today",
      startsAt: "2026-12-15T00:00:00Z",
      endsAt: "2026-12-20T00:00:00Z",
    });
    const endsNow = makePromo({
      id: "ends-now",
      startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-15T12:00:00Z",
    });

    const result = filterActivePromotions([active, startsToday, endsNow], {
      placement: "stay-slot",
      districtSlug: "sylhet",
      now,
    });

    expect(result.map((p) => p.id)).toEqual(["active", "starts-today", "ends-now"]);
  });

  it("filters out inactive, expired, future, wrong-placement, and wrong-district promotions", () => {
    const promos = [
      makePromo({ id: "inactive", active: false }),
      makePromo({ id: "expired", startsAt: "2026-11-01", endsAt: "2026-12-14" }),
      makePromo({ id: "future", startsAt: "2026-12-16", endsAt: "2026-12-31" }),
      makePromo({ id: "wrong-placement", placement: "food-slot" }),
      makePromo({ id: "wrong-district", districtSlugs: ["coxs-bazar"] }),
      makePromo({ id: "valid" }),
    ];
    const snapshot = promos.map((p) => p.id);

    const result = filterActivePromotions(promos, {
      placement: "stay-slot",
      districtSlug: "sylhet",
      now,
    });

    expect(result.map((p) => p.id)).toEqual(["valid"]);
    expect(promos.map((p) => p.id)).toEqual(snapshot);
  });

  it("allows omitting districtSlug and returns empty for an invalid reference date", () => {
    const promo = makePromo({ id: "any-district", districtSlugs: ["bandarban"] });

    expect(
      filterActivePromotions([promo], { placement: "stay-slot", now }).map((p) => p.id),
    ).toEqual(["any-district"]);

    expect(
      filterActivePromotions([promo], {
        placement: "stay-slot",
        now: new Date("invalid"),
      }),
    ).toEqual([]);
  });
});
