import type {
  AutonomousProposalRow,
  BoostCampaignRow,
  CronRunRow,
  DbLike,
  DistrictLiveOverrideRow,
  MonetizationSettingRow,
  PartnerRow,
} from "@64places/db";
import {
  getSeasonalDistrictsForMonth,
  listOpenProposalsForAiRefresh,
  listProposals,
  upsertOpenProposal,
} from "@64places/db";
import type { DistrictBundle } from "@64places/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalJsonContentSource } from "../../../lib/content/local-source.js";
import {
  checkUrlHealth,
  executeFreshnessCheck,
  runWithConcurrency,
} from "../../../lib/freshness-worker.js";
import { handleCronAiRefresh } from "./ai-refresh.js";
import { handleCronFreshness } from "./freshness.js";

const SAMPLE_NOW = new Date("2026-12-27T18:05:00.000Z"); // 2026-12-28 00:05 BD (UTC+6) -> month 12
const MONSOON_NOW = new Date("2026-08-15T12:00:00.000Z"); // month 8
const CRON_SECRET = "super-secret-cron-token-2026";

const PARTNER_ID_OK = "11111111-1111-4111-8111-111111111111";
const PARTNER_ID_BROKEN = "11111111-1111-4111-8111-111111111112";
const PACKAGE_ID = "22222222-2222-4222-8222-222222222222";

interface MockStore {
  autonomous_proposals: AutonomousProposalRow[];
  boost_campaigns: BoostCampaignRow[];
  partners: PartnerRow[];
  monetization_settings: MonetizationSettingRow[];
  district_live_overrides: DistrictLiveOverrideRow[];
  cron_runs: CronRunRow[];
}

function resolveTableName(table: unknown): keyof MockStore {
  if (table && typeof table === "object") {
    for (const sym of Object.getOwnPropertySymbols(table)) {
      const val = (table as Record<symbol, unknown>)[sym];
      if (
        val === "autonomous_proposals" ||
        val === "boost_campaigns" ||
        val === "partners" ||
        val === "monetization_settings" ||
        val === "district_live_overrides" ||
        val === "cron_runs"
      ) {
        return val;
      }
    }
    const name = (table as { _: { name?: string } })._?.name;
    if (
      name === "autonomous_proposals" ||
      name === "boost_campaigns" ||
      name === "partners" ||
      name === "monetization_settings" ||
      name === "district_live_overrides" ||
      name === "cron_runs"
    ) {
      return name;
    }
  }
  throw new Error(`Unexpected mock table: ${String(table)}`);
}

type Condition =
  | { kind: "and"; conditions: Condition[] }
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "isNull"; column: string }
  | { kind: "isNotNull"; column: string }
  | { kind: "inArray"; column: string; values: unknown[] };

function toCamel(colName: string): string {
  return colName.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function extractCondition(expr: unknown): Condition | null {
  if (!expr || typeof expr !== "object") {
    return null;
  }
  const chunks = (expr as { queryChunks?: unknown[] }).queryChunks;
  if (!Array.isArray(chunks)) {
    return null;
  }

  if (
    chunks.length === 3 &&
    chunks[1] &&
    typeof chunks[1] === "object" &&
    Array.isArray((chunks[1] as { queryChunks?: unknown[] }).queryChunks)
  ) {
    return extractCondition(chunks[1]);
  }

  const nestedSqls = chunks.filter(
    (c) =>
      c && typeof c === "object" && Array.isArray((c as { queryChunks?: unknown[] }).queryChunks),
  );
  if (
    nestedSqls.length > 0 &&
    chunks.some(
      (c) =>
        c &&
        typeof c === "object" &&
        "value" in c &&
        Array.isArray((c as { value?: unknown[] }).value) &&
        (c as { value: unknown[] }).value.some((v) => typeof v === "string" && v.includes(" and ")),
    )
  ) {
    const conditions: Condition[] = [];
    for (const nested of nestedSqls) {
      const parsed = extractCondition(nested);
      if (parsed) {
        conditions.push(parsed);
      }
    }
    return { kind: "and", conditions };
  }

  let colName: string | null = null;
  let paramVal: unknown = undefined;
  let hasParam = false;
  let inArrayVals: unknown[] | null = null;
  const operators: string[] = [];

  for (const chunk of chunks) {
    if (!chunk || typeof chunk !== "object") {
      continue;
    }
    if (Array.isArray(chunk)) {
      inArrayVals = chunk.map((item) =>
        item && typeof item === "object" && "value" in item
          ? (item as { value: unknown }).value
          : item,
      );
    } else if (
      "name" in chunk &&
      "table" in chunk &&
      typeof (chunk as { name?: unknown }).name === "string"
    ) {
      colName = (chunk as { name: string }).name;
    } else if ("value" in chunk && "encoder" in chunk) {
      paramVal = (chunk as { value: unknown }).value;
      hasParam = true;
    } else if ("value" in chunk && Array.isArray((chunk as { value?: unknown[] }).value)) {
      for (const s of (chunk as { value: unknown[] }).value) {
        if (typeof s === "string") {
          operators.push(s);
        }
      }
    }
  }

  if (!colName) {
    return null;
  }
  const column = toCamel(colName);
  const opText = operators.join(" ").toLowerCase();

  if (opText.includes("is not null")) {
    return { kind: "isNotNull", column };
  }
  if (opText.includes("is null")) {
    return { kind: "isNull", column };
  }
  if (opText.includes(" in ") && inArrayVals) {
    return { kind: "inArray", column, values: inArrayVals };
  }
  if (opText.includes("=") && hasParam) {
    return { kind: "eq", column, value: paramVal };
  }

  return null;
}

function matchesCondition(row: Record<string, unknown>, cond: Condition | null): boolean {
  if (!cond) {
    return true;
  }
  switch (cond.kind) {
    case "and":
      return cond.conditions.every((c) => matchesCondition(row, c));
    case "eq":
      return row[cond.column] === cond.value;
    case "isNull":
      return row[cond.column] === null || row[cond.column] === undefined;
    case "isNotNull":
      return row[cond.column] !== null && row[cond.column] !== undefined;
    case "inArray":
      return cond.values.includes(row[cond.column]);
  }
}

function createMockDb(initial: Partial<MockStore> = {}) {
  const store: MockStore = {
    autonomous_proposals: [...(initial.autonomous_proposals ?? [])],
    boost_campaigns: [...(initial.boost_campaigns ?? [])],
    partners: [...(initial.partners ?? [])],
    monetization_settings: [...(initial.monetization_settings ?? [])],
    district_live_overrides: [...(initial.district_live_overrides ?? [])],
    cron_runs: [...(initial.cron_runs ?? [])],
  };

  let seq = 1;
  const nextId = () => `cccccccc-cccc-4ccc-8ccc-${String(seq++).padStart(12, "0")}`;

  const api = {
    select() {
      let tableName: keyof MockStore | null = null;
      let whereExpr: unknown = null;
      let limitCount: number | null = null;
      const chain = {
        from(table: unknown) {
          tableName = resolveTableName(table);
          return chain;
        },
        where(expr: unknown) {
          whereExpr = expr;
          return chain;
        },
        orderBy() {
          return chain;
        },
        limit(n: number) {
          limitCount = n;
          return chain;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          const cond = extractCondition(whereExpr);
          let rows = tableName
            ? store[tableName].filter((r) => matchesCondition(r as Record<string, unknown>, cond))
            : [];
          if (limitCount !== null) {
            rows = rows.slice(0, limitCount);
          }
          return Promise.resolve([...rows]).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    insert(table: unknown) {
      const tableName = resolveTableName(table);
      let vals: Record<string, unknown>[] = [];
      const apply = () => {
        const inserted: Record<string, unknown>[] = [];
        for (const raw of vals) {
          const row = {
            ...(tableName === "monetization_settings"
              ? {}
              : { id: raw.id ?? nextId(), createdAt: raw.createdAt ?? SAMPLE_NOW }),
            ...raw,
          };
          store[tableName].push(row as never);
          inserted.push(row);
        }
        return inserted;
      };
      const chain = {
        values(input: Record<string, unknown> | Record<string, unknown>[]) {
          vals = Array.isArray(input) ? input : [input];
          return chain;
        },
        returning() {
          return Promise.resolve().then(apply);
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve().then(apply).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    update(table: unknown) {
      const tableName = resolveTableName(table);
      let patch: Record<string, unknown> = {};
      let whereExpr: unknown = null;
      const apply = () => {
        const cond = extractCondition(whereExpr);
        const updated: Record<string, unknown>[] = [];
        for (const row of store[tableName]) {
          if (matchesCondition(row as Record<string, unknown>, cond)) {
            Object.assign(row, patch);
            updated.push(row as Record<string, unknown>);
          }
        }
        return updated;
      };
      const chain = {
        set(values: Record<string, unknown>) {
          patch = values;
          return chain;
        },
        where(expr: unknown) {
          whereExpr = expr;
          return chain;
        },
        returning() {
          return Promise.resolve().then(apply);
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve().then(apply).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
  } as unknown as DbLike;

  return Object.assign(api, { store });
}

function makePartner(id: string, overrides: Partial<PartnerRow> = {}): PartnerRow {
  return {
    id,
    districtSlug: "coxs-bazar",
    category: "hotel",
    nameEn: "Sea Crown Resort",
    nameBn: "সী ক্রাউন রিসোর্ট",
    taglineEn: "Beachside stay",
    taglineBn: "সৈকত সংলগ্ন রিসোর্ট",
    addressEn: "Marine Drive",
    addressBn: "মেরিন ড্রাইভ",
    priceRangeBdt: "৳3,500 - ৳7,000",
    phone: "+8801711000000",
    whatsapp: null,
    mapsUrl: null,
    websiteUrl: "https://seacrown.example.com",
    imageUrl: null,
    ownerName: "Karim",
    ownerEmail: "karim@example.com",
    ownerPhone: "+8801711000000",
    verified: true,
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
    ...overrides,
  };
}

function makeCampaign(
  id: string,
  partnerId: string,
  overrides: Partial<BoostCampaignRow> = {},
): BoostCampaignRow {
  return {
    id,
    trackingCode: `64P-2026-${id.slice(-6).toUpperCase()}`,
    partnerId,
    packageId: PACKAGE_ID,
    districtSlug: "coxs-bazar",
    slot: "stay-slot",
    priorityWeight: 100,
    status: "active",
    rejectionReason: null,
    startsAt: new Date(SAMPLE_NOW.getTime() - 5 * 86_400_000),
    endsAt: new Date(SAMPLE_NOW.getTime() + 25 * 86_400_000),
    reminder7dSentAt: null,
    reminder1dSentAt: null,
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
    ...overrides,
  };
}

function makeMinimalBundle(
  slug: string,
  options: {
    tier?: "flagship" | "preview";
    division?:
      | "dhaka"
      | "chattogram"
      | "sylhet"
      | "barishal"
      | "khulna"
      | "rajshahi"
      | "rangpur"
      | "mymensingh";
    bestMonths?: number[];
    lastVerified?: string;
  } = {},
): DistrictBundle {
  const lastVerified = options.lastVerified ?? "2026-12-01";
  return {
    district: {
      slug,
      name: { en: slug, bn: slug },
      division: options.division ?? "dhaka",
      tier: options.tier ?? "preview",
      knownFor: [{ en: "Heritage", bn: "ঐতিহ্য" }],
      distanceFromDhakaKm: 120,
      bestMonths: options.bestMonths ?? [11, 12, 1],
      updatedAt: "2026-12-01",
      searchAliases: [slug],
    },
    places: [],
    foods: [],
    products: [],
    routes: [
      {
        id: `${slug}-dhaka-bus`,
        districtSlug: slug,
        origin: "dhaka",
        summaryMode: "bus",
        easiestBadge: true,
        totalDistanceKm: 120,
        totalDurationMin: { min: 180, max: 240 },
        totalFareBdt: { min: 300, max: 500 },
        bookingLinks: [],
        legs: [
          {
            mode: "bus",
            fromHub: { en: "Dhaka", bn: "ঢাকা" },
            toHub: { en: slug, bn: slug },
            operators: [],
            durationMin: { min: 180, max: 240 },
            fareBdt: { min: 300, max: 500 },
          },
        ],
        lastVerified,
        searchAliases: ["bus"],
      },
    ],
    stays: [],
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Cron endpoint auth & method guards (/api/cron/freshness & /api/cron/ai-refresh)", () => {
  it("returns 401 when Authorization header is missing, wrong, or CRON_SECRET is unset", async () => {
    const db = createMockDb();
    const unauthFreshness = await handleCronFreshness(
      new Request("https://64places.bd/api/cron/freshness", { method: "GET" }),
      { cronSecret: CRON_SECRET, getDb: () => db },
    );
    expect(unauthFreshness.status).toBe(401);
    expect(unauthFreshness.headers.get("Cache-Control")).toBe("no-store");
    expect(unauthFreshness.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");

    const unsetSecretAi = await handleCronAiRefresh(
      new Request("https://64places.bd/api/cron/ai-refresh", {
        method: "POST",
        headers: { Authorization: "Bearer anything" },
      }),
      { cronSecret: "", getDb: () => db },
    );
    expect(unsetSecretAi.status).toBe(401);

    const wrongSecretAi = await handleCronAiRefresh(
      new Request("https://64places.bd/api/cron/ai-refresh", {
        method: "GET",
        headers: { Authorization: "Bearer wrong-token" },
      }),
      { cronSecret: CRON_SECRET, getDb: () => db },
    );
    expect(wrongSecretAi.status).toBe(401);
  });

  it("returns 405 on unsupported methods and 503 when DB is unavailable", async () => {
    const delFreshness = await handleCronFreshness(
      new Request("https://64places.bd/api/cron/freshness", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      }),
      { cronSecret: CRON_SECRET, getDb: () => createMockDb() },
    );
    expect(delFreshness.status).toBe(405);
    expect(delFreshness.headers.get("Allow")).toBe("GET, POST");

    const noDbAi = await handleCronAiRefresh(
      new Request("https://64places.bd/api/cron/ai-refresh", {
        method: "POST",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      }),
      { cronSecret: CRON_SECRET, getDb: () => null },
    );
    expect(noDbAi.status).toBe(503);
    expect(await noDbAi.json()).toMatchObject({ ok: false, code: "DB_UNAVAILABLE" });
  });
});

describe("checkUrlHealth & runWithConcurrency (Review Focus #3)", () => {
  it("aborts a hung request cleanly at timeout without throwing unhandled rejections", async () => {
    const hungSignalAwareFetch = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    });

    const result1 = await checkUrlHealth(
      "https://hung-hotel.example.com",
      50,
      hungSignalAwareFetch as unknown as typeof fetch,
    );
    expect(result1.ok).toBe(false);
    expect(result1.error).toBeDefined();
    expect(hungSignalAwareFetch).toHaveBeenCalledTimes(1);

    // Even if a broken fetch ignores AbortSignal, timeout guard must still resolve cleanly
    const hungIgnoreSignalFetch = vi.fn(() => new Promise<Response>(() => {}));
    const result2 = await checkUrlHealth(
      "https://never-resolves.example.com",
      50,
      hungIgnoreSignalFetch as unknown as typeof fetch,
    );
    expect(result2.ok).toBe(false);
    expect(result2.error).toContain("50ms");
  });

  it("rejects non-HTTPS URLs, localhost, and private/metadata IPs for SSRF protection", async () => {
    const fetchMock = vi.fn();
    const blockedUrls = [
      "http://example.com",
      "http://127.0.0.1:8080/health",
      "https://127.0.0.1/admin",
      "https://10.0.0.12/internal",
      "https://169.254.169.254/latest/meta-data/",
      "https://192.168.1.50/",
      "https://172.16.0.10/",
      "https://[::1]/",
      "https://localhost/api",
      "https://localhost./health",
      "https://foo.localhost./",
      "https://metadata.google.internal./",
      "https://printer.local./",
      "not-a-valid-url",
    ];

    for (const url of blockedUrls) {
      const res = await checkUrlHealth(url, 200, fetchMock as unknown as typeof fetch);
      expect(res.ok, `Expected ${url} to be blocked`).toBe(false);
      expect(res.error).toBeTruthy();
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks SSRF redirects to private/http targets without issuing a follow-up request and caps redirect hops", async () => {
    const ssrfRedirectFetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );

    const blockedRes = await checkUrlHealth(
      "https://partner.example/",
      1000,
      ssrfRedirectFetch as unknown as typeof fetch,
    );
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.status).toBe(302);
    expect(ssrfRedirectFetch).toHaveBeenCalledTimes(1);
    expect(ssrfRedirectFetch.mock.calls[0]?.[1]?.redirect).toBe("manual");

    const safeRedirectFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 301,
          headers: { Location: "https://partner.example/landing" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    const okRes = await checkUrlHealth(
      "https://partner.example/",
      1000,
      safeRedirectFetch as unknown as typeof fetch,
    );
    expect(okRes).toEqual({ ok: true, status: 200 });
    expect(safeRedirectFetch).toHaveBeenCalledTimes(2);

    const loopFetch = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "https://partner.example/next" },
        }),
    );
    const loopRes = await checkUrlHealth(
      "https://partner.example/",
      1000,
      loopFetch as unknown as typeof fetch,
    );
    expect(loopRes.ok).toBe(false);
    expect(loopFetch.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it("falls back to GET when HEAD returns 405 and returns ok for 200", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const res = await checkUrlHealth(
      "https://partner.example.com",
      1000,
      fetchMock as unknown as typeof fetch,
    );
    expect(res).toEqual({ ok: true, status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("HEAD");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("GET");
  });

  it("enforces bounded concurrency cap in runWithConcurrency", async () => {
    let active = 0;
    let peak = 0;
    const items = Array.from({ length: 14 }, (_, i) => i);

    const out = await runWithConcurrency(items, 5, async (item) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return item * 2;
    });

    expect(peak).toBeLessThanOrEqual(5);
    expect(peak).toBeGreaterThan(1);
    expect(out).toEqual(items.map((n) => n * 2));
  });
});

describe("getSeasonalDistrictsForMonth & deduplicated upsertOpenProposal", () => {
  it("selects winter destinations for month 12 and monsoon/haor destinations for month 8 from real 64-district bundles", async () => {
    const source = new LocalJsonContentSource();
    const districts = await source.listDistricts();
    const bundles = (
      await Promise.all(districts.map((d) => source.getDistrictBundle(d.slug)))
    ).filter((b): b is DistrictBundle => b !== null);

    const decSlugs = getSeasonalDistrictsForMonth(bundles, 12, 8);
    expect(decSlugs).toHaveLength(8);
    expect(decSlugs).toContain("coxs-bazar");
    expect(decSlugs).toContain("bandarban");
    expect(decSlugs).toContain("sylhet");

    const augSlugs = getSeasonalDistrictsForMonth(bundles, 8, 8);
    expect(augSlugs.length).toBeGreaterThanOrEqual(5);
    expect(augSlugs.length).toBeLessThanOrEqual(8);
    expect(augSlugs).toContain("sylhet");
    expect(augSlugs).toContain("sunamganj");
    expect(augSlugs).toContain("kishoreganj");
    expect(augSlugs).toContain("barishal");
  });

  it("deduplicates open proposals on repeated upsertOpenProposal calls and orders listProposals", async () => {
    const db = createMockDb();

    const first = await upsertOpenProposal(db, {
      source: "freshness_cron",
      districtSlug: "coxs-bazar",
      entityRef: "route:coxs-bazar-dhaka-bus",
      severity: "medium",
      title: "Stale route",
      summary: "First summary",
      proposedPayloadJson: { daysOld: 95 },
    });
    expect(first.created).toBe(true);

    const second = await upsertOpenProposal(db, {
      source: "freshness_cron",
      districtSlug: "coxs-bazar",
      entityRef: "route:coxs-bazar-dhaka-bus",
      severity: "high",
      title: "Stale route updated",
      summary: "Updated summary",
      proposedPayloadJson: { daysOld: 120 },
    });
    expect(second.created).toBe(false);
    expect(second.id).toBe(first.id);
    expect(db.store.autonomous_proposals).toHaveLength(1);
    expect(db.store.autonomous_proposals[0]?.severity).toBe("high");
    expect(db.store.autonomous_proposals[0]?.title).toBe("Stale route updated");

    await upsertOpenProposal(db, {
      source: "link_checker",
      districtSlug: "sylhet",
      entityRef: "partner:p-1",
      severity: "low",
      title: "Low severity",
      summary: "Low summary",
    });

    const listed = await listProposals(db, "open");
    expect(listed).toHaveLength(2);
    expect(listed[0]?.severity).toBe("high");
  });
});

describe("executeFreshnessCheck & /api/cron/freshness", () => {
  it("flags stale routes without duplicating across two runs, checks active partner URLs, rotates seasonal spotlight, and logs cron_runs", async () => {
    const db = createMockDb({
      partners: [
        makePartner(PARTNER_ID_OK, { websiteUrl: "https://healthy.example.com" }),
        makePartner(PARTNER_ID_BROKEN, {
          districtSlug: "sylhet",
          nameEn: "Broken Hotel",
          websiteUrl: "https://broken.example.com",
        }),
      ],
      boost_campaigns: [
        makeCampaign("aaaaaaaa-aaaa-4aaa-8aaa-000000000001", PARTNER_ID_OK, {
          startsAt: new Date("2026-01-01T00:00:00.000Z"),
          endsAt: new Date("2027-06-01T00:00:00.000Z"),
        }),
        makeCampaign("aaaaaaaa-aaaa-4aaa-8aaa-000000000002", PARTNER_ID_BROKEN, {
          districtSlug: "sylhet",
          startsAt: new Date("2026-01-01T00:00:00.000Z"),
          endsAt: new Date("2027-06-01T00:00:00.000Z"),
        }),
      ],
    });

    const bundles = [
      makeMinimalBundle("coxs-bazar", {
        tier: "flagship",
        division: "chattogram",
        bestMonths: [11, 12, 1],
        lastVerified: "2026-01-01", // stale (> 90 days before 2026-12-27)
      }),
      makeMinimalBundle("sunamganj", {
        tier: "preview",
        division: "sylhet",
        bestMonths: [7, 8, 9],
        lastVerified: "2026-12-15", // fresh
      }),
    ];

    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("https://healthy.example.com")) {
        return new Response(null, { status: 200 });
      }
      return new Response(null, { status: 503 });
    });

    const res1 = await handleCronFreshness(
      new Request("https://64places.bd/api/cron/freshness", {
        method: "POST",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      }),
      {
        cronSecret: CRON_SECRET,
        getDb: () => db,
        now: SAMPLE_NOW,
        loadBundles: async () => bundles,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as Record<string, unknown>;
    expect(body1).toMatchObject({
      ok: true,
      job: "freshness",
      scannedDistricts: 2,
      staleRoutesFound: 1,
      linksChecked: 2,
      brokenLinksFound: 1,
      seasonalRotated: true,
    });

    expect(db.store.autonomous_proposals).toHaveLength(2);
    expect(db.store.monetization_settings).toHaveLength(1);
    expect(db.store.monetization_settings[0]?.key).toBe("seasonal_spotlight");
    expect(db.store.monetization_settings[0]?.valueJson).toMatchObject({
      month: 12,
      featuredDistrictSlugs: ["coxs-bazar"],
      autoRotate: true,
    });
    expect(db.store.cron_runs).toHaveLength(1);
    expect(db.store.cron_runs[0]).toMatchObject({
      jobName: "freshness",
      status: "success",
    });

    // Immediate second run must NOT duplicate the open stale-route or broken-link proposals
    const res2 = await executeFreshnessCheck(db, {
      now: MONSOON_NOW,
      triggerSource: "github_actions",
      loadBundles: async () => bundles,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(res2.staleRoutesFound).toBe(1);
    expect(res2.brokenLinksFound).toBe(1);
    expect(db.store.autonomous_proposals).toHaveLength(2);
    expect(db.store.monetization_settings[0]?.valueJson).toMatchObject({
      month: 8,
      featuredDistrictSlugs: ["sunamganj"],
      autoRotate: true,
    });
  });

  it("respects autoRotate: false on seasonal_spotlight without overwriting admin selection", async () => {
    const db = createMockDb({
      monetization_settings: [
        {
          key: "seasonal_spotlight",
          valueJson: {
            month: 12,
            featuredDistrictSlugs: ["bandarban"],
            autoRotate: false,
          },
          updatedBy: null,
          updatedAt: SAMPLE_NOW,
        },
      ],
    });

    const bundles = [
      makeMinimalBundle("coxs-bazar", {
        tier: "flagship",
        bestMonths: [12],
        lastVerified: "2026-12-20",
      }),
    ];

    const result = await executeFreshnessCheck(db, {
      now: SAMPLE_NOW,
      loadBundles: async () => bundles,
    });

    expect(result.seasonalRotated).toBe(false);
    expect(db.store.monetization_settings[0]?.valueJson).toMatchObject({
      month: 12,
      featuredDistrictSlugs: ["bandarban"],
      autoRotate: false,
    });
  });
});

describe("/api/cron/ai-refresh (Review Focus #4)", () => {
  it("skips cleanly with 200 GEMINI_API_KEY_NOT_SET and zero network calls when unset", async () => {
    const db = createMockDb();
    const fetchMock = vi.fn();

    const res = await handleCronAiRefresh(
      new Request("https://64places.bd/api/cron/ai-refresh", {
        method: "GET",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      }),
      {
        cronSecret: CRON_SECRET,
        geminiApiKey: "",
        getDb: () => db,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      job: "ai-refresh",
      skipped: true,
      reason: "GEMINI_API_KEY_NOT_SET",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.store.cron_runs).toHaveLength(1);
    expect(db.store.cron_runs[0]).toMatchObject({
      jobName: "ai-refresh",
      status: "success",
      metricsJson: { skipped: true, reason: "GEMINI_API_KEY_NOT_SET" },
    });
  });

  it("rejects malformed JSON and schema-invalid Gemini responses cleanly with cronRuns status='partial' and zero invalid proposals", async () => {
    const sourceProp1Id = "dddddddd-dddd-4ddd-8ddd-000000000001";
    const sourceProp2Id = "dddddddd-dddd-4ddd-8ddd-000000000002";
    const db = createMockDb({
      autonomous_proposals: [
        {
          id: sourceProp1Id,
          source: "user_report",
          districtSlug: "bandarban",
          entityRef: "report:1",
          severity: "high",
          title: "Permit rule changed",
          summary: "Visitors report new checkpost timings in Bandarban.",
          proposedPayloadJson: {},
          status: "open",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: SAMPLE_NOW,
        },
        {
          id: sourceProp2Id,
          source: "freshness_cron",
          districtSlug: "coxs-bazar",
          entityRef: "route:coxs-bazar-dhaka-bus",
          severity: "medium",
          title: "Stale bus fare",
          summary: "AC bus fare needs verification.",
          proposedPayloadJson: {},
          status: "open",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: SAMPLE_NOW,
        },
      ],
    });

    const fetchMock = vi
      .fn()
      // First ticket: malformed non-JSON string
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "{not valid json!!!" }] } }],
          }),
          { status: 200 },
        ),
      )
      // Second ticket: valid JSON, but fails DistrictLiveOverrideInputSchema (invalid districtSlug + missing titleBn)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        districtSlug: "not-a-real-district",
                        overrideType: "fare_update",
                        titleEn: "Fare Update",
                        bodyEn: "Bus fare increased.",
                        severity: "info",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const res = await handleCronAiRefresh(
      new Request("https://64places.bd/api/cron/ai-refresh", {
        method: "POST",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      }),
      {
        cronSecret: CRON_SECRET,
        geminiApiKey: "fake-gemini-key",
        getDb: () => db,
        now: SAMPLE_NOW,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      ok: true,
      job: "ai-refresh",
      skipped: false,
      status: "partial",
      processedTickets: 2,
      draftsCreated: 0,
      invalidDrafts: 2,
      errors: 0,
    });

    // Zero ai_drafter rows inserted, zero district_live_overrides touched
    expect(db.store.autonomous_proposals.filter((p) => p.source === "ai_drafter")).toHaveLength(0);
    expect(db.store.district_live_overrides).toHaveLength(0);
    expect(db.store.cron_runs).toHaveLength(1);
    expect(db.store.cron_runs[0]).toMatchObject({
      jobName: "ai-refresh",
      status: "partial",
      metricsJson: {
        processedTickets: 2,
        draftsCreated: 0,
        invalidDrafts: 2,
        errors: 0,
      },
    });
  });

  it("queues valid DistrictLiveOverrideInputSchema drafts into autonomous_proposals without touching district_live_overrides and skips already-drafted tickets", async () => {
    const sourcePropId = "eeeeeeee-eeee-4eee-8eee-000000000001";
    const db = createMockDb({
      autonomous_proposals: [
        {
          id: sourcePropId,
          source: "user_report",
          districtSlug: "bandarban",
          entityRef: "report:2",
          severity: "high",
          title: "Keokradong permit update",
          summary: "Requires NID copy at Boga Lake checkpoint.",
          proposedPayloadJson: {},
          status: "open",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: SAMPLE_NOW,
        },
      ],
    });

    const validOverridePayload = {
      districtSlug: "bandarban",
      overrideType: "permit_alert",
      titleEn: "Bandarban Checkpoint NID Requirement",
      titleBn: "বান্দরবান চেকপোস্টে এনআইডি বাধ্যতামূলক",
      bodyEn: "Carry your original NID or passport for Ruma and Boga Lake checkpoints.",
      bodyBn: "রুমা ও বগালেক চেকপোস্টে মূল এনআইডি বা পাসপোর্ট সঙ্গে রাখুন।",
      severity: "warning",
      active: true,
      expiresAt: "2027-03-31",
    };

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(validOverridePayload) }] } }],
        }),
        { status: 200 },
      ),
    );

    const res = await handleCronAiRefresh(
      new Request("https://64places.bd/api/cron/ai-refresh", {
        method: "POST",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      }),
      {
        cronSecret: CRON_SECRET,
        geminiApiKey: "fake-gemini-key",
        getDb: () => db,
        now: SAMPLE_NOW,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      job: "ai-refresh",
      skipped: false,
      status: "success",
      processedTickets: 1,
      draftsCreated: 1,
      invalidDrafts: 0,
      errors: 0,
    });

    const drafts = db.store.autonomous_proposals.filter((p) => p.source === "ai_drafter");
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      source: "ai_drafter",
      districtSlug: "bandarban",
      entityRef: `ai-draft:${sourcePropId}`,
      status: "open",
      proposedPayloadJson: expect.objectContaining({
        districtSlug: "bandarban",
        overrideType: "permit_alert",
        titleEn: "Bandarban Checkpoint NID Requirement",
      }),
    });
    expect(db.store.district_live_overrides).toHaveLength(0);

    // Subsequent listOpenProposalsForAiRefresh must exclude already-drafted ticket
    const remaining = await listOpenProposalsForAiRefresh(db, 5);
    expect(remaining).toHaveLength(0);
  });
});
