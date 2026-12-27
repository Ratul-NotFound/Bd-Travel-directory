import type { BoostSlot, OfficialDistrictSlug } from "@64places/config";
import {
  checkSlotAvailability,
  getPartnerStatusByTrackingCode,
  type DbLike,
  type PartnerTrackingStatus,
  type SlotAvailability,
} from "@64places/db";
import { BoostSlotSchema, OfficialDistrictSlugSchema } from "@64places/schema";
import type { APIRoute } from "astro";
import { getClientIp } from "../../../../../../../functions/api/_shared.js";
import { TimeoutError, withTimeout } from "../../../../lib/db-timeout.js";
import {
  TRACKING_CODE_RE,
  normalizeTrackingCode,
  partnerJsonResponse,
} from "../../../../lib/partner-api.js";
import { checkSlidingWindowRateLimit, hashIpForRateLimit } from "../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";

export const prerender = false;

const STATUS_RATE_LIMIT = 60;
const STATUS_WINDOW_MS = 60_000;
const STATUS_DB_TIMEOUT_MS = 3000;

export interface PartnerStatusRouteDeps {
  getDb?: () => DbLike | null;
  getPartnerStatusByTrackingCode?: (
    db: DbLike,
    trackingCode: string,
  ) => Promise<PartnerTrackingStatus | null>;
  checkSlotAvailability?: (
    db: DbLike,
    districtSlug: OfficialDistrictSlug,
    slot: BoostSlot,
    now?: Date,
  ) => Promise<SlotAvailability>;
  timeoutMs?: number;
  nowMs?: number;
}

/**
 * Handles `GET /api/v1/partner/status?code=64P-...` tracking lookups and optional
 * `?availability=1&district=<slug>&slot=<slot>` live slot availability checks.
 */
export async function handlePartnerStatusGet(
  request: Request,
  deps: PartnerStatusRouteDeps = {},
): Promise<Response> {
  if (request.method !== "GET") {
    return partnerJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "GET" },
    );
  }

  const nowMs = deps.nowMs ?? Date.now();
  const clientIp = getClientIp(request);
  const bucketKey = `partner-status:${hashIpForRateLimit(clientIp)}`;
  const rateLimit = checkSlidingWindowRateLimit(
    bucketKey,
    STATUS_RATE_LIMIT,
    STATUS_WINDOW_MS,
    nowMs,
  );
  if (!rateLimit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rateLimit.resetAtMs - nowMs) / 1000));
    return partnerJsonResponse(
      { ok: false, code: "RATE_LIMIT_EXCEEDED", message: "Rate limit exceeded." },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  const url = new URL(request.url);
  const resolveDb = deps.getDb ?? getRuntimeDb;
  const timeoutMs = deps.timeoutMs ?? STATUS_DB_TIMEOUT_MS;

  if (url.searchParams.get("availability") === "1") {
    const rawDistrict = url.searchParams.get("district")?.trim().toLowerCase() ?? "";
    const rawSlot = url.searchParams.get("slot")?.trim().toLowerCase() ?? "";
    const parsedDistrict = OfficialDistrictSlugSchema.safeParse(rawDistrict);
    const parsedSlot = BoostSlotSchema.safeParse(rawSlot);
    if (!parsedDistrict.success || !parsedSlot.success) {
      return partnerJsonResponse(
        {
          ok: false,
          code: "INVALID_PARAMETERS",
          message: "Valid district and slot parameters are required.",
        },
        400,
      );
    }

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

    const checkAvailability = deps.checkSlotAvailability ?? checkSlotAvailability;
    try {
      const availability = await withTimeout(
        checkAvailability(db, parsedDistrict.data, parsedSlot.data, new Date(nowMs)),
        timeoutMs,
      );
      return partnerJsonResponse(
        {
          ok: true,
          districtSlug: parsedDistrict.data,
          slot: parsedSlot.data,
          available: availability.available,
          usedSlots: availability.usedSlots,
          maxSlots: availability.maxSlots,
          nextAvailableAt: availability.nextAvailableAt
            ? availability.nextAvailableAt.toISOString()
            : null,
        },
        200,
      );
    } catch (err) {
      return partnerJsonResponse(
        {
          ok: false,
          code: err instanceof TimeoutError ? "DB_TIMEOUT" : "SERVER_ERROR",
          message: "Unable to check slot availability.",
        },
        503,
      );
    }
  }

  const rawCode = url.searchParams.get("code") ?? "";
  const code = normalizeTrackingCode(rawCode);
  if (!TRACKING_CODE_RE.test(code)) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "INVALID_TRACKING_CODE",
        message: "Invalid tracking code format. Expected 64P-YYYY-XXXXXX.",
      },
      400,
    );
  }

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

  const lookupStatus = deps.getPartnerStatusByTrackingCode ?? getPartnerStatusByTrackingCode;
  let statusResult: PartnerTrackingStatus | null;
  try {
    statusResult = await withTimeout(lookupStatus(db, code), timeoutMs);
  } catch (err) {
    return partnerJsonResponse(
      {
        ok: false,
        code: err instanceof TimeoutError ? "DB_TIMEOUT" : "SERVER_ERROR",
        message: "Unable to fetch partner application status.",
      },
      503,
    );
  }

  if (!statusResult) {
    return partnerJsonResponse(
      {
        ok: false,
        code: "NOT_FOUND",
        message: "No partner application found for this tracking code.",
      },
      404,
    );
  }

  return partnerJsonResponse(
    {
      ok: true,
      trackingCode: statusResult.trackingCode,
      campaignId: statusResult.campaignId,
      districtSlug: statusResult.districtSlug,
      slot: statusResult.slot,
      status: statusResult.status,
      rejectionReason: statusResult.rejectionReason,
      startsAt: statusResult.startsAt ? statusResult.startsAt.toISOString() : null,
      endsAt: statusResult.endsAt ? statusResult.endsAt.toISOString() : null,
      createdAt: statusResult.createdAt.toISOString(),
      partner: statusResult.partner,
      packageInfo: statusResult.packageInfo,
      payment: statusResult.payment
        ? {
            ...statusResult.payment,
            verifiedAt: statusResult.payment.verifiedAt
              ? statusResult.payment.verifiedAt.toISOString()
              : null,
          }
        : null,
      impressions: statusResult.impressions,
      clicks: statusResult.clicks,
      ctr: statusResult.ctr,
    },
    200,
  );
}

export const GET: APIRoute = async ({ request }) => handlePartnerStatusGet(request);

export const ALL: APIRoute = async ({ request }) => handlePartnerStatusGet(request);
