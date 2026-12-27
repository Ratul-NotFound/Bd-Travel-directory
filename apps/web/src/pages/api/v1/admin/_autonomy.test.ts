import {
  ProposalAlreadyResolvedError,
  ProposalNotFoundError,
  applyAutonomousProposalTransaction,
  dismissAutonomousProposal,
  hashSessionToken,
  listAuditLogs,
  listCronRuns,
  type AdminUserRow,
  type AutonomousProposalRow,
  type CronRunRow,
  type DbLike,
  type DistrictLiveOverrideRow,
  type SafeAdminUser,
} from "@64places/db";
import { describe, expect, it } from "vitest";
import { handleAdminCronTriggerPost } from "./cron-trigger.js";
import { handleAdminProposalPost } from "./proposals/[id].js";

const PROPOSAL_OVERRIDE_ID = "11111111-1111-4111-8111-111111111111";
const PROPOSAL_STALE_ID = "11111111-1111-4111-8111-111111111112";
const PROPOSAL_MISSING_ID = "99999999-9999-4999-8999-999999999999";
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

interface MockStore {
  admin_users: AdminUserRow[];
  autonomous_proposals: AutonomousProposalRow[];
  district_live_overrides: DistrictLiveOverrideRow[];
  cron_runs: CronRunRow[];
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
        val === "admin_users" ||
        val === "autonomous_proposals" ||
        val === "district_live_overrides" ||
        val === "cron_runs" ||
        val === "audit_logs"
      ) {
        return val;
      }
    }
    const name = (table as { _: { name?: string } })._?.name;
    if (
      name === "admin_users" ||
      name === "autonomous_proposals" ||
      name === "district_live_overrides" ||
      name === "cron_runs" ||
      name === "audit_logs"
    ) {
      return name;
    }
  }
  throw new Error(`Unexpected mock table: ${String(table)}`);
}

type EqCondition = { kind: "eq"; column: string; value: unknown };
type InArrayCondition = { kind: "inArray"; column: string; values: unknown[] };
type AndCondition = { kind: "and"; conditions: Condition[] };
type Condition = EqCondition | InArrayCondition | AndCondition;

function toCamel(colName: string): string {
  return colName.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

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
  let isInOp = false;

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
      if (strs.some((s) => s.toLowerCase().includes(" in "))) {
        isInOp = true;
      }
    }
  }

  if (isEqOp && colName && hasParam) {
    return { kind: "eq", column: toCamel(colName), value: paramVal };
  }

  if (isInOp && colName && hasParam && Array.isArray(paramVal)) {
    return { kind: "inArray", column: toCamel(colName), values: paramVal };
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
  if (cond.kind === "inArray") {
    return cond.values.includes(row[cond.column]);
  }
  return row[cond.column] === cond.value;
}

function createTransactionalMockDb(initial: Partial<MockStore> = {}) {
  const store: MockStore = {
    admin_users: [...(initial.admin_users ?? [])],
    autonomous_proposals: [...(initial.autonomous_proposals ?? [])],
    district_live_overrides: [...(initial.district_live_overrides ?? [])],
    cron_runs: [...(initial.cron_runs ?? [])],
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
            return Promise.resolve(rows.map((r) => ({ ...r }))).then(onfulfilled, onrejected);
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
              id: raw.id ?? nextId(),
              createdAt: raw.createdAt ?? SAMPLE_NOW,
              updatedAt: raw.updatedAt ?? SAMPLE_NOW,
              ...raw,
            };
            store[tableName].push(row as never);
            inserted.push({ ...row });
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
          const cond = extractConditions(whereExpr);
          const updated: Record<string, unknown>[] = [];
          for (const row of store[tableName]) {
            if (matchesCondition(row as Record<string, unknown>, cond)) {
              Object.assign(row, patch);
              updated.push({ ...(row as Record<string, unknown>) });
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
        const snapshot = structuredClone(store);
        try {
          return await fn(api as unknown as DbLike);
        } catch (err) {
          store.admin_users = snapshot.admin_users;
          store.autonomous_proposals = snapshot.autonomous_proposals;
          store.district_live_overrides = snapshot.district_live_overrides;
          store.cron_runs = snapshot.cron_runs;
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

function makeOverrideProposal(
  overrides: Partial<AutonomousProposalRow> = {},
): AutonomousProposalRow {
  return {
    id: PROPOSAL_OVERRIDE_ID,
    source: "ai_drafter",
    districtSlug: "bandarban",
    entityRef: "ai-draft:src-1",
    severity: "high",
    title: "AI Draft: Thanchi Checkpoint Advisory",
    summary: "Drafted permit_alert override for bandarban from user_report.",
    proposedPayloadJson: {
      districtSlug: "bandarban",
      overrideType: "permit_alert",
      titleEn: "Thanchi Checkpoint Permit Update",
      titleBn: "থানচি চেকপোস্ট পারমিট আপডেট",
      bodyEn: "Carry original NID or passport for Thanchi checkpoint registration.",
      bodyBn: "থানচি চেকপোস্ট নিবন্ধনের জন্য মূল এনআইডি বা পাসপোর্ট সাথে রাখুন।",
      severity: "warning",
      active: true,
      expiresAt: "2027-01-15T18:00:00Z",
      sourceProposalId: "src-1",
      sourceProposalType: "user_report",
    },
    status: "open",
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date("2026-12-27T10:00:00Z"),
    ...overrides,
  };
}

function makeStaleRouteProposal(
  overrides: Partial<AutonomousProposalRow> = {},
): AutonomousProposalRow {
  return {
    id: PROPOSAL_STALE_ID,
    source: "freshness_cron",
    districtSlug: "sylhet",
    entityRef: "route:dhaka-sylhet-bus",
    severity: "medium",
    title: "Stale route: dhaka-sylhet-bus (Sylhet)",
    summary: 'Route "dhaka-sylhet-bus" in Sylhet was last verified > 90 days ago.',
    proposedPayloadJson: {
      routeId: "dhaka-sylhet-bus",
      districtSlug: "sylhet",
      lastVerified: "2026-08-01",
    },
    status: "open",
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date("2026-12-27T09:00:00Z"),
    ...overrides,
  };
}

describe("Admin Guarded Autonomy proposals, cron triggers, and audit logs", () => {
  it("applies an open override proposal atomically, writes audit_logs, and returns 409 ALREADY_RESOLVED on repeat apply (Review Focus #5)", async () => {
    const db = createTransactionalMockDb({
      autonomous_proposals: [makeOverrideProposal()],
    });

    const firstRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_OVERRIDE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_OVERRIDE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "apply" }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(firstRes.status).toBe(200);
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      action: string;
      proposal: { status: string; reviewedBy: string | null };
      createdOverride: { id: string; districtSlug: string; active: boolean } | null;
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.action).toBe("apply");
    expect(firstJson.proposal.status).toBe("approved");
    expect(firstJson.proposal.reviewedBy).toBe(ADMIN_MOD_ID);
    expect(firstJson.createdOverride?.districtSlug).toBe("bandarban");
    expect(firstJson.createdOverride?.active).toBe(true);

    expect(db.store.district_live_overrides).toHaveLength(1);
    expect(db.store.district_live_overrides[0]).toMatchObject({
      districtSlug: "bandarban",
      overrideType: "permit_alert",
      active: true,
      createdBy: ADMIN_MOD_ID,
    });
    expect(db.store.autonomous_proposals[0]?.status).toBe("approved");
    expect(db.store.autonomous_proposals[0]?.reviewedAt?.toISOString()).toBe(
      SAMPLE_NOW.toISOString(),
    );
    expect(db.store.audit_logs).toHaveLength(1);
    expect(db.store.audit_logs[0]).toMatchObject({
      adminUserId: ADMIN_MOD_ID,
      action: "proposal.apply",
      targetType: "autonomous_proposal",
      targetId: PROPOSAL_OVERRIDE_ID,
    });

    // Second apply MUST fail idempotently with 409 ALREADY_RESOLVED and zero duplicate overrides
    const secondRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_OVERRIDE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_OVERRIDE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "apply" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(secondRes.status).toBe(409);
    const secondJson = (await secondRes.json()) as { ok: boolean; code: string };
    expect(secondJson.ok).toBe(false);
    expect(secondJson.code).toBe("ALREADY_RESOLVED");
    expect(db.store.district_live_overrides).toHaveLength(1);
    expect(db.store.audit_logs).toHaveLength(1);
  });

  it("marks alert-only proposals approved without creating fake overrides, and rejects dismiss on already-resolved proposals with 409 ALREADY_RESOLVED", async () => {
    const db = createTransactionalMockDb({
      autonomous_proposals: [makeStaleRouteProposal()],
    });

    const applyRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_STALE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_STALE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "apply", notes: "Verified bus fares unchanged" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(applyRes.status).toBe(200);
    const applyJson = (await applyRes.json()) as {
      ok: boolean;
      createdOverride: unknown;
      proposal: { status: string };
    };
    expect(applyJson.ok).toBe(true);
    expect(applyJson.createdOverride).toBeNull();
    expect(applyJson.proposal.status).toBe("approved");
    expect(db.store.district_live_overrides).toHaveLength(0);

    // Dismissing an already-approved proposal returns 409 ALREADY_RESOLVED
    const dismissRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_STALE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_STALE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "dismiss" }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );

    expect(dismissRes.status).toBe(409);
    const dismissJson = (await dismissRes.json()) as { ok: boolean; code: string };
    expect(dismissJson.ok).toBe(false);
    expect(dismissJson.code).toBe("ALREADY_RESOLVED");
    expect(db.store.autonomous_proposals[0]?.status).toBe("approved");
  });

  it("enforces RBAC (401 unauth, 403 finance) and 404 on /api/v1/admin/proposals/:id", async () => {
    const db = createTransactionalMockDb({
      autonomous_proposals: [makeOverrideProposal()],
    });

    const unauthRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_OVERRIDE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_OVERRIDE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "dismiss" }),
        }),
        locals: { adminUser: null, csrfToken: null },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(unauthRes.status).toBe(401);

    const financeRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_OVERRIDE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_OVERRIDE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "dismiss" }),
        }),
        locals: { adminUser: makeAdmin("finance", ADMIN_FINANCE_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(financeRes.status).toBe(403);
    expect(db.store.autonomous_proposals[0]?.status).toBe("open");

    const missingRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_MISSING_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_MISSING_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "dismiss" }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(missingRes.status).toBe(404);
  });

  it("restricts POST /api/v1/admin/cron-trigger strictly to super_admin (403 for moderator & finance) and passes triggerSource=admin_manual", async () => {
    const db = createTransactionalMockDb();

    for (const [role, id] of [
      ["moderator", ADMIN_MOD_ID],
      ["finance", ADMIN_FINANCE_ID],
    ] as const) {
      const forbiddenRes = await handleAdminCronTriggerPost(
        {
          request: new Request("https://64places.bd/api/v1/admin/cron-trigger", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ job: "lifecycle" }),
          }),
          locals: { adminUser: makeAdmin(role, id), csrfToken: "ok" },
        },
        { getDb: () => db, now: SAMPLE_NOW },
      );
      expect(forbiddenRes.status).toBe(403);
    }

    const triggerSources: string[] = [];

    const lifecycleRes = await handleAdminCronTriggerPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/cron-trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ job: "lifecycle" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      {
        getDb: () => db,
        now: SAMPLE_NOW,
        runLifecycleSweep: async (_db, opts) => {
          triggerSources.push(`lifecycle:${opts?.triggerSource}`);
          return {
            expiredCampaigns: 1,
            activatedCampaigns: 0,
            reminders7d: 0,
            reminders1d: 0,
            prunedSessions: 2,
            deactivatedOverrides: 0,
          };
        },
      },
    );
    expect(lifecycleRes.status).toBe(200);
    const lifecycleJson = (await lifecycleRes.json()) as {
      ok: boolean;
      job: string;
      result: { expiredCampaigns: number };
    };
    expect(lifecycleJson.ok).toBe(true);
    expect(lifecycleJson.job).toBe("lifecycle");
    expect(lifecycleJson.result.expiredCampaigns).toBe(1);

    const freshnessRes = await handleAdminCronTriggerPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/cron-trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ job: "freshness" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      {
        getDb: () => db,
        now: SAMPLE_NOW,
        executeFreshnessCheck: async (_db, opts) => {
          triggerSources.push(`freshness:${opts?.triggerSource}`);
          return {
            scannedDistricts: 64,
            staleRoutesFound: 0,
            linksChecked: 3,
            brokenLinksFound: 0,
            seasonalRotated: true,
            month: 12,
            featuredDistrictSlugs: ["coxs-bazar"],
          };
        },
      },
    );
    expect(freshnessRes.status).toBe(200);

    const aiRes = await handleAdminCronTriggerPost(
      {
        request: new Request("https://64places.bd/api/v1/admin/cron-trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ job: "ai-refresh" }),
        }),
        locals: { adminUser: makeAdmin("super_admin", ADMIN_SUPER_ID), csrfToken: "ok" },
      },
      {
        getDb: () => db,
        now: SAMPLE_NOW,
        executeAiRefresh: async (_db, opts) => {
          triggerSources.push(`ai-refresh:${opts?.triggerSource}`);
          return {
            skipped: true,
            reason: "GEMINI_API_KEY_NOT_SET",
            status: "success",
            processedTickets: 0,
            draftsCreated: 0,
            invalidDrafts: 0,
            errors: 0,
          };
        },
      },
    );
    expect(aiRes.status).toBe(200);
    expect(triggerSources).toEqual([
      "lifecycle:admin_manual",
      "freshness:admin_manual",
      "ai-refresh:admin_manual",
    ]);

    expect(db.store.audit_logs).toHaveLength(3);
    expect(db.store.audit_logs.map((a) => `${a.action}:${a.targetId}`)).toEqual([
      "cron.manual_trigger:lifecycle",
      "cron.manual_trigger:freshness",
      "cron.manual_trigger:ai-refresh",
    ]);
  });

  it("supports DB repo helpers directly (dismissAutonomousProposal, listCronRuns, listAuditLogs, ProposalNotFoundError, ProposalAlreadyResolvedError)", async () => {
    const db = createTransactionalMockDb({
      admin_users: [
        {
          id: ADMIN_SUPER_ID,
          email: "super@64places.bd",
          name: "Root Admin",
          passwordHash: "hash",
          role: "super_admin",
          isActive: true,
          failedAttempts: 0,
          lockedUntil: null,
          createdAt: SAMPLE_NOW,
          updatedAt: SAMPLE_NOW,
        },
      ],
      autonomous_proposals: [makeOverrideProposal()],
      cron_runs: [
        {
          id: "c1",
          jobName: "lifecycle",
          triggerSource: "vercel_cron",
          status: "success",
          metricsJson: { expiredCampaigns: 0 },
          errorMessage: null,
          startedAt: new Date("2026-12-27T01:00:00Z"),
          finishedAt: new Date("2026-12-27T01:00:02Z"),
        },
        {
          id: "c2",
          jobName: "freshness",
          triggerSource: "admin_manual",
          status: "success",
          metricsJson: { scannedDistricts: 64 },
          errorMessage: null,
          startedAt: new Date("2026-12-27T12:00:00Z"),
          finishedAt: new Date("2026-12-27T12:00:05Z"),
        },
      ],
    });

    await expect(
      applyAutonomousProposalTransaction(db, {
        proposalId: PROPOSAL_MISSING_ID,
        adminUserId: ADMIN_SUPER_ID,
      }),
    ).rejects.toBeInstanceOf(ProposalNotFoundError);

    const dismissed = await dismissAutonomousProposal(db, {
      proposalId: PROPOSAL_OVERRIDE_ID,
      adminUserId: ADMIN_SUPER_ID,
      notes: "Duplicate report",
      now: SAMPLE_NOW,
    });
    expect(dismissed.status).toBe("dismissed");

    await expect(
      dismissAutonomousProposal(db, {
        proposalId: PROPOSAL_OVERRIDE_ID,
        adminUserId: ADMIN_SUPER_ID,
      }),
    ).rejects.toBeInstanceOf(ProposalAlreadyResolvedError);

    const runs = await listCronRuns(db, 10);
    expect(runs.map((r) => r.id)).toEqual(["c2", "c1"]);

    const logs = await listAuditLogs(db, 10);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      adminUserId: ADMIN_SUPER_ID,
      adminName: "Root Admin",
      adminEmail: "super@64places.bd",
      action: "proposal.dismiss",
      targetId: PROPOSAL_OVERRIDE_ID,
    });
  });

  it("supports explicit overrideInput on apply (creating override from alert ticket) and rejects invalid overrideInput with 400", async () => {
    const db = createTransactionalMockDb({
      autonomous_proposals: [makeStaleRouteProposal()],
    });

    const badRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_STALE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_STALE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "apply",
            overrideInput: {
              districtSlug: "not-a-valid-district",
              overrideType: "advisory",
              titleEn: "Bad",
              titleBn: "ভুল",
              bodyEn: "Body",
              bodyBn: "বিস্তারিত",
              severity: "info",
            },
          }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(badRes.status).toBe(400);
    expect(db.store.autonomous_proposals[0]?.status).toBe("open");

    const okRes = await handleAdminProposalPost(
      {
        params: { id: PROPOSAL_STALE_ID },
        request: new Request(`https://64places.bd/api/v1/admin/proposals/${PROPOSAL_STALE_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "apply",
            overrideInput: {
              districtSlug: "sylhet",
              overrideType: "fare_update",
              titleEn: "Dhaka-Sylhet AC Bus Fare Update",
              titleBn: "ঢাকা-সিলেট এসি বাস ভাড়া আপডেট",
              bodyEn: "Updated non-stop AC coach fares start at ৳1,200.",
              bodyBn: "নন-স্টপ এসি কোচের ভাড়া ৳১,২০০ থেকে শুরু।",
              severity: "info",
              active: true,
              expiresAt: null,
            },
          }),
        }),
        locals: { adminUser: makeAdmin("moderator", ADMIN_MOD_ID), csrfToken: "ok" },
      },
      { getDb: () => db, now: SAMPLE_NOW },
    );
    expect(okRes.status).toBe(200);
    expect(db.store.autonomous_proposals[0]?.status).toBe("approved");
    expect(db.store.district_live_overrides).toHaveLength(1);
    expect(db.store.district_live_overrides[0]?.districtSlug).toBe("sylhet");
  });
});
