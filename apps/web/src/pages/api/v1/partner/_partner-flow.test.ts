import { DEFAULT_MONETIZATION_PUBLIC_CONFIG } from "@64places/config";
import {
  DuplicateTrxIdError,
  InvalidPackageError,
  SlotFullError,
  type DbLike,
  type PartnerTrackingStatus,
} from "@64places/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitStore } from "../../../../lib/rate-limit.js";
import { resolveRequestOrigin } from "../../../../lib/partner-api.js";
import {
  initiateSslcommerzSession,
  isSafeSslcommerzRedirectUrl,
  validateSslcommerzTransaction,
} from "../../../../lib/sslcommerz.js";
import { handleSslcommerzWebhookPost } from "../webhooks/sslcommerz.js";
import { handlePartnerApplyPost } from "./apply.js";
import { handlePartnerStatusGet } from "./status.js";

const SAMPLE_CAMPAIGN_UUID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_PAYMENT_UUID = "33333333-3333-4333-8333-333333333333";

function validBkashPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    districtSlug: "dhaka",
    category: "hotel",
    slot: "stay-slot",
    durationDays: 30,
    nameEn: "Dhaka Heritage Inn",
    taglineEn: "Boutique stay in Old Dhaka",
    addressEn: "24 Shankhari Bazar, Dhaka",
    priceRangeBdt: "৳3,500 - ৳6,000",
    phone: "+8801711000111",
    whatsapp: "+8801711000111",
    mapsUrl: "https://maps.google.com/?q=dhaka",
    websiteUrl: "https://dhakaheritage.example.com",
    ownerName: "Farhan Ahmed",
    ownerEmail: "farhan@example.com",
    ownerPhone: "+8801711000111",
    paymentProvider: "manual_bkash",
    trxId: "TRX9ABC123",
    senderNumber: "01711000111",
    ...overrides,
  };
}

beforeEach(() => {
  resetRateLimitStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetRateLimitStore();
});

describe("lib/sslcommerz", () => {
  it("initiates sandbox checkout session when configured", async () => {
    const fetchSpy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      expect(url).toBe("https://sandbox.sslcommerz.com/gwprocess/v4/api.php");
      expect(init?.method).toBe("POST");
      const bodyStr = String(init?.body ?? "");
      expect(bodyStr).toContain("tran_id=64P-2026-ABC123");
      expect(bodyStr).toContain("total_amount=4500");
      expect(bodyStr).toContain("currency=BDT");
      return new Response(
        JSON.stringify({
          status: "SUCCESS",
          GatewayPageURL: "https://sandbox.sslcommerz.com/EasyCheckOut/test-session",
          sessionkey: "SESSION123",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await initiateSslcommerzSession(
      {
        tranId: "64P-2026-ABC123",
        amountBdt: 4500,
        productName: "Tier A Flagship Stay Boost (30 Days)",
        customerName: "Farhan Ahmed",
        customerEmail: "farhan@example.com",
        customerPhone: "+8801711000111",
        successUrl: "https://64places.bd/en/partner/status?code=64P-2026-ABC123",
        failUrl: "https://64places.bd/en/partner/apply?payment=failed",
        cancelUrl: "https://64places.bd/en/partner/apply?payment=cancelled",
        ipnUrl: "https://64places.bd/api/v1/webhooks/sslcommerz",
      },
      {
        storeId: "store123",
        storePassword: "secret",
        sandbox: true,
        fetchImpl: fetchSpy as unknown as typeof fetch,
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.gatewayPageUrl).toBe(
        "https://sandbox.sslcommerz.com/EasyCheckOut/test-session",
      );
      expect(result.sessionKey).toBe("SESSION123");
    }
  });

  it("validates SSLCommerz transaction requiring VALID/VALIDATED and BDT currency", async () => {
    const validFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      expect(url).toContain(
        "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php",
      );
      return new Response(
        JSON.stringify({
          status: "VALID",
          tran_id: "64P-2026-ABC123",
          amount: "4500.00",
          currency: "BDT",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const validRes = await validateSslcommerzTransaction(
      "VAL123",
      { storeId: "store123", storePassword: "secret", sandbox: false },
      validFetch as unknown as typeof fetch,
    );
    expect(validRes.valid).toBe(true);
    expect(validRes.status).toBe("VALID");
    expect(validRes.amountBdt).toBe(4500);
    expect(validRes.currency).toBe("BDT");
    expect(validRes.tranId).toBe("64P-2026-ABC123");

    const usdFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          status: "VALID",
          tran_id: "64P-2026-ABC123",
          amount: "4500",
          currency: "USD",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const invalidCurrency = await validateSslcommerzTransaction(
      "VAL123",
      { storeId: "store123", storePassword: "secret", sandbox: false },
      usdFetch as unknown as typeof fetch,
    );
    expect(invalidCurrency.valid).toBe(false);
  });

  it("rejects non-SSLCommerz GatewayPageURL domains via isSafeSslcommerzRedirectUrl", async () => {
    expect(isSafeSslcommerzRedirectUrl("https://sandbox.sslcommerz.com/EasyCheckOut/abc")).toBe(
      true,
    );
    expect(isSafeSslcommerzRedirectUrl("https://sslcommerz.com/pay")).toBe(true);
    expect(isSafeSslcommerzRedirectUrl("https://evil.example/pay")).toBe(false);
    expect(isSafeSslcommerzRedirectUrl("https://notsslcommerz.com/pay")).toBe(false);
    expect(isSafeSslcommerzRedirectUrl("http://sandbox.sslcommerz.com/pay")).toBe(false);

    const untrustedFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          status: "SUCCESS",
          GatewayPageURL: "https://evil.example/pay",
          sessionkey: "SESSION_EVIL",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await initiateSslcommerzSession(
      {
        tranId: "64P-2026-EVIL1",
        amountBdt: 4500,
        productName: "Tier A Flagship Stay Boost (30 Days)",
        customerName: "Farhan Ahmed",
        customerPhone: "+8801711000111",
        successUrl: "https://64places.bd/en/partner/status?code=64P-2026-EVIL1",
        failUrl: "https://64places.bd/en/partner/apply?payment=failed",
        cancelUrl: "https://64places.bd/en/partner/apply?payment=cancelled",
        ipnUrl: "https://64places.bd/api/v1/webhooks/sslcommerz",
      },
      {
        storeId: "store123",
        storePassword: "secret",
        sandbox: true,
        fetchImpl: untrustedFetch as unknown as typeof fetch,
      },
    );

    expect(result.ok).toBe(false);
  });
});

describe("lib/partner-api resolveRequestOrigin", () => {
  it("ignores spoofed x-forwarded-host and x-forwarded-proto headers", () => {
    const req = new Request("https://64places.bd/api/v1/partner/apply", {
      method: "POST",
      headers: {
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "http",
      },
    });
    expect(resolveRequestOrigin(req)).toBe("https://64places.bd");

    const localReq = new Request("http://127.0.0.1:4321/api/v1/partner/apply", {
      method: "POST",
      headers: {
        "x-forwarded-host": "evil.example",
      },
    });
    expect(resolveRequestOrigin(localReq)).toBe("http://127.0.0.1:4321");
  });
});

describe("POST /api/v1/partner/apply", () => {
  it("returns 201 with trackingCode and pending_review for valid manual bKash submission", async () => {
    const fakeDb = {} as DbLike;
    const submitSpy = vi.fn(async () => ({
      trackingCode: "64P-2026-K9M2PQ",
      campaignId: SAMPLE_CAMPAIGN_UUID,
      paymentId: SAMPLE_PAYMENT_UUID,
      amountBdt: 4500,
      status: "pending_review" as const,
      packageSlug: "tier_a:stay-slot:30",
    }));

    const res = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.1",
        },
        body: JSON.stringify(validBkashPayload()),
      }),
      {
        getDb: () => fakeDb,
        submitPartnerApplication: submitSpy,
      },
    );

    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({
      ok: true,
      trackingCode: "64P-2026-K9M2PQ",
      campaignId: SAMPLE_CAMPAIGN_UUID,
      amountBdt: 4500,
      status: "pending_review",
    });
    expect(submitSpy).toHaveBeenCalledTimes(1);
  });

  it("returns 409 DUPLICATE_TRX_ID when whitespace/case TrxID collides", async () => {
    const fakeDb = {} as DbLike;
    const res = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.2",
        },
        body: JSON.stringify(validBkashPayload({ trxId: " trx 9a bc123 " })),
      }),
      {
        getDb: () => fakeDb,
        submitPartnerApplication: async (_db, input) => {
          const parsed = input as { trxId?: string };
          expect(parsed.trxId).toBe("TRX9ABC123");
          throw new DuplicateTrxIdError("TRX9ABC123");
        },
      },
    );

    expect(res.status).toBe(409);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = (await res.json()) as { ok: boolean; code: string; message: string };
    expect(json.ok).toBe(false);
    expect(json.code).toBe("DUPLICATE_TRX_ID");
  });

  it("returns 409 SLOT_FULL with nextAvailableAt when slot is at capacity", async () => {
    const fakeDb = {} as DbLike;
    const reopenDate = new Date("2027-01-15T00:00:00.000Z");

    const res = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.3",
        },
        body: JSON.stringify(validBkashPayload()),
      }),
      {
        getDb: () => fakeDb,
        submitPartnerApplication: async () => {
          throw new SlotFullError("dhaka", "stay-slot", 2, 2, reopenDate);
        },
      },
    );

    expect(res.status).toBe(409);
    const json = (await res.json()) as {
      ok: boolean;
      code: string;
      nextAvailableAt: string | null;
      message: string;
    };
    expect(json.ok).toBe(false);
    expect(json.code).toBe("SLOT_FULL");
    expect(json.nextAvailableAt).toBe("2027-01-15T00:00:00.000Z");
  });

  it("returns 400 when websiteUrl uses javascript: protocol or both EN/BN text are missing", async () => {
    const fakeDb = {} as DbLike;

    const xssRes = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.4",
        },
        body: JSON.stringify(validBkashPayload({ websiteUrl: "javascript:alert(1)" })),
      }),
      { getDb: () => fakeDb },
    );

    expect(xssRes.status).toBe(400);
    const xssJson = (await xssRes.json()) as { ok: boolean; code: string };
    expect(xssJson.ok).toBe(false);

    const missingTextRes = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.5",
        },
        body: JSON.stringify(validBkashPayload({ nameEn: "", nameBn: "" })),
      }),
      { getDb: () => fakeDb },
    );
    expect(missingTextRes.status).toBe(400);
  });

  it("returns 400 for INVALID_PACKAGE and complimentary provider, and 503 when DB is null", async () => {
    const dbNullRes = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.6",
        },
        body: JSON.stringify(validBkashPayload()),
      }),
      { getDb: () => null },
    );
    expect(dbNullRes.status).toBe(503);
    expect((await dbNullRes.json()).code).toBe("DB_UNAVAILABLE");

    const fakeDb = {} as DbLike;
    const compRes = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.7",
        },
        body: JSON.stringify(
          validBkashPayload({
            paymentProvider: "complimentary",
            trxId: undefined,
            senderNumber: undefined,
          }),
        ),
      }),
      { getDb: () => fakeDb },
    );
    expect(compRes.status).toBe(400);

    const invalidPkgRes = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.8",
        },
        body: JSON.stringify(validBkashPayload({ slot: "hero-banner", durationDays: 90 })),
      }),
      {
        getDb: () => fakeDb,
        submitPartnerApplication: async () => {
          throw new InvalidPackageError("Package tier_a:hero-banner:90 is not available");
        },
      },
    );
    expect(invalidPkgRes.status).toBe(400);
    expect((await invalidPkgRes.json()).code).toBe("INVALID_PACKAGE");
  });

  it("initiates SSLCommerz checkout and returns 201 pending_payment with paymentRedirectUrl", async () => {
    const fakeDb = {} as DbLike;
    const res = await handlePartnerApplyPost(
      new Request("https://64places.bd/api/v1/partner/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.9",
        },
        body: JSON.stringify(
          validBkashPayload({
            paymentProvider: "sslcommerz",
            trxId: undefined,
            senderNumber: undefined,
          }),
        ),
      }),
      {
        getDb: () => fakeDb,
        getPublicMonetizationSettings: async () => ({
          ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
          payments: {
            ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.payments,
            sslcommerzEnabled: true,
            sslcommerzSandbox: true,
          },
          seasonalSpotlight: {
            ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.seasonalSpotlight,
            featuredDistrictSlugs: [],
          },
        }),
        sslcommerzConfig: {
          storeId: "test-store",
          storePassword: "test-password",
          sandbox: true,
        },
        submitPartnerApplication: async () => ({
          trackingCode: "64P-2026-SSL999",
          campaignId: SAMPLE_CAMPAIGN_UUID,
          paymentId: SAMPLE_PAYMENT_UUID,
          amountBdt: 4500,
          status: "pending_payment",
          packageSlug: "tier_a:stay-slot:30",
        }),
        initiateSslcommerzSession: async () => ({
          ok: true,
          gatewayPageUrl: "https://sandbox.sslcommerz.com/EasyCheckOut/ssl999",
          sessionKey: "SESS999",
          raw: { status: "SUCCESS" },
        }),
      },
    );

    expect(res.status).toBe(201);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({
      ok: true,
      trackingCode: "64P-2026-SSL999",
      campaignId: SAMPLE_CAMPAIGN_UUID,
      amountBdt: 4500,
      status: "pending_payment",
      paymentRedirectUrl: "https://sandbox.sslcommerz.com/EasyCheckOut/ssl999",
    });
  });

  it("enforces 10 requests per 60s sliding window rate limit", async () => {
    const fakeDb = {} as DbLike;
    const statuses: number[] = [];
    let retryAfter: string | null = null;

    for (let i = 0; i < 11; i += 1) {
      const res = await handlePartnerApplyPost(
        new Request("https://64places.bd/api/v1/partner/apply", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "203.0.113.88",
          },
          body: JSON.stringify(validBkashPayload({ trxId: `TRX9ABC1${i}` })),
        }),
        {
          getDb: () => fakeDb,
          nowMs: 1_700_000_000_000 + i * 100,
          submitPartnerApplication: async () => ({
            trackingCode: `64P-2026-RL000${i}`,
            campaignId: SAMPLE_CAMPAIGN_UUID,
            paymentId: SAMPLE_PAYMENT_UUID,
            amountBdt: 4500,
            status: "pending_review",
            packageSlug: "tier_a:stay-slot:30",
          }),
        },
      );
      statuses.push(res.status);
      retryAfter = res.headers.get("Retry-After");
    }

    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(201));
    expect(statuses[10]).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });
});

describe("POST /api/v1/webhooks/sslcommerz", () => {
  it("rejects mismatched amount (100 vs 4500 order) with 400", async () => {
    const fakeDb = {} as DbLike;
    const verifySpy = vi.fn(async () => ({
      ok: false as const,
      reason: "Paid amount does not match order amount",
    }));

    // Case 1: validation API returns 100 while DB order is 4500 -> verifyGatewayPayment rejects
    const res1 = await handleSslcommerzWebhookPost(
      new Request("https://64places.bd/api/v1/webhooks/sslcommerz", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          val_id: "VAL-TAMPER-100",
          tran_id: "64P-2026-SSL999",
          amount: "100",
          currency: "BDT",
          status: "VALID",
        }).toString(),
      }),
      {
        getDb: () => fakeDb,
        validateTransaction: async () => ({
          valid: true,
          status: "VALID",
          amountBdt: 100,
          currency: "BDT",
          tranId: "64P-2026-SSL999",
          raw: { status: "VALID", amount: "100" },
        }),
        verifyGatewayPayment: verifySpy,
      },
    );
    expect(res1.status).toBe(400);
    expect(verifySpy).toHaveBeenCalledTimes(1);

    // Case 2: IPN claims 100 while validation API says 4500 -> rejected before DB mutation
    const verifySpy2 = vi.fn();
    const res2 = await handleSslcommerzWebhookPost(
      new Request("https://64places.bd/api/v1/webhooks/sslcommerz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          val_id: "VAL-MISMATCH",
          tran_id: "64P-2026-SSL999",
          amount: "100",
          currency: "BDT",
          status: "VALID",
        }),
      }),
      {
        getDb: () => fakeDb,
        validateTransaction: async () => ({
          valid: true,
          status: "VALID",
          amountBdt: 4500,
          currency: "BDT",
          tranId: "64P-2026-SSL999",
          raw: { status: "VALID", amount: "4500" },
        }),
        verifyGatewayPayment: verifySpy2,
      },
    );
    expect(res2.status).toBe(400);
    expect(verifySpy2).not.toHaveBeenCalled();
  });

  it("rejects invalid val_id with 400", async () => {
    const fakeDb = {} as DbLike;
    const res = await handleSslcommerzWebhookPost(
      new Request("https://64places.bd/api/v1/webhooks/sslcommerz", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          val_id: "VAL-INVALID",
          tran_id: "64P-2026-SSL999",
          amount: "4500",
          currency: "BDT",
          status: "VALID",
        }).toString(),
      }),
      {
        getDb: () => fakeDb,
        validateTransaction: async () => ({
          valid: false,
          status: "INVALID_TRANSACTION",
          amountBdt: null,
          currency: null,
          tranId: null,
          raw: { status: "INVALID_TRANSACTION" },
        }),
      },
    );

    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; code: string };
    expect(json.ok).toBe(false);
    expect(json.code).toBe("INVALID_TRANSACTION");
  });

  it("returns 200 on validated VALID BDT payment", async () => {
    const fakeDb = {} as DbLike;
    const verifySpy = vi.fn(async () => ({
      ok: true as const,
      campaignId: SAMPLE_CAMPAIGN_UUID,
      trackingCode: "64P-2026-SSL999",
      status: "pending_review",
    }));

    const res = await handleSslcommerzWebhookPost(
      new Request("https://64places.bd/api/v1/webhooks/sslcommerz", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          val_id: "VAL-OK-4500",
          tran_id: "64P-2026-SSL999",
          amount: "4500",
          currency: "BDT",
          status: "VALID",
        }).toString(),
      }),
      {
        getDb: () => fakeDb,
        validateTransaction: async () => ({
          valid: true,
          status: "VALID",
          amountBdt: 4500,
          currency: "BDT",
          tranId: "64P-2026-SSL999",
          raw: { status: "VALID", tran_id: "64P-2026-SSL999", amount: "4500", currency: "BDT" },
        }),
        verifyGatewayPayment: verifySpy,
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({
      ok: true,
      campaignId: SAMPLE_CAMPAIGN_UUID,
      trackingCode: "64P-2026-SSL999",
      status: "pending_review",
    });
    expect(verifySpy).toHaveBeenCalledWith(fakeDb, {
      gatewayTranId: "64P-2026-SSL999",
      gatewayValId: "VAL-OK-4500",
      paidAmountBdt: 4500,
      rawPayload: {
        status: "VALID",
        tran_id: "64P-2026-SSL999",
        amount: "4500",
        currency: "BDT",
      },
    });
  });

  it("syncs sandbox mode from monetization.payments.sslcommerzSandbox when validating IPN", async () => {
    const fakeDb = {} as DbLike;
    const requestedUrls: string[] = [];
    const fetchSpy = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(url);
      return new Response(
        JSON.stringify({
          status: "VALID",
          tran_id: "64P-2026-SBX100",
          amount: "4500",
          currency: "BDT",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const verifySpy = vi.fn(async () => ({
      ok: true as const,
      campaignId: SAMPLE_CAMPAIGN_UUID,
      trackingCode: "64P-2026-SBX100",
      status: "pending_review",
    }));

    const res = await handleSslcommerzWebhookPost(
      new Request("https://64places.bd/api/v1/webhooks/sslcommerz", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          val_id: "VAL-SBX-100",
          tran_id: "64P-2026-SBX100",
          amount: "4500",
          currency: "BDT",
          status: "VALID",
        }).toString(),
      }),
      {
        getDb: () => fakeDb,
        getPublicMonetizationSettings: async () => ({
          ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
          payments: {
            ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.payments,
            sslcommerzEnabled: true,
            sslcommerzSandbox: true,
          },
          seasonalSpotlight: {
            ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.seasonalSpotlight,
            featuredDistrictSlugs: [],
          },
        }),
        sslcommerzConfig: {
          storeId: "test-store",
          storePassword: "test-password",
        },
        fetchImpl: fetchSpy as unknown as typeof fetch,
        verifyGatewayPayment: verifySpy,
      },
    );

    expect(res.status).toBe(200);
    expect(requestedUrls[0]).toContain(
      "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php",
    );
    expect(verifySpy).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/v1/partner/status", () => {
  it("returns 400 for missing or malformed tracking codes", async () => {
    const missingRes = await handlePartnerStatusGet(
      new Request("https://64places.bd/api/v1/partner/status"),
    );
    expect(missingRes.status).toBe(400);

    const badRes = await handlePartnerStatusGet(
      new Request("https://64places.bd/api/v1/partner/status?code=BAD-CODE"),
    );
    expect(badRes.status).toBe(400);
    expect(badRes.headers.get("Cache-Control")).toBe("no-store");
    expect(badRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  it("returns 404 for unknown tracking code", async () => {
    const fakeDb = {} as DbLike;
    const res = await handlePartnerStatusGet(
      new Request("https://64places.bd/api/v1/partner/status?code=64p-2026-missing1"),
      {
        getDb: () => fakeDb,
        getPartnerStatusByTrackingCode: async (_db, code) => {
          expect(code).toBe("64P-2026-MISSING1");
          return null;
        },
      },
    );

    expect(res.status).toBe(404);
    const json = (await res.json()) as { ok: boolean; code: string };
    expect(json.ok).toBe(false);
    expect(json.code).toBe("NOT_FOUND");
  });

  it("returns 200 with status, dates, and live impression/click/CTR metrics on match", async () => {
    const fakeDb = {} as DbLike;
    const sampleStatus: PartnerTrackingStatus = {
      trackingCode: "64P-2026-K9M2PQ",
      campaignId: SAMPLE_CAMPAIGN_UUID,
      districtSlug: "dhaka",
      slot: "stay-slot",
      status: "active",
      rejectionReason: null,
      startsAt: new Date("2026-12-01T00:00:00.000Z"),
      endsAt: new Date("2026-12-31T00:00:00.000Z"),
      createdAt: new Date("2026-11-30T10:00:00.000Z"),
      partner: {
        id: "22222222-2222-4222-8222-222222222222",
        nameEn: "Dhaka Heritage Inn",
        nameBn: "ঢাকা হেরিটেজ ইন",
        category: "hotel",
        verified: true,
      },
      packageInfo: {
        slug: "tier_a:stay-slot:30",
        nameEn: "Tier A Flagship · Stay Boost (30 Days)",
        nameBn: "টিয়ার এ ফ্ল্যাগশিপ · আবাসন বুস্ট (৩০ দিন)",
        durationDays: 30,
        priceBdt: 4500,
      },
      payment: {
        provider: "manual_bkash",
        amountBdt: 4500,
        currency: "BDT",
        status: "verified",
        verifiedAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      impressions: 1200,
      clicks: 48,
      ctr: 4,
    };

    const res = await handlePartnerStatusGet(
      new Request("https://64places.bd/api/v1/partner/status?code=%2064p-2026-k9m2pq%20"),
      {
        getDb: () => fakeDb,
        getPartnerStatusByTrackingCode: async () => sampleStatus,
      },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const json = (await res.json()) as Record<string, unknown>;
    expect(json.ok).toBe(true);
    expect(json.trackingCode).toBe("64P-2026-K9M2PQ");
    expect(json.status).toBe("active");
    expect(json.impressions).toBe(1200);
    expect(json.clicks).toBe(48);
    expect(json.ctr).toBe(4);
    expect(json.startsAt).toBe("2026-12-01T00:00:00.000Z");
    expect(json.endsAt).toBe("2026-12-31T00:00:00.000Z");
  });
});
