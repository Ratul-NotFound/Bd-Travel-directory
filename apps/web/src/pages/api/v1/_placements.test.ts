import { DEFAULT_MONETIZATION_PUBLIC_CONFIG } from "@64places/config";
import type { DbLike } from "@64places/db";
import { PublicPlacementsResponseSchema, type PublicPlacementsResponse } from "@64places/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimeoutError, withTimeout } from "../../../lib/db-timeout.js";
import {
  checkSlidingWindowRateLimit,
  hashIpForRateLimit,
  resetRateLimitStore,
} from "../../../lib/rate-limit.js";
import { handleContactPost } from "../contact.js";
import { handleLiveRequest } from "../live.js";
import { handleReportPost } from "../report.js";
import { handleGetPlacements } from "./placements.js";
import { handleTrackPost } from "./track.js";

const SAMPLE_CAMPAIGN_UUID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_PARTNER_UUID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  resetRateLimitStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetRateLimitStore();
});

describe("rate-limit", () => {
  it("hashes IP addresses with SHA-256 and never leaks raw IP", () => {
    const ip = "203.0.113.77";
    const hashA = hashIpForRateLimit(ip, "2026-12-27");
    const hashB = hashIpForRateLimit(ip, "2026-12-27");
    const hashOtherDay = hashIpForRateLimit(ip, "2026-12-28");

    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashOtherDay);
    expect(hashA).not.toContain(ip);
  });

  it("enforces sliding window limits, reports remaining/reset, and prunes >10k keys", () => {
    const start = 1_700_000_000_000;
    const first = checkSlidingWindowRateLimit("track:abc", 2, 60_000, start);
    const second = checkSlidingWindowRateLimit("track:abc", 2, 60_000, start + 1_000);
    const third = checkSlidingWindowRateLimit("track:abc", 2, 60_000, start + 2_000);

    expect(first).toEqual({ allowed: true, remaining: 1, resetAtMs: start + 60_000 });
    expect(second).toEqual({ allowed: true, remaining: 0, resetAtMs: start + 60_000 });
    expect(third).toEqual({ allowed: false, remaining: 0, resetAtMs: start + 60_000 });

    const partialReset = checkSlidingWindowRateLimit("track:abc", 2, 60_000, start + 60_500);
    expect(partialReset.allowed).toBe(true);
    expect(partialReset.remaining).toBe(0);

    const afterWindow = checkSlidingWindowRateLimit("track:abc", 2, 60_000, start + 121_000);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(1);

    // Populate >10,000 expired keys then verify bounded pruning works cleanly
    for (let i = 0; i < 10_005; i += 1) {
      checkSlidingWindowRateLimit(`stale:${i}`, 5, 1_000, start);
    }
    const freshAfterPrune = checkSlidingWindowRateLimit("fresh:key", 5, 1_000, start + 10_000);
    expect(freshAfterPrune.allowed).toBe(true);
  });
});

describe("db-timeout", () => {
  it("resolves fast promises and throws TimeoutError on slow promises", async () => {
    const ok = await withTimeout(Promise.resolve("done"), 100);
    expect(ok).toBe("done");

    const hanging = new Promise<string>(() => {
      // intentionally unresolved
    });
    await expect(withTimeout(hanging, 20)).rejects.toBeInstanceOf(TimeoutError);
  });
});

describe("GET /api/v1/placements", () => {
  it("returns 200 degraded payload with s-maxage=15 when db is null", async () => {
    const res = await handleGetPlacements(
      new Request("https://64places.bd/api/v1/placements?district=comilla&lang=en"),
      { getDb: () => null },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=15, stale-while-revalidate=60");

    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      degraded: true,
      districtSlug: "comilla",
      placements: {
        "stay-slot": [],
        "food-slot": [],
        "shop-slot": [],
        "hero-banner": [],
      },
      overrides: [],
      monetization: DEFAULT_MONETIZATION_PUBLIC_CONFIG,
    });
    expect(PublicPlacementsResponseSchema.safeParse(body).success).toBe(true);
  });

  it("gracefully degrades to 200 when DB query times out", async () => {
    const fakeDb = {} as DbLike;
    const res = await handleGetPlacements(
      new Request("https://64places.bd/api/v1/placements?district=comilla&lang=bn"),
      {
        getDb: () => fakeDb,
        getPublicPlacements: () =>
          new Promise(() => {
            // never resolves
          }),
        timeoutMs: 15,
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=15, stale-while-revalidate=60");
    const body = (await res.json()) as { ok: boolean; degraded: boolean; districtSlug: string };
    expect(body.ok).toBe(true);
    expect(body.degraded).toBe(true);
    expect(body.districtSlug).toBe("comilla");
  });

  it("returns 200 healthy payload with s-maxage=60 when DB succeeds", async () => {
    const fakeDb = {} as DbLike;
    const healthyPayload: PublicPlacementsResponse = {
      ok: true,
      degraded: false,
      districtSlug: "comilla",
      placements: {
        "stay-slot": [
          {
            campaignId: SAMPLE_CAMPAIGN_UUID,
            partnerId: SAMPLE_PARTNER_UUID,
            slot: "stay-slot",
            category: "hotel",
            name: { en: "Comilla Heritage Inn", bn: "কুমিল্লা হেরিটেজ ইন" },
            tagline: { en: "Quiet stay near Shalban", bn: "শালবন বিহারের কাছে" },
            address: { en: "Kotbari Road, Comilla", bn: "কোটবাড়ি রোড, কুমিল্লা" },
            priceRangeBdt: "BDT 2,500 - 4,000",
            phone: "+8801711000000",
            whatsapp: null,
            mapsUrl: "https://maps.google.com/?q=comilla",
            websiteUrl: null,
            imageUrl: null,
            verified: true,
            disclosure: { en: "Featured Partner", bn: "প্রচারিত অংশীদার" },
          },
        ],
        "food-slot": [],
        "shop-slot": [],
        "hero-banner": [],
      },
      overrides: [],
      monetization: {
        ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
        seasonalSpotlight: {
          ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.seasonalSpotlight,
          featuredDistrictSlugs: [],
        },
      },
    };

    const res = await handleGetPlacements(
      new Request("https://64places.bd/api/v1/placements?district=comilla&lang=en"),
      {
        getDb: () => fakeDb,
        getPublicPlacements: async () => healthyPayload,
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
    const body = await res.json();
    expect(body).toEqual(healthyPayload);
    expect(PublicPlacementsResponseSchema.safeParse(body).success).toBe(true);
  });

  it("returns 400 for invalid or missing district slug", async () => {
    const invalidRes = await handleGetPlacements(
      new Request("https://64places.bd/api/v1/placements?district=invalid-slug"),
    );
    expect(invalidRes.status).toBe(400);
    const invalidBody = (await invalidRes.json()) as { ok: boolean; error: string };
    expect(invalidBody.ok).toBe(false);
    expect(typeof invalidBody.error).toBe("string");

    const missingRes = await handleGetPlacements(
      new Request("https://64places.bd/api/v1/placements"),
    );
    expect(missingRes.status).toBe(400);
  });
});

describe("POST /api/v1/track", () => {
  it("returns 400 for malformed JSON, oversized body, or invalid kind", async () => {
    const malformedRes = await handleTrackPost(
      new Request("https://64places.bd/api/v1/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      }),
    );
    expect(malformedRes.status).toBe(400);
    expect(malformedRes.headers.get("Cache-Control")).toBe("no-store");
    expect(malformedRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const invalidKindRes = await handleTrackPost(
      new Request("https://64places.bd/api/v1/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: SAMPLE_CAMPAIGN_UUID, kind: "hover" }),
      }),
    );
    expect(invalidKindRes.status).toBe(400);

    const oversizedRes = await handleTrackPost(
      new Request("https://64places.bd/api/v1/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: SAMPLE_CAMPAIGN_UUID,
          kind: "click",
          pad: "x".repeat(5000),
        }),
      }),
    );
    expect(oversizedRes.status).toBe(400);
  });

  it("returns 202 for valid UUID + click, sets no-store/noindex, and ignores DB FK errors", async () => {
    const recordSpy = vi.fn(async () => undefined);
    const fakeDb = {} as DbLike;

    const okRes = await handleTrackPost(
      new Request("https://64places.bd/api/v1/track", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.10",
        },
        body: JSON.stringify({ campaignId: SAMPLE_CAMPAIGN_UUID, kind: "click" }),
      }),
      {
        getDb: () => fakeDb,
        recordPlacementEvent: recordSpy,
      },
    );

    expect(okRes.status).toBe(202);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    expect(okRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(okRes.headers.get("Set-Cookie")).toBeNull();
    expect(await okRes.json()).toEqual({ ok: true });
    expect(recordSpy).toHaveBeenCalledWith(fakeDb, SAMPLE_CAMPAIGN_UUID, "click");

    // FK error from missing campaign must fail open cleanly with 202
    const fkErrorRes = await handleTrackPost(
      new Request("https://64places.bd/api/v1/track", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.11",
        },
        body: JSON.stringify({ campaignId: SAMPLE_CAMPAIGN_UUID, kind: "impression" }),
      }),
      {
        getDb: () => fakeDb,
        recordPlacementEvent: async () => {
          throw new Error('insert violates foreign key constraint "placement_events_daily_fk"');
        },
      },
    );
    expect(fkErrorRes.status).toBe(202);
    expect(await fkErrorRes.json()).toEqual({ ok: true });
  });

  it("returns 429 with Retry-After when sliding window rate limit is exceeded", async () => {
    const statuses: number[] = [];
    let lastRetryAfter: string | null = null;
    for (let i = 0; i < 61; i += 1) {
      const res = await handleTrackPost(
        new Request("https://64places.bd/api/v1/track", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "198.51.100.99",
          },
          body: JSON.stringify({ campaignId: SAMPLE_CAMPAIGN_UUID, kind: "click" }),
        }),
        { getDb: () => null, nowMs: 1_700_000_000_000 + i * 100 },
      );
      statuses.push(res.status);
      lastRetryAfter = res.headers.get("Retry-After");
    }

    expect(statuses.slice(0, 60)).toEqual(Array(60).fill(202));
    expect(statuses[60]).toBe(429);
    expect(Number(lastRetryAfter)).toBeGreaterThanOrEqual(1);
  });
});

describe("SSR parity: /api/report, /api/contact, /api/live", () => {
  const validReportBody = {
    topic: "outdated",
    district: "sylhet",
    route: "dhaka-to-sylhet-train",
    name: "Tariq Hasan",
    email: "tariq@example.com",
    message: "Parabat Express fare increased by BDT 40 in December.",
    website: "",
  };

  it("persists valid report into autonomousProposals and fails open if DB throws", async () => {
    const valuesSpy = vi.fn(async () => undefined);
    const insertSpy = vi.fn(() => ({ values: valuesSpy }));
    const mockDb = { insert: insertSpy } as unknown as DbLike;

    const okRes = await handleReportPost(
      new Request("https://64places.bd/api/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "203.0.113.5",
        },
        body: JSON.stringify(validReportBody),
      }),
      { getDb: () => mockDb },
    );

    expect(okRes.status).toBe(201);
    const okJson = (await okRes.json()) as { ok: boolean; kind: string; stored: boolean };
    expect(okJson.ok).toBe(true);
    expect(okJson.kind).toBe("report");
    expect(okJson.stored).toBe(true);
    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(valuesSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "user_report",
        districtSlug: "sylhet",
        entityRef: "dhaka-to-sylhet-train",
        severity: "medium",
        status: "open",
      }),
    );

    // DB outage fails open with 201 and stored: false
    const failingDb = {
      insert: () => ({
        values: async () => {
          throw new Error("Neon connection failed");
        },
      }),
    } as unknown as DbLike;

    const failOpenRes = await handleReportPost(
      new Request("https://64places.bd/api/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "203.0.113.6",
        },
        body: JSON.stringify(validReportBody),
      }),
      { getDb: () => failingDb },
    );

    expect(failOpenRes.status).toBe(201);
    const failOpenJson = (await failOpenRes.json()) as {
      ok: boolean;
      kind: string;
      stored: boolean;
    };
    expect(failOpenJson.ok).toBe(true);
    expect(failOpenJson.kind).toBe("report");
    expect(failOpenJson.stored).toBe(false);
  });

  it("handles /api/contact POST validation and /api/live GET parity", async () => {
    const contactRes = await handleContactPost(
      new Request("https://64places.bd/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: "general",
          name: "Amina Rahman",
          email: "amina@example.com",
          message: "Best season to visit Ratargul Swamp Forest?",
        }),
      }),
    );
    expect(contactRes.status).toBe(201);
    const contactJson = (await contactRes.json()) as { ok: boolean; kind: string };
    expect(contactJson.ok).toBe(true);
    expect(contactJson.kind).toBe("contact");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("open-meteo.com")) {
          return new Response(
            JSON.stringify({ current: { temperature_2m: 28.5, weather_code: 1 } }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        return new Response(JSON.stringify({ rates: { USD: 0.0083, EUR: 0.0076, GBP: 0.0065 } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const liveRes = await handleLiveRequest(
      new Request("https://64places.bd/api/live?district=sylhet"),
    );
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as { available: boolean; district: string };
    expect(liveJson.available).toBe(true);
    expect(liveJson.district).toBe("sylhet");

    const invalidLiveRes = await handleLiveRequest(
      new Request("https://64places.bd/api/live?district=../bad"),
    );
    expect(invalidLiveRes.status).toBe(400);
  });
});
