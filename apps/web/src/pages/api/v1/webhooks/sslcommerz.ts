import {
  getPublicMonetizationSettings,
  verifyGatewayPayment,
  type DbLike,
  type VerifyGatewayPaymentResult,
} from "@64places/db";
import { SslcommerzIpnPayloadSchema, type MonetizationSettings } from "@64places/schema";
import type { APIRoute } from "astro";
import { TimeoutError, withTimeout } from "../../../../lib/db-timeout.js";
import { partnerJsonResponse, readBoundedTextBody } from "../../../../lib/partner-api.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";
import {
  validateSslcommerzTransaction,
  type SslcommerzConfig,
  type SslcommerzValidationResult,
} from "../../../../lib/sslcommerz.js";

export const prerender = false;

const MAX_WEBHOOK_BODY_BYTES = 32 * 1024;
const WEBHOOK_DB_TIMEOUT_MS = 5000;

export interface SslcommerzWebhookRouteDeps {
  getDb?: () => DbLike | null;
  getPublicMonetizationSettings?: (db: DbLike) => Promise<MonetizationSettings>;
  validateTransaction?: (
    valId: string,
    config?: SslcommerzConfig,
    fetchImpl?: typeof fetch,
  ) => Promise<SslcommerzValidationResult>;
  verifyGatewayPayment?: (
    db: DbLike,
    params: {
      gatewayTranId: string;
      gatewayValId: string;
      paidAmountBdt: number;
      rawPayload: Record<string, unknown>;
    },
    now?: Date,
  ) => Promise<VerifyGatewayPaymentResult>;
  sslcommerzConfig?: SslcommerzConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function parseWebhookBody(rawText: string, contentType: string): unknown | null {
  const normalizedType = contentType.toLowerCase();
  if (normalizedType.includes("application/json")) {
    try {
      return JSON.parse(rawText);
    } catch {
      return null;
    }
  }

  if (normalizedType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawText);
    const out: Record<string, string> = {};
    params.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }

  // Fallback: try JSON first, then form-urlencoded if content-type was omitted.
  try {
    return JSON.parse(rawText);
  } catch {
    const params = new URLSearchParams(rawText);
    const out: Record<string, string> = {};
    params.forEach((value, key) => {
      out[key] = value;
    });
    return Object.keys(out).length > 0 ? out : null;
  }
}

/**
 * Handles server-validated `POST /api/v1/webhooks/sslcommerz` IPN notifications,
 * verifying `val_id` against SSLCommerz and enforcing exact BDT order amount matching.
 */
export async function handleSslcommerzWebhookPost(
  request: Request,
  deps: SslcommerzWebhookRouteDeps = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return partnerJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
    );
  }

  const bodyResult = await readBoundedTextBody(request, MAX_WEBHOOK_BODY_BYTES);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const contentType = request.headers.get("content-type") ?? "";
  const rawPayload = parseWebhookBody(bodyResult.text, contentType);
  if (typeof rawPayload !== "object" || rawPayload === null || Array.isArray(rawPayload)) {
    return partnerJsonResponse(
      { ok: false, code: "INVALID_IPN_PAYLOAD", message: "Malformed IPN payload." },
      400,
    );
  }

  const parsed = SslcommerzIpnPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "INVALID_IPN_PAYLOAD",
        message: parsed.error.issues[0]?.message ?? "Malformed IPN payload.",
      },
      400,
    );
  }

  const ipn = parsed.data;
  if (ipn.currency.trim().toUpperCase() !== "BDT") {
    return partnerJsonResponse(
      { ok: false, code: "INVALID_CURRENCY", message: "Only BDT payments are accepted." },
      400,
    );
  }

  const ipnAmount = typeof ipn.amount === "number" ? ipn.amount : Number(String(ipn.amount).trim());
  if (!Number.isFinite(ipnAmount) || ipnAmount <= 0) {
    return partnerJsonResponse(
      { ok: false, code: "INVALID_AMOUNT", message: "IPN amount must be a positive number." },
      400,
    );
  }

  const resolveDb = deps.getDb ?? getRuntimeDb;
  let db: DbLike | null = null;
  try {
    db = resolveDb();
  } catch {
    db = null;
  }

  if (!db) {
    return partnerJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured yet." },
      503,
    );
  }

  const timeoutMs = deps.timeoutMs ?? WEBHOOK_DB_TIMEOUT_MS;
  const fetchMonetization = deps.getPublicMonetizationSettings ?? getPublicMonetizationSettings;
  let monetization: MonetizationSettings | null = null;
  if (
    deps.getPublicMonetizationSettings ||
    typeof (db as { select?: unknown }).select === "function"
  ) {
    try {
      monetization = await withTimeout(fetchMonetization(db), timeoutMs);
    } catch (err) {
      if (err instanceof TimeoutError) {
        return partnerJsonResponse(
          { ok: false, code: "DB_TIMEOUT", message: "Unable to load gateway settings." },
          503,
        );
      }
      return partnerJsonResponse(
        { ok: false, code: "SERVER_ERROR", message: "Unable to load gateway settings." },
        503,
      );
    }
  }

  const validateTx = deps.validateTransaction ?? validateSslcommerzTransaction;
  const validation = await validateTx(
    ipn.val_id,
    {
      ...deps.sslcommerzConfig,
      sandbox: deps.sslcommerzConfig?.sandbox ?? monetization?.payments.sslcommerzSandbox,
    },
    deps.fetchImpl,
  );
  if (!validation.valid || validation.amountBdt === null || validation.tranId === null) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "INVALID_TRANSACTION",
        message: "SSLCommerz transaction validation failed.",
      },
      400,
    );
  }

  if (validation.tranId !== ipn.tran_id.trim()) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "TRAN_ID_MISMATCH",
        message: "Validated transaction ID does not match IPN payload.",
      },
      400,
    );
  }

  if (
    Math.round(validation.amountBdt) !== Math.round(ipnAmount) ||
    validation.amountBdt !== ipnAmount
  ) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "AMOUNT_MISMATCH",
        message: "Validated transaction amount does not match IPN amount.",
      },
      400,
    );
  }

  const verifyPayment = deps.verifyGatewayPayment ?? verifyGatewayPayment;

  let verifyResult: VerifyGatewayPaymentResult;
  try {
    verifyResult = await withTimeout(
      verifyPayment(db, {
        gatewayTranId: validation.tranId,
        gatewayValId: ipn.val_id.trim(),
        paidAmountBdt: validation.amountBdt,
        rawPayload: validation.raw,
      }),
      timeoutMs,
    );
  } catch (err) {
    return partnerJsonResponse(
      {
        ok: false,
        code: err instanceof TimeoutError ? "DB_TIMEOUT" : "SERVER_ERROR",
        message: "Unable to verify gateway payment.",
      },
      503,
    );
  }

  if (!verifyResult.ok) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "PAYMENT_VERIFICATION_FAILED",
        message: verifyResult.reason,
      },
      400,
    );
  }

  return partnerJsonResponse(
    {
      ok: true,
      campaignId: verifyResult.campaignId,
      trackingCode: verifyResult.trackingCode,
      status: verifyResult.status,
    },
    200,
  );
}

export const POST: APIRoute = async ({ request }) => handleSslcommerzWebhookPost(request);

export const ALL: APIRoute = async ({ request }) => handleSslcommerzWebhookPost(request);
