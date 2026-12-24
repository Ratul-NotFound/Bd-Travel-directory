import type { Route } from "@64places/schema";
import { describe, expect, it } from "vitest";
import {
  formatDurationRange,
  formatFareRange,
  formatMonthsLabel,
  isRouteAvailableInMonth,
  sortDistrictRoutes,
} from "./routes.js";

function makeRoute(overrides: Partial<Route> & Pick<Route, "id">): Route {
  return {
    districtSlug: "sylhet",
    origin: "dhaka",
    summaryMode: "bus",
    easiestBadge: false,
    totalDistanceKm: 240,
    totalDurationMin: { min: 300, max: 360 },
    totalFareBdt: { min: 500, max: 1200 },
    bookingLinks: [],
    legs: [
      {
        mode: "bus",
        fromHub: { en: "Gabtoli, Dhaka", bn: "গাবতলী, ঢাকা" },
        toHub: { en: "Sylhet Terminal", bn: "সিলেট টার্মিনাল" },
        operators: ["Ena Transport"],
        durationMin: { min: 300, max: 360 },
        fareBdt: { min: 500, max: 1200 },
      },
    ],
    lastVerified: "2026-12-15",
    searchAliases: [],
    ...overrides,
  };
}

describe("route utilities", () => {
  describe("sortDistrictRoutes", () => {
    it("places easiestBadge routes first even when another route is faster", () => {
      const air = makeRoute({
        id: "dhaka-to-sylhet-air",
        summaryMode: "air",
        easiestBadge: false,
        totalDurationMin: { min: 45, max: 55 },
      });
      const train = makeRoute({
        id: "dhaka-to-sylhet-train",
        summaryMode: "train",
        easiestBadge: true,
        totalDurationMin: { min: 360, max: 450 },
      });
      const bus = makeRoute({
        id: "dhaka-to-sylhet-bus",
        summaryMode: "bus",
        easiestBadge: false,
        totalDurationMin: { min: 300, max: 420 },
      });

      const sorted = sortDistrictRoutes([bus, air, train]);
      expect(sorted.map((r) => r.id)).toEqual([
        "dhaka-to-sylhet-train",
        "dhaka-to-sylhet-air",
        "dhaka-to-sylhet-bus",
      ]);
    });

    it("breaks ties by shortest totalDurationMin.max and then alphabetical id", () => {
      const routeC = makeRoute({
        id: "route-c",
        easiestBadge: false,
        totalDurationMin: { min: 180, max: 300 },
      });
      const routeA = makeRoute({
        id: "route-a",
        easiestBadge: false,
        totalDurationMin: { min: 200, max: 300 },
      });
      const routeB = makeRoute({
        id: "route-b",
        easiestBadge: true,
        totalDurationMin: { min: 240, max: 320 },
      });
      const routeD = makeRoute({
        id: "route-d",
        easiestBadge: true,
        totalDurationMin: { min: 200, max: 260 },
      });

      const sorted = sortDistrictRoutes([routeC, routeB, routeA, routeD]);
      expect(sorted.map((r) => r.id)).toEqual(["route-d", "route-b", "route-a", "route-c"]);
    });

    it("does not mutate the input array", () => {
      const input = [
        makeRoute({ id: "z-route", easiestBadge: false, totalDurationMin: { min: 200, max: 400 } }),
        makeRoute({ id: "a-route", easiestBadge: true, totalDurationMin: { min: 300, max: 500 } }),
      ];
      const originalOrder = input.map((r) => r.id);

      const sorted = sortDistrictRoutes(input);
      expect(input.map((r) => r.id)).toEqual(originalOrder);
      expect(sorted).not.toBe(input);
    });
  });

  describe("isRouteAvailableInMonth", () => {
    it("returns true when seasonalMonths is undefined or empty", () => {
      const yearRound = makeRoute({ id: "year-round" });
      const emptySeasonal = makeRoute({ id: "empty-seasonal", seasonalMonths: [] });

      expect(isRouteAvailableInMonth(yearRound, 7)).toBe(true);
      expect(isRouteAvailableInMonth(emptySeasonal, 7)).toBe(true);
    });

    it("checks membership for seasonal routes such as Nov–Mar", () => {
      const saintMartin = makeRoute({
        id: "dhaka-to-saint-martin-multi",
        seasonalMonths: [11, 12, 1, 2, 3],
      });

      expect(isRouteAvailableInMonth(saintMartin, 7)).toBe(false);
      expect(isRouteAvailableInMonth(saintMartin, 11)).toBe(true);
      expect(isRouteAvailableInMonth(saintMartin, 2)).toBe(true);
      expect(isRouteAvailableInMonth(saintMartin, 3)).toBe(true);
      expect(isRouteAvailableInMonth(saintMartin, 4)).toBe(false);
    });

    it("returns false for out-of-range month numbers", () => {
      const route = makeRoute({ id: "year-round" });
      expect(isRouteAvailableInMonth(route, 0)).toBe(false);
      expect(isRouteAvailableInMonth(route, 13)).toBe(false);
    });
  });

  describe("formatDurationRange", () => {
    it("formats sub-hour and 60-minute ranges accurately in EN and BN", () => {
      expect(formatDurationRange({ min: 45, max: 60 }, "en")).toBe("45–60 min");
      expect(formatDurationRange({ min: 45, max: 60 }, "bn")).toBe("৪৫–৬০ মি.");
      expect(formatDurationRange({ min: 45, max: 55 }, "en")).toBe("45–55 min");
      expect(formatDurationRange({ min: 45, max: 45 }, "en")).toBe("45 min");
      expect(formatDurationRange({ min: 45, max: 45 }, "bn")).toBe("৪৫ মি.");
    });

    it("formats hour and mixed hour-minute ranges accurately in EN and BN", () => {
      expect(formatDurationRange({ min: 360, max: 450 }, "en")).toBe("6h–7h 30m");
      expect(formatDurationRange({ min: 360, max: 450 }, "bn")).toBe("৬ ঘণ্টা–৭ ঘণ্টা ৩০ মি.");
      expect(formatDurationRange({ min: 300, max: 420 }, "en")).toBe("5h–7h");
      expect(formatDurationRange({ min: 300, max: 420 }, "bn")).toBe("৫ ঘণ্টা–৭ ঘণ্টা");
      expect(formatDurationRange({ min: 60, max: 70 }, "en")).toBe("1h–1h 10m");
      expect(formatDurationRange({ min: 60, max: 70 }, "bn")).toBe("১ ঘণ্টা–১ ঘণ্টা ১০ মি.");
      expect(formatDurationRange({ min: 60, max: 60 }, "en")).toBe("1h");
      expect(formatDurationRange({ min: 60, max: 60 }, "bn")).toBe("১ ঘণ্টা");
      expect(formatDurationRange({ min: 45, max: 90 }, "en")).toBe("45m–1h 30m");
      expect(formatDurationRange({ min: 45, max: 90 }, "bn")).toBe("৪৫ মি.–১ ঘণ্টা ৩০ মি.");
      expect(formatDurationRange({ min: 360, max: 450 }, "bn")).not.toMatch(/[0-9]/);
    });
  });

  describe("formatFareRange", () => {
    it("formats BDT fare ranges using localized numerals", () => {
      expect(formatFareRange({ min: 320, max: 1150 }, "en")).toBe("৳320–৳1,150");
      expect(formatFareRange({ min: 320, max: 1150 }, "bn")).toBe("৳৩২০–৳১,১৫০");
      expect(formatFareRange({ min: 320, max: 1150 }, "bn")).not.toMatch(/[0-9]/);
    });

    it("collapses identical min and max fares to a single value", () => {
      expect(formatFareRange({ min: 500, max: 500 }, "en")).toBe("৳500");
      expect(formatFareRange({ min: 500, max: 500 }, "bn")).toBe("৳৫০০");
      expect(formatFareRange({ min: 0, max: 0 }, "en")).toBe("৳0");
    });
  });

  describe("formatMonthsLabel", () => {
    it("formats contiguous and wrap-around month spans in EN and BN", () => {
      expect(formatMonthsLabel([11, 12, 1, 2, 3], "en")).toBe("Nov–Mar");
      expect(formatMonthsLabel([11, 12, 1, 2, 3], "bn")).toBe("নভে–মার্চ");
      expect(formatMonthsLabel([6, 7, 8, 9, 10, 11], "en")).toBe("Jun–Nov");
      expect(formatMonthsLabel([6, 7, 8, 9, 10, 11], "bn")).toBe("জুন–নভে");
      expect(formatMonthsLabel([1], "en")).toBe("Jan");
      expect(formatMonthsLabel([1, 3, 5], "en")).toBe("Jan, Mar, May");
      expect(formatMonthsLabel([], "en")).toBe("");
    });
  });
});
