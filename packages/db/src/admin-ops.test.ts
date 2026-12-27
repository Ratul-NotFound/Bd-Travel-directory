import { describe, expect, it } from "vitest";
import type { DbLike } from "./client.js";
import {
  computeExecutiveMetrics,
  getAdminNavCounts,
  getExecutiveKpis,
  writeAuditLog,
} from "./repos/admin-ops.js";

interface MockAdminOpsStore {
  boost_campaigns: Array<{
    id: string;
    districtSlug: string;
    partnerId: string;
    status: string;
    startsAt: Date | null;
    endsAt: Date | null;
  }>;
  payments: Array<{
    id: string;
    campaignId: string;
    amountBdt: number;
    status: string;
    createdAt: Date;
    verifiedAt: Date | null;
  }>;
  placement_events_daily: Array<{
    campaignId: string;
    eventDate: string;
    impressions: number;
    clicks: number;
  }>;
  autonomous_proposals: Array<{
    id: string;
    status: string;
  }>;
  partners: Array<{
    id: string;
    nameEn: string;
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
  admin_users: Array<{
    id: string;
    name: string;
    email: string;
  }>;
}

function getTableName(table: unknown): keyof MockAdminOpsStore {
  if (table && typeof table === "object") {
    for (const sym of Object.getOwnPropertySymbols(table)) {
      const val = (table as Record<symbol, unknown>)[sym];
      if (
        val === "boost_campaigns" ||
        val === "payments" ||
        val === "placement_events_daily" ||
        val === "autonomous_proposals" ||
        val === "partners" ||
        val === "audit_logs" ||
        val === "admin_users"
      ) {
        return val;
      }
    }
    const name = (table as { _: { name?: string } })._?.name;
    if (
      name === "boost_campaigns" ||
      name === "payments" ||
      name === "placement_events_daily" ||
      name === "autonomous_proposals" ||
      name === "partners" ||
      name === "audit_logs" ||
      name === "admin_users"
    ) {
      return name;
    }
  }
  throw new Error(`Unexpected table in admin-ops mock db: ${String(table)}`);
}

function createAdminOpsMockDb(initial: Partial<MockAdminOpsStore> = {}) {
  const store: MockAdminOpsStore = {
    boost_campaigns: [...(initial.boost_campaigns ?? [])],
    payments: [...(initial.payments ?? [])],
    placement_events_daily: [...(initial.placement_events_daily ?? [])],
    autonomous_proposals: [...(initial.autonomous_proposals ?? [])],
    partners: [...(initial.partners ?? [])],
    audit_logs: [...(initial.audit_logs ?? [])],
    admin_users: [...(initial.admin_users ?? [])],
  };

  let seq = 1;
  const nextId = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;

  const db = {
    store,
    select() {
      let tableName: keyof MockAdminOpsStore | null = null;
      let limitCount: number | null = null;
      const chain = {
        from(table: unknown) {
          tableName = getTableName(table);
          return chain;
        },
        where() {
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
          let rows = tableName ? [...store[tableName]] : [];
          if (tableName === "audit_logs") {
            rows.sort(
              (a, b) =>
                (b as MockAdminOpsStore["audit_logs"][number]).createdAt.getTime() -
                (a as MockAdminOpsStore["audit_logs"][number]).createdAt.getTime(),
            );
          }
          if (limitCount !== null) {
            rows = rows.slice(0, limitCount);
          }
          return Promise.resolve(rows).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    insert(table: unknown) {
      const tableName = getTableName(table);
      let vals: Record<string, unknown>[] = [];
      const apply = () => {
        const inserted: Record<string, unknown>[] = [];
        for (const raw of vals) {
          const row = {
            id: raw.id ?? nextId(),
            createdAt: raw.createdAt ?? new Date(),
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
  };

  return db as unknown as DbLike & { store: MockAdminOpsStore };
}

describe("@64places/db admin executive KPIs & audit log", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  const dayMs = 86_400_000;

  it("returns 0% CTR when impressions are 0 and handles empty datasets cleanly", () => {
    const metrics = computeExecutiveMetrics({
      campaigns: [],
      verifiedPayments: [],
      events: [],
      openProposalsCount: 0,
      partnerNamesById: new Map(),
      now,
    });

    expect(metrics).toEqual({
      activeCampaigns: 0,
      pendingApprovals: 0,
      monthlyRevenueBdt: 0,
      impressions30d: 0,
      clicks30d: 0,
      ctrPct: 0,
      expiringSoonCount: 0,
      openProposalsCount: 0,
      topDistricts: [],
      recentAuditLogs: [],
    });
  });

  it("excludes pending/failed/refunded and stale payments from verified 30-day revenue, calculates CTR and expiring-within-7d", () => {
    const metrics = computeExecutiveMetrics({
      campaigns: [
        {
          id: "c1",
          districtSlug: "coxs-bazar",
          partnerId: "p1",
          status: "active",
          startsAt: new Date(now.getTime() - 10 * dayMs),
          endsAt: new Date(now.getTime() + 3 * dayMs), // expiring soon
        },
        {
          id: "c2",
          districtSlug: "dhaka",
          partnerId: "p2",
          status: "active",
          startsAt: new Date(now.getTime() - 5 * dayMs),
          endsAt: new Date(now.getTime() + 20 * dayMs), // not expiring within 7d
        },
        {
          id: "c3",
          districtSlug: "sylhet",
          partnerId: "p3",
          status: "active",
          startsAt: new Date(now.getTime() - 40 * dayMs),
          endsAt: new Date(now.getTime() - 1 * dayMs), // expired window
        },
        {
          id: "c4",
          districtSlug: "bandarban",
          partnerId: "p4",
          status: "pending_review",
          startsAt: null,
          endsAt: null,
        },
        {
          id: "c5",
          districtSlug: "rajshahi",
          partnerId: "p5",
          status: "pending_review",
          startsAt: null,
          endsAt: null,
        },
      ],
      verifiedPayments: [
        {
          campaignId: "c1",
          amountBdt: 10000,
          status: "verified",
          createdAt: new Date(now.getTime() - 5 * dayMs),
        },
        {
          campaignId: "c2",
          amountBdt: 15000,
          status: "verified",
          createdAt: new Date(now.getTime() - 2 * dayMs),
        },
        {
          campaignId: "c4",
          amountBdt: 8000,
          status: "pending",
          createdAt: new Date(now.getTime() - 1 * dayMs),
        },
        {
          campaignId: "c4",
          amountBdt: 9000,
          status: "failed",
          createdAt: new Date(now.getTime() - 1 * dayMs),
        },
        {
          campaignId: "c3",
          amountBdt: 12000,
          status: "refunded",
          createdAt: new Date(now.getTime() - 10 * dayMs),
        },
        {
          campaignId: "c3",
          amountBdt: 20000,
          status: "verified",
          createdAt: new Date(now.getTime() - 35 * dayMs), // older than 30 days
        },
      ],
      events: [
        { campaignId: "c1", eventDate: "2026-12-26", impressions: 300, clicks: 9 },
        { campaignId: "c2", eventDate: "2026-12-27", impressions: 45, clicks: 3 },
        { campaignId: "c3", eventDate: "2026-11-10", impressions: 9999, clicks: 500 }, // stale > 30d
      ],
      openProposalsCount: 4,
      partnerNamesById: new Map([
        ["p1", "Sea Crown Resort"],
        ["p2", "Dhaka Heritage Inn"],
      ]),
      now,
    });

    expect(metrics.activeCampaigns).toBe(2);
    expect(metrics.pendingApprovals).toBe(2);
    expect(metrics.monthlyRevenueBdt).toBe(25000);
    expect(metrics.impressions30d).toBe(345);
    expect(metrics.clicks30d).toBe(12);
    expect(metrics.ctrPct).toBe(3.48);
    expect(metrics.expiringSoonCount).toBe(1);
    expect(metrics.openProposalsCount).toBe(4);
  });

  it("ranks top 5 districts ordered by active campaigns + revenue/clicks", () => {
    const districts = ["dhaka", "coxs-bazar", "sylhet", "bandarban", "rangamati", "khulna"];
    const campaigns = [
      // dhaka: 2 active, 25000 BDT
      {
        id: "c-dhaka-1",
        districtSlug: "dhaka",
        partnerId: "p1",
        status: "active",
        startsAt: new Date(now.getTime() - 2 * dayMs),
        endsAt: new Date(now.getTime() + 20 * dayMs),
      },
      {
        id: "c-dhaka-2",
        districtSlug: "dhaka",
        partnerId: "p2",
        status: "active",
        startsAt: new Date(now.getTime() - 2 * dayMs),
        endsAt: new Date(now.getTime() + 20 * dayMs),
      },
      // coxs-bazar: 2 active, 30000 BDT (higher revenue than dhaka!)
      {
        id: "c-cox-1",
        districtSlug: "coxs-bazar",
        partnerId: "p3",
        status: "active",
        startsAt: new Date(now.getTime() - 2 * dayMs),
        endsAt: new Date(now.getTime() + 20 * dayMs),
      },
      {
        id: "c-cox-2",
        districtSlug: "coxs-bazar",
        partnerId: "p4",
        status: "active",
        startsAt: new Date(now.getTime() - 2 * dayMs),
        endsAt: new Date(now.getTime() + 20 * dayMs),
      },
      // rest: 1 active each
      ...districts.slice(2).map((slug, idx) => ({
        id: `c-${slug}`,
        districtSlug: slug,
        partnerId: `p-extra-${idx}`,
        status: "active",
        startsAt: new Date(now.getTime() - 2 * dayMs),
        endsAt: new Date(now.getTime() + 20 * dayMs),
      })),
    ];

    const verifiedPayments = [
      { campaignId: "c-dhaka-1", amountBdt: 25000, status: "verified", createdAt: now },
      { campaignId: "c-cox-1", amountBdt: 30000, status: "verified", createdAt: now },
      { campaignId: "c-sylhet", amountBdt: 12000, status: "verified", createdAt: now },
      { campaignId: "c-bandarban", amountBdt: 8000, status: "verified", createdAt: now },
      { campaignId: "c-rangamati", amountBdt: 5000, status: "verified", createdAt: now },
      { campaignId: "c-khulna", amountBdt: 2000, status: "verified", createdAt: now },
    ];

    const events = [
      { campaignId: "c-dhaka-1", eventDate: "2026-12-27", impressions: 500, clicks: 40 },
      { campaignId: "c-cox-1", eventDate: "2026-12-27", impressions: 400, clicks: 25 },
    ];

    const metrics = computeExecutiveMetrics({
      campaigns,
      verifiedPayments,
      events,
      openProposalsCount: 1,
      partnerNamesById: {
        p1: "Dhaka Stay",
        p2: "Gulshan Dine",
        p3: "Coral Reef",
        p4: "Bay Bistro",
      },
      now,
    });

    expect(metrics.topDistricts).toHaveLength(5);
    expect(metrics.topDistricts.map((d) => d.districtSlug)).toEqual([
      "coxs-bazar",
      "dhaka",
      "sylhet",
      "bandarban",
      "rangamati",
    ]);
    expect(metrics.topDistricts[0]?.partnerNames).toEqual(["Coral Reef", "Bay Bistro"]);
    expect(metrics.topDistricts[1]?.clicks30d).toBe(40);
  });

  it("writes immutable audit log entries via writeAuditLog", async () => {
    const db = createAdminOpsMockDb();

    await writeAuditLog(db, {
      adminUserId: "11111111-1111-4111-8111-111111111111",
      action: "payment.approved",
      targetType: "boost_campaign",
      targetId: "camp-123",
      diffJson: { previousStatus: "pending_review", nextStatus: "active" },
      ipHash: "sha256-ip-hash",
    });

    await writeAuditLog(db, {
      action: "cron.completed",
      targetType: "cron_run",
      targetId: "run-1",
    });

    expect(db.store.audit_logs).toHaveLength(2);
    expect(db.store.audit_logs[0]).toMatchObject({
      adminUserId: "11111111-1111-4111-8111-111111111111",
      action: "payment.approved",
      targetType: "boost_campaign",
      targetId: "camp-123",
      diffJson: { previousStatus: "pending_review", nextStatus: "active" },
      ipHash: "sha256-ip-hash",
    });
    expect(db.store.audit_logs[1]).toMatchObject({
      adminUserId: null,
      action: "cron.completed",
      targetType: "cron_run",
      targetId: "run-1",
      diffJson: {},
      ipHash: "system",
    });
  });

  it("fetches KPIs, recentAuditLogs (up to 10), and sidebar nav badge counts from DB", async () => {
    const adminId = "11111111-1111-4111-8111-111111111111";
    const auditSeed = Array.from({ length: 12 }, (_, idx) => ({
      id: `audit-${idx + 1}`,
      adminUserId: adminId,
      action: `action.${idx + 1}`,
      targetType: "campaign",
      targetId: `target-${idx + 1}`,
      diffJson: {},
      ipHash: "hash",
      createdAt: new Date(now.getTime() - idx * 60_000),
    }));

    const db = createAdminOpsMockDb({
      admin_users: [{ id: adminId, name: "Owner Admin", email: "owner@64places.bd" }],
      partners: [{ id: "p1", nameEn: "Sundarban Eco Lodge" }],
      boost_campaigns: [
        {
          id: "c1",
          districtSlug: "khulna",
          partnerId: "p1",
          status: "active",
          startsAt: new Date(now.getTime() - 2 * dayMs),
          endsAt: new Date(now.getTime() + 5 * dayMs),
        },
        {
          id: "c2",
          districtSlug: "dhaka",
          partnerId: "p1",
          status: "pending_review",
          startsAt: null,
          endsAt: null,
        },
      ],
      payments: [
        {
          id: "pay1",
          campaignId: "c1",
          amountBdt: 6500,
          status: "verified",
          createdAt: now,
          verifiedAt: now,
        },
      ],
      placement_events_daily: [
        { campaignId: "c1", eventDate: "2026-12-27", impressions: 200, clicks: 10 },
      ],
      autonomous_proposals: [
        { id: "prop-1", status: "open" },
        { id: "prop-2", status: "open" },
        { id: "prop-3", status: "dismissed" },
      ],
      audit_logs: auditSeed,
    });

    const kpis = await getExecutiveKpis(db, now);
    expect(kpis.activeCampaigns).toBe(1);
    expect(kpis.pendingApprovals).toBe(1);
    expect(kpis.monthlyRevenueBdt).toBe(6500);
    expect(kpis.impressions30d).toBe(200);
    expect(kpis.clicks30d).toBe(10);
    expect(kpis.ctrPct).toBe(5);
    expect(kpis.expiringSoonCount).toBe(1);
    expect(kpis.openProposalsCount).toBe(2);
    expect(kpis.recentAuditLogs).toHaveLength(10);
    expect(kpis.recentAuditLogs[0]?.action).toBe("action.1");
    expect(kpis.recentAuditLogs[0]?.adminEmail).toBe("owner@64places.bd");

    const navCounts = await getAdminNavCounts(db);
    expect(navCounts).toEqual({
      pendingApprovals: 1,
      openProposals: 2,
    });
  });
});
