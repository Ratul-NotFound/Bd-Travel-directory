import { Buffer } from "node:buffer";
import { recordPlacementEvent, type DbLike } from "@64places/db";
import { PlacementTrackInputSchema } from "@64places/schema";
import type { APIRoute } from "astro";
import { getClientIp } from "../../../../../../functions/api/_shared.js";
import { withTimeout } from "../../../lib/db-timeout.js";
import { checkSlidingWindowRateLimit, hashIpForRateLimit } from "../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../lib/runtime-db.js";

export const prerender = false;

const MAX_TRACK_BODY_BYTES = 4096;
const TRACK_RATE_LIMIT = 60;
const TRACK_WINDOW_MS = 60_000;
const TRACK_DB_TIMEOUT_MS = 3000;

export interface TrackRouteDeps {
  getDb?: () => DbLike | null;
  recordPlacementEvent?: (
    db: DbLike,
    campaignId: string,
    kind: "impression" | "click",
  ) => Promise<void>;
  timeoutMs?: number;
  nowMs?: number;
}

function trackJsonResponse(body: unknown, status: number, extraHeaders?: HeadersInit): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Handles cookie-free `POST /api/v1/track` beacons with 4 KB payload cap, Zod validation,
 * IP-hashed sliding-window rate limiting, and 3s fail-open DB event recording.
 */
export async function handleTrackPost(
  request: Request,
  deps: TrackRouteDeps = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return trackJsonResponse({ ok: false, error: "Method not allowed" }, 405, {
      Allow: "POST",
    });
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_TRACK_BODY_BYTES) {
      return trackJsonResponse({ ok: false, error: "Payload too large" }, 400);
    }
  }

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return trackJsonResponse({ ok: false, error: "Invalid request body" }, 400);
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_TRACK_BODY_BYTES) {
    return trackJsonResponse({ ok: false, error: "Payload too large" }, 400);
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    return trackJsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const parsed = PlacementTrackInputSchema.safeParse(rawJson);
  if (!parsed.success) {
    return trackJsonResponse({ ok: false, error: "Validation failed" }, 400);
  }

  const nowMs = deps.nowMs ?? Date.now();
  const clientIp = getClientIp(request);
  const bucketKey = `track:${hashIpForRateLimit(clientIp)}`;
  const rateLimit = checkSlidingWindowRateLimit(
    bucketKey,
    TRACK_RATE_LIMIT,
    TRACK_WINDOW_MS,
    nowMs,
  );
  if (!rateLimit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rateLimit.resetAtMs - nowMs) / 1000));
    return trackJsonResponse({ ok: false, error: "Rate limit exceeded" }, 429, {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const resolveDb = deps.getDb ?? getRuntimeDb;
  const recordEvent = deps.recordPlacementEvent ?? recordPlacementEvent;
  const timeoutMs = deps.timeoutMs ?? TRACK_DB_TIMEOUT_MS;

  let db: DbLike | null = null;
  try {
    db = resolveDb();
  } catch {
    db = null;
  }

  if (db) {
    try {
      await withTimeout(recordEvent(db, parsed.data.campaignId, parsed.data.kind), timeoutMs);
    } catch {
      // Ignore missing campaign FK, timeout, or transient DB error cleanly without leaking 500.
    }
  }

  return trackJsonResponse({ ok: true }, 202);
}

export const POST: APIRoute = async ({ request }) => handleTrackPost(request);

export const ALL: APIRoute = async ({ request }) => handleTrackPost(request);
