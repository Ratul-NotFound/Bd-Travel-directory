import {
  DuplicateTrxIdError,
  InvalidPackageError,
  SlotFullError,
  getPublicMonetizationSettings,
  submitPartnerApplication,
  type DbLike,
  type SubmitPartnerApplicationResult,
} from "@64places/db";
import { PartnerApplyInputSchema, type MonetizationSettings } from "@64places/schema";
import type { APIRoute } from "astro";
import { ZodError } from "zod";
import { getClientIp } from "../../../../../../../functions/api/_shared.js";
import { TimeoutError, withTimeout } from "../../../../lib/db-timeout.js";
import {
  partnerJsonResponse,
  readBoundedTextBody,
  resolveRequestOrigin,
} from "../../../../lib/partner-api.js";
import { checkSlidingWindowRateLimit, hashIpForRateLimit } from "../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";
import {
  initiateSslcommerzSession,
  isSslcommerzConfigured,
  type InitiateSslcommerzParams,
  type InitiateSslcommerzResult,
  type SslcommerzConfig,
} from "../../../../lib/sslcommerz.js";

export const prerender = false;

const MAX_APPLY_BODY_BYTES = 16 * 1024;
const APPLY_RATE_LIMIT = 10;
const APPLY_WINDOW_MS = 60_000;
const APPLY_DB_TIMEOUT_MS = 5000;

const OPTIONAL_STRING_FIELDS = [
  "nameEn",
  "nameBn",
  "taglineEn",
  "taglineBn",
  "addressEn",
  "addressBn",
  "whatsapp",
  "mapsUrl",
  "websiteUrl",
  "imageUrl",
  "ownerEmail",
  "trxId",
  "senderNumber",
] as const;

export interface PartnerApplyRouteDeps {
  getDb?: () => DbLike | null;
  submitPartnerApplication?: (
    db: DbLike,
    rawInput: unknown,
    now?: Date,
  ) => Promise<SubmitPartnerApplicationResult>;
  getPublicMonetizationSettings?: (db: DbLike) => Promise<MonetizationSettings>;
  initiateSslcommerzSession?: (
    params: InitiateSslcommerzParams,
    config?: SslcommerzConfig,
  ) => Promise<InitiateSslcommerzResult>;
  sslcommerzConfig?: SslcommerzConfig;
  timeoutMs?: number;
  nowMs?: number;
  siteOrigin?: string;
}

function normalizeOptionalBodyFields(raw: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = { ...raw };
  for (const field of OPTIONAL_STRING_FIELDS) {
    const val = normalized[field];
    if (typeof val === "string" && val.trim() === "") {
      normalized[field] = undefined;
    }
  }
  if (typeof normalized.durationDays === "string" && normalized.durationDays.trim() !== "") {
    const parsedNum = Number(normalized.durationDays.trim());
    if (Number.isInteger(parsedNum)) {
      normalized.durationDays = parsedNum;
    }
  }
  return normalized;
}

/**
 * Handles `POST /api/v1/partner/apply` with IP-hashed rate limiting, 16 KB cap,
 * Zod validation, atomic DB submission, and optional SSLCommerz checkout initiation.
 */
export async function handlePartnerApplyPost(
  request: Request,
  deps: PartnerApplyRouteDeps = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return partnerJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
    );
  }

  const bodyResult = await readBoundedTextBody(request, MAX_APPLY_BODY_BYTES);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const nowMs = deps.nowMs ?? Date.now();
  const clientIp = getClientIp(request);
  const bucketKey = `partner-apply:${hashIpForRateLimit(clientIp)}`;
  const rateLimit = checkSlidingWindowRateLimit(
    bucketKey,
    APPLY_RATE_LIMIT,
    APPLY_WINDOW_MS,
    nowMs,
  );
  if (!rateLimit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rateLimit.resetAtMs - nowMs) / 1000));
    return partnerJsonResponse(
      { ok: false, code: "RATE_LIMIT_EXCEEDED", message: "Too many submissions. Please wait." },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(bodyResult.text);
  } catch {
    return partnerJsonResponse(
      { ok: false, code: "INVALID_JSON", message: "Request body must be valid JSON." },
      400,
    );
  }

  if (typeof parsedJson !== "object" || parsedJson === null || Array.isArray(parsedJson)) {
    return partnerJsonResponse(
      { ok: false, code: "INVALID_JSON", message: "Request body must be a JSON object." },
      400,
    );
  }

  const rawRecord = parsedJson as Record<string, unknown>;
  const localeHint = rawRecord.lang === "bn" ? "bn" : "en";
  const normalizedRecord = normalizeOptionalBodyFields(rawRecord);
  const validated = PartnerApplyInputSchema.safeParse(normalizedRecord);
  if (!validated.success) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        message: validated.error.issues[0]?.message ?? "Validation failed.",
        issues: validated.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      400,
    );
  }

  const input = validated.data;
  if (input.paymentProvider === "complimentary" || input.paymentProvider === "stripe") {
    return partnerJsonResponse(
      {
        ok: false,
        code: "UNSUPPORTED_PAYMENT_PROVIDER",
        message: "Selected payment provider is not available for self-serve applications.",
      },
      400,
    );
  }

  const resolveDb = deps.getDb ?? getRuntimeDb;
  const submitApp = deps.submitPartnerApplication ?? submitPartnerApplication;
  const fetchMonetization = deps.getPublicMonetizationSettings ?? getPublicMonetizationSettings;
  const initiateGateway = deps.initiateSslcommerzSession ?? initiateSslcommerzSession;
  const timeoutMs = deps.timeoutMs ?? APPLY_DB_TIMEOUT_MS;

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

  let monetization: MonetizationSettings | null = null;
  if (input.paymentProvider === "sslcommerz") {
    try {
      monetization = await withTimeout(fetchMonetization(db), timeoutMs);
    } catch {
      return partnerJsonResponse(
        {
          ok: false,
          code: "GATEWAY_CHECK_FAILED",
          message: "Unable to verify SSLCommerz availability.",
        },
        503,
      );
    }

    if (
      !monetization.payments.sslcommerzEnabled ||
      !isSslcommerzConfigured(deps.sslcommerzConfig)
    ) {
      return partnerJsonResponse(
        {
          ok: false,
          code: "SSLCOMMERZ_UNAVAILABLE",
          message: "SSLCommerz checkout is currently unavailable.",
        },
        400,
      );
    }
  }

  let result: SubmitPartnerApplicationResult;
  try {
    result = await withTimeout(submitApp(db, input, new Date(nowMs)), timeoutMs);
  } catch (err) {
    if (err instanceof DuplicateTrxIdError) {
      return partnerJsonResponse(
        { ok: false, code: "DUPLICATE_TRX_ID", message: err.message },
        409,
      );
    }
    if (err instanceof SlotFullError) {
      return partnerJsonResponse(
        {
          ok: false,
          code: "SLOT_FULL",
          nextAvailableAt: err.nextAvailableAt ? err.nextAvailableAt.toISOString() : null,
          usedSlots: err.usedSlots,
          maxSlots: err.maxSlots,
          message: err.message,
        },
        409,
      );
    }
    if (err instanceof InvalidPackageError) {
      return partnerJsonResponse({ ok: false, code: "INVALID_PACKAGE", message: err.message }, 400);
    }
    if (err instanceof ZodError) {
      return partnerJsonResponse(
        {
          ok: false,
          code: "VALIDATION_ERROR",
          message: err.issues[0]?.message ?? "Invalid input.",
        },
        400,
      );
    }
    if (err instanceof TimeoutError) {
      return partnerJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Request timed out. Please try again." },
        503,
      );
    }
    return partnerJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to process partner application." },
      500,
    );
  }

  if (input.paymentProvider === "sslcommerz") {
    const origin = resolveRequestOrigin(request, deps.siteOrigin);
    const trackingParam = encodeURIComponent(result.trackingCode);
    const districtParam = encodeURIComponent(input.districtSlug);
    const session = await initiateGateway(
      {
        tranId: result.trackingCode,
        amountBdt: result.amountBdt,
        productName: `CholoBangla ${input.slot} (${input.durationDays}d) - ${input.districtSlug}`,
        customerName: input.ownerName,
        customerEmail: input.ownerEmail,
        customerPhone: input.ownerPhone,
        customerAddress: input.addressEn || input.addressBn,
        customerCity: input.districtSlug,
        successUrl: `${origin}/${localeHint}/partner/status?code=${trackingParam}&gateway=success`,
        failUrl: `${origin}/${localeHint}/partner/apply?district=${districtParam}&payment=failed&code=${trackingParam}`,
        cancelUrl: `${origin}/${localeHint}/partner/apply?district=${districtParam}&payment=cancelled&code=${trackingParam}`,
        ipnUrl: `${origin}/api/v1/webhooks/sslcommerz`,
      },
      {
        ...deps.sslcommerzConfig,
        sandbox: deps.sslcommerzConfig?.sandbox ?? monetization?.payments.sslcommerzSandbox,
      },
    );

    if (!session.ok) {
      return partnerJsonResponse(
        {
          ok: false,
          code: "GATEWAY_INIT_FAILED",
          trackingCode: result.trackingCode,
          message: session.error,
        },
        502,
      );
    }

    return partnerJsonResponse(
      {
        ok: true,
        trackingCode: result.trackingCode,
        campaignId: result.campaignId,
        amountBdt: result.amountBdt,
        status: "pending_payment",
        paymentRedirectUrl: session.gatewayPageUrl,
      },
      201,
    );
  }

  return partnerJsonResponse(
    {
      ok: true,
      trackingCode: result.trackingCode,
      campaignId: result.campaignId,
      amountBdt: result.amountBdt,
      status: result.status,
    },
    201,
  );
}

export const POST: APIRoute = async ({ request }) => handlePartnerApplyPost(request);

export const ALL: APIRoute = async ({ request }) => handlePartnerApplyPost(request);
