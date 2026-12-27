import {
  hashSessionToken,
  listOpenUserReports,
  type AutonomousProposalRow,
  type DbLike,
  type DistrictLiveOverrideRow,
  type MonetizationSettingRow,
  type PricingPackageRow,
  type SafeAdminUser,
} from "@64places/db";
import { describe, expect, it } from "vitest";
import { handleAdminMonetizationGet, handleAdminMonetizationPut } from "./monetization.js";
import { handleAdminOverrideDelete, handleAdminOverridePatch } from "./overrides/[id].js";
import { handleAdminOverridesGet, handleAdminOverridesPost } from "./overrides/index.js";

const PACKAGE_ID = "33333333-3333-4333-8333-333333333333";
const OVERRIDE_ID = "44444444-4444-4444-8444-444444444444";
const UNKNOWN_ID = "99999999-9999-4999-8999-999999999999";
const PROPOSAL_ID = "88888888-8888-4888-8888-888888888888";
const ADMIN_FINANCE_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_MOD_ID = "66666666-6666-4666-8666-666666666666";
const ADMIN_SUPER_ID = "77777777-7777-4777-8777-777777777777";

const SAMPLE_NOW = new Date("2026-12-27T14:00:00Z");

function makeAdmin(role: SafeAdminUser["role"], id: string): SafeAdminUser {
  return {
    id,
    email: `${role}@64places.bd`,
    name: `${role} User`,
    role,
    sessionTokenHash: hashSessionToken(`token-${role}`),
    expiresAt: new Date("2027-01-10T00:00:00Z"),
  };
}

function makeValidSettings() {
  return {
    adsense: {
      enabled: true,
      publisherId: "ca-pub-1234567890123456",
      density: "balanced" as const,
      slotIds: { "district-inline": "1234567890" },
    },
    affiliates: {
      enabled: true,
      bookingAid: "1987654",
      agodaCid: "1928374",
      gozayaanRef: "64places-gz",
      sharetripRef: "64places-st",
      shohozRef: "64places-sh",
    },
    payments: {
      bkashNumber: "01711000000",
      bkashType: "merchant" as const,
      nagadNumber: "01811000000",
      nagadType: "personal" as const,
      sslcommerzEnabled: true,
      sslcommerzSandbox: false,
    },
    seasonalSpotlight: {
      month: 12,
      featuredDistrictSlugs: ["coxs-bazar", "bandarban"] as const,
      autoRotate: false,
    },
  };
}

interface MockStore {
  monetization_settings: MonetizationSettingRow[];
  pricing_packages: PricingPackageRow[];
  district_live_overrides: DistrictLiveOverrideRow[];
  autonomous_proposals: AutonomousProposalRow[];
  audit_logs: Array<{
    id: string;
    adminUserId: string | null;
    action: string;
    targetType: string;
    targetId: string;
    diffJson: Record<string, unknown>;
    ipHash: string;
    createdAt: Date;
  }>;
}

function resolveTableName(table: unknown): keyof MockStore {
  if (table && typeof table === "object") {
    for (const sym of Object.getOwnPropertySymbols(table)) {
      const val = (table as Record<symbol, unknown>)[sym];
      if (
        val === "monetization_settings" ||
        val === "pricing_packages" ||
        val === "district_live_overrides" ||
        val === "autonomous_proposals" ||
        val === "audit_logs"
      ) {
        return val;
      }
    }
    const name = (table as { _: { name?: string } })._?.name;
    if (
      name === "monetization_settings" ||
      name === "pricing_packages" ||
      name === "district_live_overrides" ||
      name === "autonomous_proposals" ||
      name === "audit_logs"
    ) {
      return name;
    }
  }
  throw new Error(`Unexpected mock table: ${String(table)}`);
}

type EqCondition = { kind: "eq"; column: string; value: unknown };
type AndCondition = { kind: "and"; conditions: Condition[] };
type Condition = EqCondition | AndCondition;

function extractConditions(expr: unknown): Condition | null {
  if (!expr || typeof expr !== "object") {
    return null;
  }
  const chunks = (expr as { queryChunks?: unknown[] }).queryChunks;
  if (!Array.isArray(chunks)) {
    return null;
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
        (c as { value: string[] }).value.some((v) => v.includes(" and ")),
    )
  ) {
    const conditions: Condition[] = [];
    for (const nested of nestedSqls) {
      const parsed = extractConditions(nested);
      if (parsed) {
        conditions.push(parsed);
      }
    }
    return { kind: "and", conditions };
  }

  let colName: string | null = null;
  let paramVal: unknown = undefined;
  let hasParam = false;
  let isEqOp = false;

  for (const chunk of chunks) {
    if (!chunk || typeof chunk !== "object") {
      continue;
    }
    if (
      "name" in chunk &&
      "table" in chunk &&
      typeof (chunk as { name?: unknown }).name === "string"
    ) {
      colName = (chunk as { name: string }).name;
    } else if ("value" in chunk && "encoder" in chunk) {
      paramVal = (chunk as { value: unknown }).value;
      hasParam = true;
    } else if ("value" in chunk && Array.isArray((chunk as { value?: unknown[] }).value)) {
      const strs = (chunk as { value: string[] }).value;
      if (strs.some((s) => s.includes("="))) {
        isEqOp = true;
      }
    }
  }

  if (isEqOp && colName && hasParam) {
    const camel = colName.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
    return { kind: "eq", column: camel, value: paramVal };
  }

  return null;
}

function matchesCondition(row: Record<string, unknown>, cond: Condition | null): boolean {
  if (!cond) {
    return true;
  }
  if (cond.kind === "and") {
    return cond.conditions.every((c) => matchesCondition(row, c));
  }
  return row[cond.column] === cond.value;
}

function createMockDb(initial: Partial<MockStore> = {}) {
  const store: MockStore = {
    monetization_settings: [...(initial.monetization_settings ?? [])],
    pricing_packages: [...(initial.pricing_packages ?? [])],
    district_live_overrides: [...(initial.district_live_overrides ?? [])],
    autonomous_proposals: [...(initial.autonomous_proposals ?? [])],
    audit_logs: [...(initial.audit_logs ?? [])],
  };

  let seq = 1;
  const nextId = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(seq++).padStart(12, "0")}`;

  const makeApi = (): DbLike => {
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
            const cond = extractConditions(whereExpr);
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
        let conflictUpdateSet: Record<string, unknown> | null = null;
        let ignoreConflicts = false;

        const apply = () => {
          const inserted: Record<string, unknown>[] = [];
          for (const raw of vals) {
            if (tableName === "monetization_settings") {
              const existing = store.monetization_settings.find((r) => r.key === raw.key);
              if (existing) {
                if (conflictUpdateSet) {
                  Object.assign(existing, conflictUpdateSet);
                  inserted.push(existing);
                }
                continue;
              }
            }
            if (tableName === "pricing_packages" && ignoreConflicts) {
              const dup = store.pricing_packages.find((r) => r.slug === raw.slug);
              if (dup) {
                continue;
              }
            }
            const row = {
              id: raw.id ?? nextId(),
              createdAt: raw.createdAt ?? SAMPLE_NOW,
              updatedAt: raw.updatedAt ?? SAMPLE_NOW,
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
          onConflictDoNothing() {
            ignoreConflicts = true;
            return chain;
          },
          onConflictDoUpdate(opts: { set: Record<string, unknown> }) {
            conflictUpdateSet = opts.set;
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
          const cond = extractConditions(whereExpr);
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
      delete(table: unknown) {
        const tableName = resolveTableName(table);
        let whereExpr: unknown = null;

        const apply = () => {
          const cond = extractConditions(whereExpr);
          const remaining: unknown[] = [];
          const deleted: Record<string, unknown>[] = [];
          for (const row of store[tableName]) {
            if (matchesCondition(row as Record<string, unknown>, cond)) {
              deleted.push(row as Record<string, unknown>);
            } else {
              remaining.push(row);
            }
          }
          store[tableName] = remaining as never;
          return deleted;
        };

        const chain = {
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
      async transaction<T>(fn: (tx: DbLike) => Promise<T>): Promise<T> {
        const snapshot = structuredClone(store);
        try {
          return await fn(api as unknown as DbLike);
        } catch (err) {
          store.monetization_settings = snapshot.monetization_settings;
          store.pricing_packages = snapshot.pricing_packages;
          store.district_live_overrides = snapshot.district_live_overrides;
          store.autonomous_proposals = snapshot.autonomous_proposals;
          store.audit_logs = snapshot.audit_logs;
          throw err;
        }
      },
    };
    return api as unknown as DbLike;
  };

  const db = makeApi();
  return Object.assign(db, { store });
}

function makeSeedPackage(): PricingPackageRow {
  return {
    id: PACKAGE_ID,
    slug: "tier_a:stay-slot:30",
    nameEn: "Tier A Flagship · Stay Boost (30 Days)",
    nameBn: "টিয়ার এ ফ্ল্যাগশিপ · আবাসন বুস্ট (৩০ দিন)",
    districtTier: "tier_a",
    slot: "stay-slot",
    durationDays: 30,
    priceBdt: 4500,
    maxSlotsPerDistrict: 2,
    featuresJson: ["Featured Partner badge"],
    isActive: true,
    updatedAt: SAMPLE_NOW,
  };
}

describe("Admin Monetization & Pricing API", () => {
  it("rejects moderator with 403 on GET and PUT /api/v1/admin/monetization (Review Focus #1)", async () => {
    const db = createMockDb({ pricing_packages: [makeSeedPackage()] });

    const getModRes = await handleAdminMonetizationGet(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization"),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db },
    );
    expect(getModRes.status).toBe(403);

    const putModRes = await handleAdminMonetizationPut(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: makeValidSettings() }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(putModRes.status).toBe(403);
    const body = (await putModRes.json()) as { ok: boolean; code: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("FORBIDDEN");
    expect(db.store.monetization_settings).toHaveLength(0);
    expect(db.store.audit_logs).toHaveLength(0);
  });

  it("rejects invalid AdSense publisherId (<script> or pub-123) when enabled with 400 INVALID_INPUT (Review Focus #5)", async () => {
    const db = createMockDb({ pricing_packages: [makeSeedPackage()] });

    for (const badId of ["<script>alert(1)</script>", "pub-123", "ca-pub-12345", ""]) {
      const settings = makeValidSettings();
      settings.adsense.enabled = true;
      settings.adsense.publisherId = badId;

      const res = await handleAdminMonetizationPut(
        {
          request: new Request("https://64places.bd/api/v1/admin/monetization", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ settings }),
          }),
          locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
        },
        { getDb: () => db, now: SAMPLE_NOW },
      );

      expect(res.status).toBe(400);
      const json = (await res.json()) as { ok: boolean; code: string };
      expect(json.ok).toBe(false);
      expect(json.code).toBe("INVALID_INPUT");
    }

    expect(db.store.monetization_settings).toHaveLength(0);
    expect(db.store.audit_logs).toHaveLength(0);
  });

  it("allows finance/super_admin PUT to update settings + package price and writes audit_logs", async () => {
    const db = createMockDb({ pricing_packages: [makeSeedPackage()] });
    const settings = makeValidSettings();

    const res = await handleAdminMonetizationPut(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            settings,
            packageUpdates: [
              {
                idOrSlug: "tier_a:stay-slot:30",
                priceBdt: 5200,
                maxSlotsPerDistrict: 3,
                isActive: true,
              },
            ],
          }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      settings: { adsense: { publisherId: string } };
      pricingPackages: PricingPackageRow[];
    };
    expect(json.ok).toBe(true);
    expect(json.settings.adsense.publisherId).toBe("ca-pub-1234567890123456");
    expect(json.pricingPackages[0]?.priceBdt).toBe(5200);
    expect(json.pricingPackages[0]?.maxSlotsPerDistrict).toBe(3);

    expect(db.store.monetization_settings.map((r) => r.key).sort()).toEqual([
      "adsense",
      "affiliates",
      "payments",
      "seasonal_spotlight",
    ]);
    expect(db.store.pricing_packages[0]?.priceBdt).toBe(5200);

    const actions = db.store.audit_logs.map((l) => l.action);
    expect(actions).toContain("monetization.update");
    expect(actions).toContain("pricing.update");
    expect(db.store.audit_logs.every((l) => l.adminUserId === ADMIN_FINANCE_ID)).toBe(true);

    const getRes = await handleAdminMonetizationGet(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization"),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db },
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      ok: boolean;
      settings: { adsense: { publisherId: string } };
      pricingPackages: PricingPackageRow[];
    };
    expect(getJson.ok).toBe(true);
    expect(getJson.settings.adsense.publisherId).toBe("ca-pub-1234567890123456");
    expect(getJson.pricingPackages[0]?.priceBdt).toBe(5200);
  });

  it("rejects invalid pricing bounds (priceBdt < 100 or maxSlotsPerDistrict > 5) with 400 and unknown package with 404", async () => {
    const db = createMockDb({ pricing_packages: [makeSeedPackage()] });

    const lowPriceRes = await handleAdminMonetizationPut(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            packageUpdates: [{ idOrSlug: "tier_a:stay-slot:30", priceBdt: 50 }],
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(lowPriceRes.status).toBe(400);

    const badSlotsRes = await handleAdminMonetizationPut(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            packageUpdates: [
              { idOrSlug: "tier_a:stay-slot:30", priceBdt: 4500, maxSlotsPerDistrict: 6 },
            ],
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(badSlotsRes.status).toBe(400);

    const unknownPkgRes = await handleAdminMonetizationPut(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            packageUpdates: [{ idOrSlug: "tier_z:unknown:30", priceBdt: 2000 }],
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(unknownPkgRes.status).toBe(404);
    expect(db.store.audit_logs).toHaveLength(0);
  });
});

describe("Admin 64-Zilla Live Overrides & User Reports API", () => {
  it("forbids finance role on POST, PATCH, and DELETE /api/v1/admin/overrides* with 403", async () => {
    const existingOverride: DistrictLiveOverrideRow = {
      id: OVERRIDE_ID,
      districtSlug: "coxs-bazar",
      overrideType: "advisory",
      titleEn: "Tide notice",
      titleBn: "জোয়ার সতর্কতা",
      bodyEn: "High tide at Inani beach.",
      bodyBn: "ইনানী বিচে উচ্চ জোয়ার।",
      severity: "warning",
      active: true,
      expiresAt: null,
      createdBy: ADMIN_SUPER_ID,
      createdAt: SAMPLE_NOW,
      updatedAt: SAMPLE_NOW,
    };

    const db = createMockDb({ district_live_overrides: [existingOverride] });

    const getFinanceRes = await handleAdminOverridesGet(
      {
        request: new Request("https://64places.bd/api/v1/admin/overrides"),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db },
    );
    expect(getFinanceRes.status).toBe(200);

    const postFinanceRes = await handleAdminOverridesPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/overrides", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "coxs-bazar",
            overrideType: "advisory",
            titleEn: "Test",
            titleBn: "পরীক্ষা",
            bodyEn: "Body",
            bodyBn: "বিস্তারিত",
            severity: "info",
          }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(postFinanceRes.status).toBe(403);

    const patchFinanceRes = await handleAdminOverridePatch(
      {
        params: { id: OVERRIDE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/overrides/${OVERRIDE_ID}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: false }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(patchFinanceRes.status).toBe(403);

    const deleteFinanceRes = await handleAdminOverrideDelete(
      {
        params: { id: OVERRIDE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/overrides/${OVERRIDE_ID}`, {
          method: "DELETE",
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(deleteFinanceRes.status).toBe(403);
    expect(db.store.district_live_overrides).toHaveLength(1);
  });

  it("creates override for coxs-bazar (201 + audit log), rejects unknown districtSlug (400), and supports PATCH/DELETE with UUID & 404 checks", async () => {
    const db = createMockDb();

    const badDistrictRes = await handleAdminOverridesPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/overrides", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "atlantis",
            overrideType: "advisory",
            titleEn: "Submerged road",
            titleBn: "ডুবে যাওয়া রাস্তা",
            bodyEn: "Road closed.",
            bodyBn: "রাস্তা বন্ধ।",
            severity: "warning",
          }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(badDistrictRes.status).toBe(400);

    const createRes = await handleAdminOverridesPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/overrides", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "coxs-bazar",
            overrideType: "fare_update",
            titleEn: "Marine Drive CNG Fare",
            titleBn: "মেরিন ড্রাইভ সিএনজি ভাড়া",
            bodyEn: "Kolatoli to Inani shared CNG fare is now 120 BDT.",
            bodyBn: "কলাতলী থেকে ইনানী শেয়ার্ড সিএনজি ভাড়া এখন ১২০ টাকা।",
            severity: "info",
            active: true,
            expiresAt: "2027-01-15T18:00:00Z",
          }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      ok: boolean;
      override: { id: string; districtSlug: string; active: boolean };
    };
    expect(createdJson.ok).toBe(true);
    expect(createdJson.override.districtSlug).toBe("coxs-bazar");
    expect(createdJson.override.active).toBe(true);

    expect(db.store.district_live_overrides).toHaveLength(1);
    expect(db.store.audit_logs[0]).toMatchObject({
      adminUserId: ADMIN_MOD_ID,
      action: "override.create",
      targetType: "district_live_override",
      targetId: createdJson.override.id,
    });

    const badUuidRes = await handleAdminOverridePatch(
      {
        params: { id: "not-a-uuid" },
        request: new Request("https://64places.bd/api/v1/admin/overrides/not-a-uuid", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: false }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(badUuidRes.status).toBe(400);

    const notFoundRes = await handleAdminOverridePatch(
      {
        params: { id: UNKNOWN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/overrides/${UNKNOWN_ID}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: false }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(notFoundRes.status).toBe(404);

    const toggleRes = await handleAdminOverridePatch(
      {
        params: { id: createdJson.override.id },
        request: new Request(
          `https://64places.bd/api/v1/admin/overrides/${createdJson.override.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ active: false }),
          },
        ),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(toggleRes.status).toBe(200);
    expect(db.store.district_live_overrides[0]?.active).toBe(false);
    expect(db.store.audit_logs.some((l) => l.action === "override.update")).toBe(true);

    const deleteRes = await handleAdminOverrideDelete(
      {
        params: { id: createdJson.override.id },
        request: new Request(
          `https://64places.bd/api/v1/admin/overrides/${createdJson.override.id}`,
          { method: "DELETE" },
        ),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(deleteRes.status).toBe(200);
    expect(db.store.district_live_overrides).toHaveLength(0);
    expect(db.store.audit_logs.some((l) => l.action === "override.delete")).toBe(true);
  });

  it("listOpenUserReports returns only open user_report rows from autonomous_proposals", async () => {
    const db = createMockDb({
      autonomous_proposals: [
        {
          id: PROPOSAL_ID,
          source: "user_report",
          districtSlug: "sylhet",
          entityRef: "ratargul",
          severity: "high",
          title: "Boat syndicate fee changed",
          summary: "Visitor reported boat fee increased to 850 BDT.",
          proposedPayloadJson: {},
          status: "open",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: SAMPLE_NOW,
        },
        {
          id: UNKNOWN_ID,
          source: "freshness_cron",
          districtSlug: "dhaka",
          entityRef: null,
          severity: "low",
          title: "Refresh metro fare",
          summary: "Stale check",
          proposedPayloadJson: {},
          status: "open",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: SAMPLE_NOW,
        },
      ],
    });

    const reports = await listOpenUserReports(db);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.id).toBe(PROPOSAL_ID);
    expect(reports[0]?.source).toBe("user_report");
  });
});
