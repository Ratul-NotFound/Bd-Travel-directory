import { DEFAULT_MONETIZATION_PUBLIC_CONFIG } from "@64places/config";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  generateTrackingCode,
  getDb,
  isDbConfigured,
  resetDbCache,
  type DbLike,
} from "./client.js";
import { hashPassword, verifyPassword } from "./crypto.js";
import { recordPlacementEvent } from "./repos/analytics.js";
import {
  DuplicateTrxIdError,
  InvalidPackageError,
  SlotFullError,
  checkSlotAvailability,
  computeSlotAvailability,
  getPublicPlacementsForDistrict,
  submitPartnerApplication,
  verifyGatewayPayment,
} from "./repos/campaigns.js";
import { listActiveDistrictOverrides } from "./repos/overrides.js";
import { getPartnerStatusByTrackingCode } from "./repos/partners.js";
import {
  getPublicMonetizationSettings,
  listPricingPackages,
  stripMonetizationSecrets,
} from "./repos/settings.js";
import { buildSeedPricingPackages, seedDatabase } from "./seed.js";

function makeValidApplyPayload(overrides: Record<string, unknown> = {}) {
  return {
    districtSlug: "coxs-bazar",
    category: "hotel",
    slot: "stay-slot",
    durationDays: 30,
    nameEn: "Sea Crown Resort",
    nameBn: "সী ক্রাউন রিসোর্ট",
    taglineEn: "Oceanfront family stay near Kolatoli Beach",
    taglineBn: "কলাতলী সৈকতের পাশে সমুদ্রমুখী রিসোর্ট",
    addressEn: "Marine Drive, Kolatoli, Cox's Bazar",
    addressBn: "মেরিন ড্রাইভ, কলাতলী, কক্সবাজার",
    priceRangeBdt: "৳3,500 - ৳7,000",
    phone: "+8801711000000",
    whatsapp: "+8801711000000",
    mapsUrl: "https://maps.google.com/?q=21.4272,92.0058",
    websiteUrl: "https://example.com",
    imageUrl: "https://cdn.example.com/sea-crown.jpg",
    ownerName: "Karim Uddin",
    ownerEmail: "karim@example.com",
    ownerPhone: "+8801711000000",
    paymentProvider: "manual_bkash",
    trxId: "  ab12cd34 ",
    senderNumber: "01711000000",
    ...overrides,
  };
}

interface MockTableRows {
  pricing_packages: Record<string, unknown>[];
  partners: Record<string, unknown>[];
  boost_campaigns: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  placement_events_daily: Record<string, unknown>[];
  monetization_settings: Record<string, unknown>[];
  district_live_overrides: Record<string, unknown>[];
  admin_users: Record<string, unknown>[];
}

function getMockTableName(table: unknown): keyof MockTableRows {
  if (table && typeof table === "object") {
    const symbols = Object.getOwnPropertySymbols(table);
    for (const sym of symbols) {
      const val = (table as Record<symbol, unknown>)[sym];
      if (typeof val === "string" && val in ({} as Record<string, true>) === false) {
        if (
          val === "pricing_packages" ||
          val === "partners" ||
          val === "boost_campaigns" ||
          val === "payments" ||
          val === "placement_events_daily" ||
          val === "monetization_settings" ||
          val === "district_live_overrides" ||
          val === "admin_users"
        ) {
          return val;
        }
      }
    }
    const nameProp = (table as { _: { name?: string } })._?.name;
    if (nameProp) {
      return nameProp as keyof MockTableRows;
    }
  }
  throw new Error(`Unknown mock table: ${String(table)}`);
}

interface MockDbOptions {
  initial?: Partial<MockTableRows>;
  onInsertPaymentError?: Error;
  selectResponder?: (
    tableName: keyof MockTableRows,
    callIndex: number,
  ) => Record<string, unknown>[];
}

function createMockDb(options: MockDbOptions = {}) {
  const store: MockTableRows = {
    pricing_packages: [...(options.initial?.pricing_packages ?? [])],
    partners: [...(options.initial?.partners ?? [])],
    boost_campaigns: [...(options.initial?.boost_campaigns ?? [])],
    payments: [...(options.initial?.payments ?? [])],
    placement_events_daily: [...(options.initial?.placement_events_daily ?? [])],
    monetization_settings: [...(options.initial?.monetization_settings ?? [])],
    district_live_overrides: [...(options.initial?.district_live_overrides ?? [])],
    admin_users: [...(options.initial?.admin_users ?? [])],
  };

  let idCounter = 1;
  let selectCallCount = 0;
  const nextUuid = () => `00000000-0000-4000-8000-${String(idCounter++).padStart(12, "0")}`;

  const db = {
    store,
    select(fields?: Record<string, unknown>) {
      let targetTable: keyof MockTableRows | null = null;
      const joinedTables: Array<keyof MockTableRows> = [];
      const chain = {
        from(table: unknown) {
          targetTable = getMockTableName(table);
          return chain;
        },
        innerJoin(table: unknown) {
          joinedTables.push(getMockTableName(table));
          return chain;
        },
        leftJoin(table: unknown) {
          joinedTables.push(getMockTableName(table));
          return chain;
        },
        where() {
          return chain;
        },
        orderBy() {
          return chain;
        },
        limit() {
          return chain;
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            ((value: Record<string, unknown>[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          const idx = selectCallCount++;
          if (!targetTable) {
            return Promise.reject(new Error("Missing from(table)")).then(onfulfilled, onrejected);
          }
          let rows: Record<string, unknown>[];
          if (options.selectResponder) {
            rows = options.selectResponder(targetTable, idx);
          } else if (fields && joinedTables.length > 0 && targetTable === "boost_campaigns") {
            rows = store.boost_campaigns.map((campaign) => {
              const partner = store.partners.find((p) => p.id === campaign.partnerId);
              const pkg = store.pricing_packages.find((k) => k.id === campaign.packageId);
              return {
                campaign,
                partner,
                pricingPackage: pkg,
                ...campaign,
              };
            });
          } else {
            rows = [...store[targetTable]];
          }
          return Promise.resolve(rows).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    insert(table: unknown) {
      const tableName = getMockTableName(table);
      let valuesToInsert: Record<string, unknown>[] = [];
      let conflictAction: "none" | "nothing" | "update" = "none";
      let conflictUpdateSet: Record<string, unknown> | null = null;

      const applyInsert = () => {
        if (tableName === "payments" && options.onInsertPaymentError) {
          throw options.onInsertPaymentError;
        }
        const inserted: Record<string, unknown>[] = [];
        for (const rawRow of valuesToInsert) {
          const row: Record<string, unknown> = {
            ...(tableName !== "placement_events_daily" &&
            tableName !== "monetization_settings" &&
            !rawRow.id
              ? { id: nextUuid() }
              : {}),
            createdAt: rawRow.createdAt ?? new Date("2026-12-27T10:00:00Z"),
            updatedAt: rawRow.updatedAt ?? new Date("2026-12-27T10:00:00Z"),
            ...rawRow,
          };

          if (tableName === "placement_events_daily") {
            const existing = store.placement_events_daily.find(
              (r) => r.campaignId === row.campaignId && r.eventDate === row.eventDate,
            );
            if (existing && conflictAction === "update") {
              existing.impressions =
                Number(existing.impressions ?? 0) + Number(row.impressions ?? 0);
              existing.clicks = Number(existing.clicks ?? 0) + Number(row.clicks ?? 0);
              inserted.push(existing);
              continue;
            }
          }

          if (tableName === "monetization_settings") {
            const existing = store.monetization_settings.find((r) => r.key === row.key);
            if (existing) {
              if (conflictAction === "nothing") {
                continue;
              }
              if (conflictAction === "update" && conflictUpdateSet) {
                Object.assign(existing, conflictUpdateSet);
                inserted.push(existing);
                continue;
              }
            }
          }

          if (tableName === "pricing_packages") {
            const existing = store.pricing_packages.find((r) => r.slug === row.slug);
            if (existing) {
              if (conflictAction === "nothing") {
                continue;
              }
              if (conflictAction === "update") {
                Object.assign(existing, row);
                inserted.push(existing);
                continue;
              }
            }
          }

          if (tableName === "admin_users") {
            const existing = store.admin_users.find((r) => r.email === row.email);
            if (existing && conflictAction === "update") {
              Object.assign(existing, row);
              inserted.push(existing);
              continue;
            }
          }

          store[tableName].push(row);
          inserted.push(row);
        }
        return inserted;
      };

      const chain = {
        values(vals: Record<string, unknown> | Record<string, unknown>[]) {
          valuesToInsert = Array.isArray(vals) ? vals : [vals];
          return chain;
        },
        onConflictDoNothing() {
          conflictAction = "nothing";
          return chain;
        },
        onConflictDoUpdate(cfg: { set: Record<string, unknown> }) {
          conflictAction = "update";
          conflictUpdateSet = cfg.set;
          return chain;
        },
        returning() {
          return Promise.resolve().then(() => applyInsert());
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            ((value: Record<string, unknown>[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve()
            .then(() => applyInsert())
            .then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    update(table: unknown) {
      const tableName = getMockTableName(table);
      let patch: Record<string, unknown> = {};
      const applyUpdate = () => {
        const updated: Record<string, unknown>[] = [];
        for (const row of store[tableName]) {
          Object.assign(row, patch);
          updated.push(row);
        }
        return updated;
      };
      const chain = {
        set(vals: Record<string, unknown>) {
          patch = vals;
          return chain;
        },
        where() {
          return chain;
        },
        returning() {
          return Promise.resolve().then(() => applyUpdate());
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            ((value: Record<string, unknown>[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return Promise.resolve()
            .then(() => applyUpdate())
            .then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    delete(table: unknown) {
      const tableName = getMockTableName(table);
      const chain = {
        where() {
          return chain;
        },
        returning() {
          const removed = [...store[tableName]];
          store[tableName] = [];
          return Promise.resolve(removed);
        },
        then<TResult1 = unknown, TResult2 = never>(
          onfulfilled?:
            ((value: Record<string, unknown>[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          const removed = [...store[tableName]];
          store[tableName] = [];
          return Promise.resolve(removed).then(onfulfilled, onrejected);
        },
      };
      return chain;
    },
    async transaction<T>(fn: (tx: DbLike) => Promise<T>): Promise<T> {
      return fn(db as unknown as DbLike);
    },
  };

  return db as unknown as DbLike & { store: MockTableRows };
}

describe("@64places/db client & crypto", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
    resetDbCache();
  });

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    resetDbCache();
  });

  it("returns null from getDb() without throwing when DATABASE_URL is unset", () => {
    expect(isDbConfigured()).toBe(false);
    expect(getDb()).toBeNull();

    process.env.DATABASE_URL = "   ";
    expect(isDbConfigured()).toBe(false);
    expect(getDb()).toBeNull();
  });

  it("generates unambiguous uppercase tracking codes in 64P-YYYY-XXXXXX format", () => {
    const code1 = generateTrackingCode(new Date("2026-12-27T10:00:00Z"));
    const code2 = generateTrackingCode(new Date("2026-12-27T10:00:00Z"));
    expect(code1).toMatch(/^64P-2026-[A-Z0-9]{6}$/);
    expect(code2).toMatch(/^64P-2026-[A-Z0-9]{6}$/);
    expect(code1).not.toBe(code2);
  });

  it("hashes passwords with random salts and verifies timing-safely", () => {
    const hashA = hashPassword("StrongPass#2026");
    const hashB = hashPassword("StrongPass#2026");

    expect(hashA).not.toBe(hashB);
    expect(verifyPassword("StrongPass#2026", hashA)).toBe(true);
    expect(verifyPassword("StrongPass#2026", hashB)).toBe(true);
    expect(verifyPassword("WrongPass#2026", hashA)).toBe(false);
    expect(verifyPassword("StrongPass#2026", "malformed-hash")).toBe(false);
    expect(verifyPassword("", hashA)).toBe(false);
  });

  it("rejects non-hex and truncated scrypt hashes and salts without zero-byte bypass", () => {
    const validSalt = "00112233445566778899aabbccddeeff";
    const validHash = "ab".repeat(64);

    expect(verifyPassword("anything", `scrypt$16384$8$1$${validSalt}$zzzz`)).toBe(false);
    expect(verifyPassword("anything", `scrypt:16384:8:1:${validSalt}:zzzz`)).toBe(false);
    expect(
      verifyPassword("anything", `scrypt$16384$8$1$zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz$${validHash}`),
    ).toBe(false);
    expect(verifyPassword("anything", `scrypt$16384$8$1$${validSalt}$${"aa".repeat(16)}`)).toBe(
      false,
    );
    expect(verifyPassword("anything", `scrypt$16384$8$1$00112233$${validHash}`)).toBe(false);
  });
});

describe("@64places/db slot availability & partner application", () => {
  const now = new Date("2026-12-27T12:00:00Z");

  it("computes capacity and earliest nextAvailableAt when stay-slot (2) and hero-banner (1) are full", async () => {
    const earlierEnd = new Date("2027-01-05T00:00:00Z");
    const laterEnd = new Date("2027-01-20T00:00:00Z");

    const pureResult = computeSlotAvailability(
      [
        { status: "active", startsAt: new Date("2026-12-01T00:00:00Z"), endsAt: laterEnd },
        { status: "pending_review", startsAt: null, endsAt: earlierEnd },
        {
          status: "expired",
          startsAt: new Date("2026-11-01T00:00:00Z"),
          endsAt: new Date("2026-12-01T00:00:00Z"),
        },
        { status: "rejected", startsAt: null, endsAt: null },
        { status: "pending_payment", startsAt: null, endsAt: null },
      ],
      2,
      now,
    );

    expect(pureResult).toEqual({
      available: false,
      usedSlots: 2,
      maxSlots: 2,
      nextAvailableAt: earlierEnd,
    });

    const heroDb = createMockDb({
      initial: {
        boost_campaigns: [
          {
            id: "c1",
            districtSlug: "coxs-bazar",
            slot: "hero-banner",
            status: "active",
            startsAt: new Date("2026-12-10T00:00:00Z"),
            endsAt: earlierEnd,
          },
        ],
      },
    });

    const heroAvailability = await checkSlotAvailability(heroDb, "coxs-bazar", "hero-banner", now);
    expect(heroAvailability).toEqual({
      available: false,
      usedSlots: 1,
      maxSlots: 1,
      nextAvailableAt: earlierEnd,
    });
  });

  it("honors dynamic pricing_packages.maxSlotsPerDistrict = 3 when 2 slots are used", async () => {
    const db = createMockDb({
      initial: {
        pricing_packages: [
          {
            id: "pkg-stay-30",
            slug: "tier_a:stay-slot:30",
            districtTier: "tier_a",
            slot: "stay-slot",
            durationDays: 30,
            priceBdt: 4500,
            maxSlotsPerDistrict: 3,
            isActive: true,
          },
          {
            id: "pkg-stay-90",
            slug: "tier_a:stay-slot:90",
            districtTier: "tier_a",
            slot: "stay-slot",
            durationDays: 90,
            priceBdt: 11500,
            maxSlotsPerDistrict: 2,
            isActive: true,
          },
        ],
        boost_campaigns: [
          {
            id: "c1",
            districtSlug: "coxs-bazar",
            slot: "stay-slot",
            status: "active",
            startsAt: new Date("2026-12-01T00:00:00Z"),
            endsAt: new Date("2027-01-10T00:00:00Z"),
          },
          {
            id: "c2",
            districtSlug: "coxs-bazar",
            slot: "stay-slot",
            status: "pending_review",
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    const availability = await checkSlotAvailability(db, "coxs-bazar", "stay-slot", now);
    expect(availability).toEqual({
      available: true,
      usedSlots: 2,
      maxSlots: 3,
      nextAvailableAt: null,
    });

    const applied = await submitPartnerApplication(db, makeValidApplyPayload(), now);
    expect(applied.status).toBe("pending_review");
  });

  it("submits valid manual bKash application and rejects duplicate normalized trxId", async () => {
    const db = createMockDb({
      initial: {
        pricing_packages: [
          {
            id: "pkg-1",
            slug: "tier_a:stay-slot:30",
            nameEn: "Tier A Stay Slot 30d",
            nameBn: "টিয়ার এ স্টে স্লট ৩০ দিন",
            districtTier: "tier_a",
            slot: "stay-slot",
            durationDays: 30,
            priceBdt: 4500,
            maxSlotsPerDistrict: 2,
            featuresJson: [],
            isActive: true,
          },
        ],
      },
    });

    const result = await submitPartnerApplication(db, makeValidApplyPayload(), now);
    expect(result.trackingCode).toMatch(/^64P-2026-[A-Z0-9]{6}$/);
    expect(result.amountBdt).toBe(4500);
    expect(result.status).toBe("pending_review");
    expect(result.packageSlug).toBe("tier_a:stay-slot:30");
    expect(db.store.payments[0]?.trxId).toBe("AB12CD34");

    await expect(
      submitPartnerApplication(
        db,
        makeValidApplyPayload({
          trxId: "  aB 12cD34 ",
          nameEn: "Another Resort",
        }),
        now,
      ),
    ).rejects.toBeInstanceOf(DuplicateTrxIdError);
  });

  it("maps PostgreSQL 23505 unique violation on trx_id to DuplicateTrxIdError", async () => {
    const pgError = Object.assign(new Error("duplicate key value violates unique constraint"), {
      code: "23505",
    });
    const db = createMockDb({
      onInsertPaymentError: pgError,
      initial: {
        pricing_packages: [
          {
            id: "pkg-1",
            slug: "tier_a:stay-slot:30",
            districtTier: "tier_a",
            slot: "stay-slot",
            durationDays: 30,
            priceBdt: 4500,
            maxSlotsPerDistrict: 2,
            isActive: true,
          },
        ],
      },
    });

    await expect(submitPartnerApplication(db, makeValidApplyPayload(), now)).rejects.toBeInstanceOf(
      DuplicateTrxIdError,
    );
  });

  it("rejects unavailable package combos (hero-banner 90d) and full slots cleanly", async () => {
    const emptyDb = createMockDb();
    await expect(
      submitPartnerApplication(
        emptyDb,
        makeValidApplyPayload({ slot: "hero-banner", durationDays: 90 }),
        now,
      ),
    ).rejects.toBeInstanceOf(InvalidPackageError);

    const fullSlotDb = createMockDb({
      initial: {
        boost_campaigns: [
          {
            id: "c1",
            districtSlug: "coxs-bazar",
            slot: "stay-slot",
            status: "active",
            startsAt: new Date("2026-12-01T00:00:00Z"),
            endsAt: new Date("2027-01-10T00:00:00Z"),
          },
          {
            id: "c2",
            districtSlug: "coxs-bazar",
            slot: "stay-slot",
            status: "pending_review",
            startsAt: null,
            endsAt: null,
          },
        ],
      },
    });

    await expect(
      submitPartnerApplication(fullSlotDb, makeValidApplyPayload(), now),
    ).rejects.toBeInstanceOf(SlotFullError);
  });
});

describe("@64places/db placements, gateway verification, analytics, and settings", () => {
  const now = new Date("2026-12-27T12:00:00Z");

  it("returns public placements capped by SLOT_MAX_CAPACITY and strips secret keys", async () => {
    const stripped = stripMonetizationSecrets({
      adsense: {
        enabled: true,
        publisherId: "ca-pub-1234567890123456",
        density: "minimal",
        slotIds: {},
      },
      payments: { bkashNumber: "01711000000", sslcommerzStorePassword: "TOP_SECRET_PASSWORD" },
      internalWebhookSecret: "DO_NOT_LEAK",
    });

    expect(stripped.adsense.enabled).toBe(true);
    expect(stripped.payments.bkashNumber).toBe("01711000000");
    expect(JSON.stringify(stripped)).not.toContain("TOP_SECRET_PASSWORD");
    expect(JSON.stringify(stripped)).not.toContain("DO_NOT_LEAK");

    const partners = [1, 2, 3].map((i) => ({
      id: `00000000-0000-4000-8000-00000000000${i}`,
      districtSlug: "comilla",
      category: "hotel",
      nameEn: `Hotel ${i}`,
      nameBn: `হোটেল ${i}`,
      taglineEn: "Central stay",
      taglineBn: "কেন্দ্রীয় আবাসন",
      addressEn: "Kandirpar, Cumilla",
      addressBn: "কান্দিরপাড়, কুমিল্লা",
      priceRangeBdt: "৳2,500",
      phone: "+8801711000000",
      whatsapp: null,
      mapsUrl: null,
      websiteUrl: "https://example.com",
      imageUrl: null,
      verified: true,
    }));

    const db = createMockDb({
      initial: {
        partners,
        boost_campaigns: [1, 2, 3].map((i) => ({
          id: `11111111-1111-4111-8111-11111111111${i}`,
          partnerId: partners[i - 1]!.id,
          packageId: "pkg-1",
          districtSlug: "comilla",
          slot: "stay-slot",
          status: "active",
          priorityWeight: 100 - i,
          startsAt: new Date("2026-12-01T00:00:00Z"),
          endsAt: new Date("2027-01-20T00:00:00Z"),
        })),
        monetization_settings: [
          {
            key: "adsense",
            valueJson: {
              ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.adsense,
              enabled: true,
              publisherId: "ca-pub-1234567890123456",
              secretAdminToken: "LEAK_GUARD",
            },
          },
        ],
      },
    });

    const response = await getPublicPlacementsForDistrict(db, "comilla", now);
    expect(response.ok).toBe(true);
    expect(response.degraded).toBe(false);
    expect(response.placements["stay-slot"]).toHaveLength(2);
    expect(JSON.stringify(response.monetization)).not.toContain("LEAK_GUARD");

    const publicSettings = await getPublicMonetizationSettings(db);
    expect(publicSettings.adsense.enabled).toBe(true);
    expect(JSON.stringify(publicSettings)).not.toContain("LEAK_GUARD");
  });

  it("verifies gateway payments only when paidAmountBdt matches exact order amount", async () => {
    const db = createMockDb({
      initial: {
        partners: [{ id: "partner-1", verified: false }],
        pricing_packages: [{ id: "pkg-1", durationDays: 30 }],
        boost_campaigns: [
          {
            id: "camp-1",
            trackingCode: "64P-2026-AB12CD",
            partnerId: "partner-1",
            packageId: "pkg-1",
            districtSlug: "dhaka",
            slot: "stay-slot",
            status: "pending_payment",
          },
        ],
        payments: [
          {
            id: "pay-1",
            campaignId: "camp-1",
            provider: "sslcommerz",
            amountBdt: 4500,
            currency: "BDT",
            gatewayTranId: "SSLCZ-1001",
            status: "pending",
          },
        ],
      },
    });

    const mismatch = await verifyGatewayPayment(
      db,
      {
        gatewayTranId: "SSLCZ-1001",
        gatewayValId: "VAL-99",
        paidAmountBdt: 100,
        rawPayload: { status: "VALID" },
      },
      now,
    );
    expect(mismatch.ok).toBe(false);
    expect(db.store.payments[0]?.status).toBe("pending");

    const valid = await verifyGatewayPayment(
      db,
      {
        gatewayTranId: "SSLCZ-1001",
        gatewayValId: "VAL-99",
        paidAmountBdt: 4500,
        rawPayload: { status: "VALID", amount: "4500.00" },
      },
      now,
    );
    expect(valid).toEqual({
      ok: true,
      campaignId: "camp-1",
      trackingCode: "64P-2026-AB12CD",
      status: "pending_review",
    });
    expect(db.store.payments[0]?.status).toBe("verified");
    expect(db.store.boost_campaigns[0]?.status).toBe("pending_review");
  });

  it("records daily impressions/clicks atomically and resolves partner tracking status with CTR", async () => {
    const db = createMockDb({
      initial: {
        partners: [
          {
            id: "p1",
            districtSlug: "sylhet",
            category: "hotel",
            nameEn: "Tea Valley Inn",
            nameBn: "টি ভ্যালি ইন",
            verified: true,
          },
        ],
        pricing_packages: [
          {
            id: "pkg1",
            slug: "tier_a:stay-slot:30",
            nameEn: "Tier A Stay 30d",
            nameBn: "টিয়ার এ স্টে ৩০ দিন",
            durationDays: 30,
            priceBdt: 4500,
          },
        ],
        boost_campaigns: [
          {
            id: "c1",
            trackingCode: "64P-2026-SYL123",
            partnerId: "p1",
            packageId: "pkg1",
            districtSlug: "sylhet",
            slot: "stay-slot",
            status: "active",
            startsAt: new Date("2026-12-20T00:00:00Z"),
            endsAt: new Date("2027-01-19T00:00:00Z"),
          },
        ],
        payments: [
          {
            id: "pay1",
            campaignId: "c1",
            provider: "manual_bkash",
            amountBdt: 4500,
            currency: "BDT",
            status: "verified",
            verifiedAt: new Date("2026-12-20T01:00:00Z"),
          },
        ],
      },
    });

    await recordPlacementEvent(db, "c1", "impression", now);
    await recordPlacementEvent(db, "c1", "impression", now);
    await recordPlacementEvent(db, "c1", "click", now);

    expect(db.store.placement_events_daily).toHaveLength(1);
    expect(db.store.placement_events_daily[0]).toMatchObject({
      campaignId: "c1",
      eventDate: "2026-12-27",
      impressions: 2,
      clicks: 1,
    });

    const status = await getPartnerStatusByTrackingCode(db, " 64p-2026-syl123 ");
    expect(status).not.toBeNull();
    expect(status?.impressions).toBe(2);
    expect(status?.clicks).toBe(1);
    expect(status?.ctr).toBe(50);
    expect(status?.trackingCode).toBe("64P-2026-SYL123");
  });

  it("builds all 30 Tier A/B/C packages and seeds database idempotently", async () => {
    const packages = buildSeedPricingPackages();
    expect(packages).toHaveLength(30);

    const db = createMockDb();
    await seedDatabase(db, {
      seedAdmin: true,
      adminEmail: "owner@64places.com",
      adminPassword: "AdminPassword!2026",
    });

    expect(db.store.pricing_packages).toHaveLength(30);
    expect(db.store.monetization_settings).toHaveLength(4);
    expect(db.store.admin_users).toHaveLength(1);
    expect(
      verifyPassword("AdminPassword!2026", String(db.store.admin_users[0]?.passwordHash)),
    ).toBe(true);

    // Re-running seed must be idempotent
    await seedDatabase(db, {
      seedAdmin: true,
      adminEmail: "owner@64places.com",
      adminPassword: "AdminPassword!2026",
    });
    expect(db.store.pricing_packages).toHaveLength(30);
    expect(db.store.monetization_settings).toHaveLength(4);
    expect(db.store.admin_users).toHaveLength(1);
  });

  it("filters active district overrides by expiry and falls back cleanly for empty pricing packages", async () => {
    const db = createMockDb({
      initial: {
        district_live_overrides: [
          {
            id: "ov-1",
            districtSlug: "bandarban",
            overrideType: "permit_alert",
            titleEn: "Active notice",
            titleBn: "সক্রিয় নোটিশ",
            bodyEn: "Carry NID.",
            bodyBn: "এনআইডি রাখুন।",
            severity: "warning",
            active: true,
            expiresAt: new Date("2027-01-15T00:00:00Z"),
            createdAt: new Date("2026-12-27T01:00:00Z"),
          },
          {
            id: "ov-2",
            districtSlug: "bandarban",
            overrideType: "advisory",
            titleEn: "Expired notice",
            titleBn: "মেয়াদোত্তীর্ণ",
            bodyEn: "Old",
            bodyBn: "পুরাতন",
            severity: "info",
            active: true,
            expiresAt: new Date("2026-12-01T00:00:00Z"),
            createdAt: new Date("2026-11-01T00:00:00Z"),
          },
          {
            id: "ov-3",
            districtSlug: "bandarban",
            overrideType: "seasonal_notice",
            titleEn: "Inactive notice",
            titleBn: "নিষ্ক্রিয়",
            bodyEn: "Off",
            bodyBn: "বন্ধ",
            severity: "info",
            active: false,
            expiresAt: null,
            createdAt: new Date("2026-12-27T02:00:00Z"),
          },
        ],
      },
    });

    const overrides = await listActiveDistrictOverrides(db, "bandarban", now);
    expect(overrides).toHaveLength(1);
    expect(overrides[0]?.id).toBe("ov-1");

    const fallbackPackages = await listPricingPackages(db);
    expect(fallbackPackages).toHaveLength(30);
  });

  it("auto-activates gateway payment when partner is already verified and slot is open", async () => {
    const db = createMockDb({
      initial: {
        partners: [{ id: "partner-v", verified: true }],
        pricing_packages: [{ id: "pkg-v", durationDays: 30 }],
        boost_campaigns: [
          {
            id: "camp-v",
            trackingCode: "64P-2026-VER999",
            partnerId: "partner-v",
            packageId: "pkg-v",
            districtSlug: "sylhet",
            slot: "food-slot",
            status: "pending_payment",
          },
        ],
        payments: [
          {
            id: "pay-v",
            campaignId: "camp-v",
            provider: "sslcommerz",
            amountBdt: 4500,
            currency: "BDT",
            gatewayTranId: "SSLCZ-VER-1",
            status: "pending",
          },
        ],
      },
    });

    const res = await verifyGatewayPayment(
      db,
      {
        gatewayTranId: "SSLCZ-VER-1",
        gatewayValId: "VAL-VER-1",
        paidAmountBdt: 4500,
        rawPayload: { status: "VALID" },
      },
      now,
    );

    expect(res).toEqual({
      ok: true,
      campaignId: "camp-v",
      trackingCode: "64P-2026-VER999",
      status: "active",
    });
    expect(db.store.boost_campaigns[0]?.status).toBe("active");
    expect(db.store.boost_campaigns[0]?.startsAt).toEqual(now);
    expect(db.store.boost_campaigns[0]?.endsAt).toEqual(new Date("2027-01-26T12:00:00Z"));
  });

  it("rejects failed and refunded gateway payments without mutating status", async () => {
    for (const badStatus of ["failed", "refunded"] as const) {
      const db = createMockDb({
        initial: {
          partners: [{ id: "partner-bad", verified: true }],
          pricing_packages: [{ id: "pkg-bad", durationDays: 30 }],
          boost_campaigns: [
            {
              id: "camp-bad",
              trackingCode: "64P-2026-BAD111",
              partnerId: "partner-bad",
              packageId: "pkg-bad",
              districtSlug: "dhaka",
              slot: "stay-slot",
              status: "pending_payment",
            },
          ],
          payments: [
            {
              id: "pay-bad",
              campaignId: "camp-bad",
              provider: "sslcommerz",
              amountBdt: 4500,
              currency: "BDT",
              gatewayTranId: "SSLCZ-BAD-1",
              status: badStatus,
            },
          ],
        },
      });

      const res = await verifyGatewayPayment(
        db,
        {
          gatewayTranId: "SSLCZ-BAD-1",
          gatewayValId: "VAL-BAD-1",
          paidAmountBdt: 4500,
          rawPayload: { status: "VALID" },
        },
        now,
      );

      expect(res.ok).toBe(false);
      expect(db.store.payments[0]?.status).toBe(badStatus);
      expect(db.store.boost_campaigns[0]?.status).toBe("pending_payment");
    }
  });

  it("does not seed or overwrite admin user unless seedAdmin is explicitly true", async () => {
    const db = createMockDb();
    const summary = await seedDatabase(db, {
      seedAdmin: false,
      adminEmail: "owner@64places.com",
      adminPassword: "AdminPassword!2026",
    });

    expect(summary.adminSeeded).toBe(false);
    expect(db.store.admin_users).toHaveLength(0);
  });
});
