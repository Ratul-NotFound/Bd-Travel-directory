import {
  InvalidCampaignStateError,
  hashSessionToken,
  listPendingApprovals,
  updateCampaignState,
  type BoostCampaignRow,
  type DbLike,
  type PartnerRow,
  type PaymentRow,
  type PricingPackageRow,
  type SafeAdminUser,
} from "@64places/db";
import { describe, expect, it } from "vitest";
import { handleAdminApprovalPost } from "./approvals/[id].js";
import { handleAdminCampaignPatch } from "./campaigns/[id].js";
import { handleAdminCampaignsGet, handleAdminCampaignsPost } from "./campaigns/index.js";

const CAMPAIGN_ID = "11111111-1111-4111-8111-111111111111";
const CAMPAIGN_ID_2 = "11111111-1111-4111-8111-111111111112";
const CAMPAIGN_ID_3 = "11111111-1111-4111-8111-111111111113";
const PARTNER_ID = "22222222-2222-4222-8222-222222222222";
const PACKAGE_ID = "33333333-3333-4333-8333-333333333333";
const PAYMENT_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN_FINANCE_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_MOD_ID = "66666666-6666-4666-8666-666666666666";
const ADMIN_SUPER_ID = "77777777-7777-4777-8777-777777777777";

const SAMPLE_NOW = new Date("2026-12-27T12:00:00Z");
const MS_PER_DAY = 86_400_000;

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

interface MockStore {
  pricing_packages: PricingPackageRow[];
  partners: PartnerRow[];
  boost_campaigns: BoostCampaignRow[];
  payments: PaymentRow[];
  placement_events_daily: Array<{
    campaignId: string;
    eventDate: string;
    impressions: number;
    clicks: number;
  }>;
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
        val === "pricing_packages" ||
        val === "partners" ||
        val === "boost_campaigns" ||
        val === "payments" ||
        val === "placement_events_daily" ||
        val === "audit_logs"
      ) {
        return val;
      }
    }
    const name = (table as { _: { name?: string } })._?.name;
    if (
      name === "pricing_packages" ||
      name === "partners" ||
      name === "boost_campaigns" ||
      name === "payments" ||
      name === "placement_events_daily" ||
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

  // Drizzle `and(...)` wraps nested SQL chunks with " and " separators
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

  // Drizzle `eq(col, val)` has a column chunk and a Param chunk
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
    // Convert snake_case SQL column names to camelCase JS property names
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

function createTransactionalMockDb(initial: Partial<MockStore> = {}) {
  const store: MockStore = {
    pricing_packages: [...(initial.pricing_packages ?? [])],
    partners: [...(initial.partners ?? [])],
    boost_campaigns: [...(initial.boost_campaigns ?? [])],
    payments: [...(initial.payments ?? [])],
    placement_events_daily: [...(initial.placement_events_daily ?? [])],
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
        let ignoreConflicts = false;

        const apply = () => {
          const inserted: Record<string, unknown>[] = [];
          for (const raw of vals) {
            if (ignoreConflicts && tableName === "pricing_packages") {
              const dup = store.pricing_packages.find((p) => p.slug === raw.slug);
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
      async transaction<T>(fn: (tx: DbLike) => Promise<T>): Promise<T> {
        // Snapshot store so thrown errors roll back cleanly like PostgreSQL
        const snapshot = structuredClone(store);
        try {
          return await fn(api as unknown as DbLike);
        } catch (err) {
          store.pricing_packages = snapshot.pricing_packages;
          store.partners = snapshot.partners;
          store.boost_campaigns = snapshot.boost_campaigns;
          store.payments = snapshot.payments;
          store.placement_events_daily = snapshot.placement_events_daily;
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

function makeSeedStore() {
  const pkg: PricingPackageRow = {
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

  const partner: PartnerRow = {
    id: PARTNER_ID,
    districtSlug: "coxs-bazar",
    category: "hotel",
    nameEn: "Sea Crown Resort",
    nameBn: "সী ক্রাউন রিসোর্ট",
    taglineEn: "Oceanfront family stay",
    taglineBn: "সমুদ্রমুখী পারিবারিক রিসোর্ট",
    addressEn: "Marine Drive, Kolatoli",
    addressBn: "মেরিন ড্রাইভ, কলাতলী",
    priceRangeBdt: "৳3,500 - ৳7,000",
    phone: "+8801711000000",
    whatsapp: "+8801711000000",
    mapsUrl: "https://maps.google.com/?q=21.4272,92.0058",
    websiteUrl: "https://seacrown.example.com",
    imageUrl: "https://cdn.example.com/sea-crown.jpg",
    ownerName: "Karim Uddin",
    ownerEmail: "karim@example.com",
    ownerPhone: "+8801711000000",
    verified: false,
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
  };

  const pendingCampaign: BoostCampaignRow = {
    id: CAMPAIGN_ID,
    trackingCode: "64P-2026-STAY01",
    partnerId: PARTNER_ID,
    packageId: PACKAGE_ID,
    districtSlug: "coxs-bazar",
    slot: "stay-slot",
    priorityWeight: 100,
    status: "pending_review",
    rejectionReason: null,
    startsAt: null,
    endsAt: null,
    reminder7dSentAt: null,
    reminder1dSentAt: null,
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
  };

  const pendingPayment: PaymentRow = {
    id: PAYMENT_ID,
    campaignId: CAMPAIGN_ID,
    provider: "manual_bkash",
    amountBdt: 4500,
    currency: "BDT",
    senderNumber: "01711000000",
    trxId: "BK99911122",
    gatewayTranId: null,
    gatewayValId: null,
    gatewayRawJson: null,
    status: "pending",
    verifiedBy: null,
    verifiedAt: null,
    notes: null,
    createdAt: SAMPLE_NOW,
  };

  return { pkg, partner, pendingCampaign, pendingPayment };
}

describe("Admin approvals & campaign management API", () => {
  it("rejects unauthenticated requests with 401 and moderator payment approval with 403 (Review Focus #1)", async () => {
    const seed = makeSeedStore();
    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [seed.pendingCampaign],
      payments: [seed.pendingPayment],
    });

    const unauthRes = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve" }),
        }),
        locals: { adminUser: null, csrfToken: null },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(unauthRes.status).toBe(401);

    const modRes = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve" }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(modRes.status).toBe(403);
    const body = (await modRes.json()) as { ok: boolean; code: string };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("FORBIDDEN");
    expect(db.store.boost_campaigns[0]?.status).toBe("pending_review");
    expect(db.store.payments[0]?.status).toBe("pending");
  });

  it("allows finance role to approve a pending campaign atomically and writes audit_logs", async () => {
    const seed = makeSeedStore();
    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [seed.pendingCampaign],
      payments: [seed.pendingPayment],
    });

    const res = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve", notes: "Verified in bKash merchant app" }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; status: string; endsAt: string };
    expect(json.ok).toBe(true);
    expect(json.status).toBe("active");

    const updatedPayment = db.store.payments[0]!;
    expect(updatedPayment.status).toBe("verified");
    expect(updatedPayment.verifiedBy).toBe(ADMIN_FINANCE_ID);
    expect(updatedPayment.verifiedAt?.toISOString()).toBe(SAMPLE_NOW.toISOString());

    const updatedPartner = db.store.partners[0]!;
    expect(updatedPartner.verified).toBe(true);

    const updatedCampaign = db.store.boost_campaigns[0]!;
    expect(updatedCampaign.status).toBe("active");
    expect(updatedCampaign.startsAt?.toISOString()).toBe(SAMPLE_NOW.toISOString());
    expect(updatedCampaign.endsAt?.getTime()).toBe(SAMPLE_NOW.getTime() + 30 * MS_PER_DAY);

    expect(db.store.audit_logs).toHaveLength(1);
    expect(db.store.audit_logs[0]).toMatchObject({
      adminUserId: ADMIN_FINANCE_ID,
      action: "campaign.approve",
      targetType: "boost_campaign",
      targetId: CAMPAIGN_ID,
    });
  });

  it("returns 409 SLOT_FULL without mutating payment or campaign status when slot is full (Review Focus #4)", async () => {
    const seed = makeSeedStore();
    const active1: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_2,
      trackingCode: "64P-2026-ACT001",
      status: "active",
      startsAt: new Date(SAMPLE_NOW.getTime() - 5 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 10 * MS_PER_DAY),
    };
    const active2: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_3,
      trackingCode: "64P-2026-ACT002",
      status: "active",
      startsAt: new Date(SAMPLE_NOW.getTime() - 2 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 20 * MS_PER_DAY),
    };

    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [active1, active2, seed.pendingCampaign],
      payments: [seed.pendingPayment],
    });

    const res = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(res.status).toBe(409);
    const json = (await res.json()) as {
      ok: boolean;
      code: string;
      usedSlots: number;
      maxSlots: number;
    };
    expect(json.ok).toBe(false);
    expect(json.code).toBe("SLOT_FULL");
    expect(json.usedSlots).toBe(2);
    expect(json.maxSlots).toBe(2);

    // Must NOT mutate payment, partner, campaign, or write an approval audit log
    const targetCampaign = db.store.boost_campaigns.find((c) => c.id === CAMPAIGN_ID)!;
    expect(targetCampaign.status).toBe("pending_review");
    expect(targetCampaign.startsAt).toBeNull();
    expect(db.store.payments[0]?.status).toBe("pending");
    expect(db.store.partners[0]?.verified).toBe(false);
    expect(db.store.audit_logs).toHaveLength(0);
  });

  it("requires non-empty reason on reject (400) and marks campaign rejected + payment failed when provided", async () => {
    const seed = makeSeedStore();
    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [seed.pendingCampaign],
      payments: [seed.pendingPayment],
    });

    const missingReasonRes = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reject", reason: "   " }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(missingReasonRes.status).toBe(400);
    expect(db.store.boost_campaigns[0]?.status).toBe("pending_review");
    expect(db.store.payments[0]?.status).toBe("pending");

    const rejectRes = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reject",
            reason: "TrxID BK99911122 not found in bKash statement",
          }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(rejectRes.status).toBe(200);
    expect(db.store.boost_campaigns[0]?.status).toBe("rejected");
    expect(db.store.boost_campaigns[0]?.rejectionReason).toBe(
      "TrxID BK99911122 not found in bKash statement",
    );
    expect(db.store.payments[0]?.status).toBe("failed");
    expect(db.store.audit_logs).toHaveLength(1);
    expect(db.store.audit_logs[0]?.action).toBe("campaign.reject");
  });

  it("enforces RBAC and SafeHttpsUrlSchema on campaign list, patch, and manual creation", async () => {
    const seed = makeSeedStore();
    const activeCampaign: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_2,
      trackingCode: "64P-2026-LIVE01",
      status: "active",
      startsAt: new Date(SAMPLE_NOW.getTime() - 2 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 28 * MS_PER_DAY),
    };

    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [activeCampaign, seed.pendingCampaign],
      payments: [seed.pendingPayment],
      placement_events_daily: [
        { campaignId: CAMPAIGN_ID_2, eventDate: "2026-12-27", impressions: 400, clicks: 20 },
      ],
    });

    // GET /api/v1/admin/campaigns allows all admin roles including finance
    const listRes = await handleAdminCampaignsGet(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns?district=coxs-bazar"),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      ok: boolean;
      campaigns: Array<{ id: string; impressions30d: number; clicks30d: number; ctrPct: number }>;
    };
    expect(listBody.ok).toBe(true);
    expect(listBody.campaigns.some((c) => c.id === CAMPAIGN_ID_2 && c.impressions30d === 400)).toBe(
      true,
    );

    // Finance cannot PATCH or POST campaigns (403)
    const financePatchRes = await handleAdminCampaignPatch(
      {
        params: { id: CAMPAIGN_ID_2 },
        request: new Request(`https://64places.bd/api/v1/admin/campaigns/${CAMPAIGN_ID_2}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "paused" }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(financePatchRes.status).toBe(403);

    const financePostRes = await handleAdminCampaignsPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(financePostRes.status).toBe(403);

    // Moderator cannot bypass payment approval by PATCHing pending_review -> active
    const bypassRes = await handleAdminCampaignPatch(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/campaigns/${CAMPAIGN_ID}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "active" }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(bypassRes.status).toBe(409);

    // Moderator can pause and extend an active campaign
    const pauseExtendRes = await handleAdminCampaignPatch(
      {
        params: { id: CAMPAIGN_ID_2 },
        request: new Request(`https://64places.bd/api/v1/admin/campaigns/${CAMPAIGN_ID_2}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "paused", extendDays: 30, priorityWeight: 150 }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(pauseExtendRes.status).toBe(200);
    const updatedActive = db.store.boost_campaigns.find((c) => c.id === CAMPAIGN_ID_2)!;
    expect(updatedActive.status).toBe("paused");
    expect(updatedActive.priorityWeight).toBe(150);
    expect(updatedActive.endsAt?.getTime()).toBe(SAMPLE_NOW.getTime() + 58 * MS_PER_DAY);

    // Reject javascript: URL on POST /api/v1/admin/campaigns
    const xssRes = await handleAdminCampaignsPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "sylhet",
            slot: "stay-slot",
            durationDays: 30,
            partner: {
              category: "hotel",
              nameEn: "Sylhet Tea Resort",
              taglineEn: "Misty hills",
              addressEn: "Airport Road, Sylhet",
              priceRangeBdt: "৳4,000 - ৳8,000",
              phone: "+8801711223344",
              websiteUrl: "javascript:alert(1)",
              ownerName: "Nadia Islam",
              ownerPhone: "+8801711223344",
            },
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(xssRes.status).toBe(400);

    // Valid POST /api/v1/admin/campaigns creates verified partner + complimentary payment + active campaign
    const manualRes = await handleAdminCampaignsPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "sylhet",
            slot: "stay-slot",
            durationDays: 30,
            priorityWeight: 120,
            notes: "Winter tea garden spotlight",
            partner: {
              category: "hotel",
              nameEn: "Sylhet Tea Resort",
              nameBn: "সিলেট টি রিসোর্ট",
              taglineEn: "Misty tea garden stay",
              addressEn: "Airport Road, Sylhet",
              priceRangeBdt: "৳4,000 - ৳8,000",
              phone: "+8801711223344",
              websiteUrl: "https://sylhettea.example.com",
              ownerName: "Nadia Islam",
              ownerPhone: "+8801711223344",
            },
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(manualRes.status).toBe(201);
    const manualJson = (await manualRes.json()) as {
      ok: boolean;
      campaignId: string;
      status: string;
    };
    expect(manualJson.ok).toBe(true);
    expect(manualJson.status).toBe("active");

    const manualPayment = db.store.payments.find((p) => p.campaignId === manualJson.campaignId);
    expect(manualPayment?.provider).toBe("complimentary");
    expect(manualPayment?.status).toBe("verified");
    expect(manualPayment?.amountBdt).toBe(0);

    // Creating another manual stay-slot campaign in sylhet fills slot 2/2, then 3rd returns 409 SLOT_FULL
    const secondManualRes = await handleAdminCampaignsPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "sylhet",
            slot: "stay-slot",
            durationDays: 30,
            partner: {
              category: "hotel",
              nameEn: "Surma Valley Inn",
              taglineEn: "Riverside stay",
              addressEn: "Zindabazar, Sylhet",
              priceRangeBdt: "৳3,000 - ৳5,000",
              phone: "+8801711223355",
              ownerName: "Tariq Hasan",
              ownerPhone: "+8801711223355",
            },
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(secondManualRes.status).toBe(201);

    const thirdManualRes = await handleAdminCampaignsPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            districtSlug: "sylhet",
            slot: "stay-slot",
            durationDays: 30,
            partner: {
              category: "hotel",
              nameEn: "Jaflong View Lodge",
              taglineEn: "Mountain view",
              addressEn: "Jaflong Road, Sylhet",
              priceRangeBdt: "৳3,000 - ৳5,000",
              phone: "+8801711223366",
              ownerName: "Rahim Mia",
              ownerPhone: "+8801711223366",
            },
          }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(thirdManualRes.status).toBe(409);
  });

  it("rejects approving an already-active campaign (409) and resuming a paused campaign into a full slot (409)", async () => {
    const seed = makeSeedStore();
    const active1: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID,
      trackingCode: "64P-2026-ACT1",
      status: "active",
      startsAt: new Date(SAMPLE_NOW.getTime() - 2 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 28 * MS_PER_DAY),
    };
    const active2: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_2,
      trackingCode: "64P-2026-ACT2",
      status: "active",
      startsAt: new Date(SAMPLE_NOW.getTime() - 2 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 28 * MS_PER_DAY),
    };
    const paused3: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_3,
      trackingCode: "64P-2026-PAUSED",
      status: "paused",
      startsAt: new Date(SAMPLE_NOW.getTime() - 5 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 20 * MS_PER_DAY),
    };

    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [active1, active2, paused3],
      payments: [seed.pendingPayment],
    });

    const alreadyActiveRes = await handleAdminApprovalPost(
      {
        params: { id: CAMPAIGN_ID },
        request: new Request(`https://64places.bd/api/v1/admin/approvals/${CAMPAIGN_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve" }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(alreadyActiveRes.status).toBe(409);
    const alreadyActiveJson = (await alreadyActiveRes.json()) as { code: string };
    expect(alreadyActiveJson.code).toBe("INVALID_CAMPAIGN_STATE");

    const resumeFullRes = await handleAdminCampaignPatch(
      {
        params: { id: CAMPAIGN_ID_3 },
        request: new Request(`https://64places.bd/api/v1/admin/campaigns/${CAMPAIGN_ID_3}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "active" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(resumeFullRes.status).toBe(409);
    const resumeFullJson = (await resumeFullRes.json()) as { code: string };
    expect(resumeFullJson.code).toBe("SLOT_FULL");
    expect(db.store.boost_campaigns.find((c) => c.id === CAMPAIGN_ID_3)?.status).toBe("paused");
  });

  it("listPendingApprovals returns payment details and live slot occupancy per (districtSlug, slot)", async () => {
    const seed = makeSeedStore();
    const active1: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_2,
      trackingCode: "64P-2026-ACT1",
      status: "active",
      startsAt: new Date(SAMPLE_NOW.getTime() - 2 * MS_PER_DAY),
      endsAt: new Date(SAMPLE_NOW.getTime() + 28 * MS_PER_DAY),
    };
    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [active1, seed.pendingCampaign],
      payments: [seed.pendingPayment],
    });

    const pending = await listPendingApprovals(db, SAMPLE_NOW);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.campaign.trackingCode).toBe("64P-2026-STAY01");
    expect(pending[0]?.payment).toMatchObject({
      provider: "manual_bkash",
      amountBdt: 4500,
      senderNumber: "01711000000",
      trxId: "BK99911122",
      status: "pending",
    });
    expect(pending[0]?.slotUsage).toMatchObject({
      usedSlots: 1,
      maxSlots: 2,
      available: true,
    });
    expect(pending[0]?.partner.nameBn).toBe("সী ক্রাউন রিসোর্ট");
  });

  it("blocks ALL updateCampaignState mutations on pending_review, pending_payment, and rejected campaigns and validates GET /campaigns query filters", async () => {
    const seed = makeSeedStore();
    const pendingPaymentCampaign: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_2,
      trackingCode: "64P-2026-PPAY01",
      status: "pending_payment",
    };
    const rejectedCampaign: BoostCampaignRow = {
      ...seed.pendingCampaign,
      id: CAMPAIGN_ID_3,
      trackingCode: "64P-2026-REJ01",
      status: "rejected",
      rejectionReason: "Invalid TrxID",
    };

    const db = createTransactionalMockDb({
      pricing_packages: [seed.pkg],
      partners: [seed.partner],
      boost_campaigns: [seed.pendingCampaign, pendingPaymentCampaign, rejectedCampaign],
      payments: [seed.pendingPayment],
    });

    const modLocals = { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" };

    // Prevent 2-step bypass: PATCH { status: "paused" }, { status: "expired" }, { extendDays: 30 } on non-approved states
    for (const targetId of [CAMPAIGN_ID, CAMPAIGN_ID_2, CAMPAIGN_ID_3]) {
      for (const body of [
        { status: "paused" },
        { status: "expired" },
        { extendDays: 30 },
        { priorityWeight: 200 },
      ]) {
        const res = await handleAdminCampaignPatch(
          {
            params: { id: targetId },
            request: new Request(`https://64places.bd/api/v1/admin/campaigns/${targetId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }),
            locals: modLocals,
          },
          { getDb: () => db, now: SAMPLE_NOW },
        );
        expect(res.status).toBe(409);
        const json = (await res.json()) as { ok: boolean; code: string };
        expect(json.ok).toBe(false);
        expect(json.code).toBe("INVALID_CAMPAIGN_STATE");
      }
    }

    // Verify zero mutations occurred on non-approved campaigns
    expect(db.store.boost_campaigns.find((c) => c.id === CAMPAIGN_ID)?.status).toBe(
      "pending_review",
    );
    expect(db.store.boost_campaigns.find((c) => c.id === CAMPAIGN_ID_2)?.status).toBe(
      "pending_payment",
    );
    expect(db.store.boost_campaigns.find((c) => c.id === CAMPAIGN_ID_3)?.status).toBe("rejected");
    expect(db.store.audit_logs).toHaveLength(0);

    // Direct repo guard also forbids setting status back to pending_review/pending_payment/rejected
    await expect(
      updateCampaignState(db, {
        campaignId: CAMPAIGN_ID,
        adminUserId: ADMIN_MOD_ID,
        status: "pending_review" as unknown as "paused",
        now: SAMPLE_NOW,
      }),
    ).rejects.toBeInstanceOf(InvalidCampaignStateError);

    // Validate ?status= and ?district= on GET /api/v1/admin/campaigns
    const bogusStatusRes = await handleAdminCampaignsGet(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns?status=bogus"),
        locals: modLocals,
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(bogusStatusRes.status).toBe(400);
    const bogusStatusJson = (await bogusStatusRes.json()) as { ok: boolean; code: string };
    expect(bogusStatusJson.ok).toBe(false);
    expect(bogusStatusJson.code).toBe("INVALID_INPUT");

    const bogusDistrictRes = await handleAdminCampaignsGet(
      {
        request: new Request("https://64places.bd/api/v1/admin/campaigns?district=atlantis"),
        locals: modLocals,
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(bogusDistrictRes.status).toBe(400);
    const bogusDistrictJson = (await bogusDistrictRes.json()) as { ok: boolean; code: string };
    expect(bogusDistrictJson.ok).toBe(false);
    expect(bogusDistrictJson.code).toBe("INVALID_INPUT");
  });
});
