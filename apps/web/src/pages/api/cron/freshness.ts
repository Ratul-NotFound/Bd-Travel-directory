import { type CronTriggerSource, type DbLike } from "@64places/db";
import type { DistrictBundle } from "@64places/schema";
import type { APIRoute } from "astro";
import { cronJsonResponse, verifyCronAuthorization } from "../../../lib/cron-auth.js";
import {
  executeFreshnessCheck,
  resolveDbSafely,
  resolveTriggerSource,
  type ExecuteFreshnessCheckOptions,
} from "../../../lib/freshness-worker.js";
import { getRuntimeDb } from "../../../lib/runtime-db.js";

export const prerender = false;

export interface CronFreshnessDeps {
  cronSecret?: string;
  getDb?: () => DbLike | null;
  now?: Date;
  triggerSource?: CronTriggerSource;
  loadBundles?: () => Promise<DistrictBundle[]>;
  fetchImpl?: typeof fetch;
  runFreshness?: (
    db: DbLike,
    options?: ExecuteFreshnessCheckOptions,
  ) => ReturnType<typeof executeFreshnessCheck>;
}

/**
 * Guarded handler for `GET`/`POST /api/cron/freshness`.
 * Enforces constant-time `CRON_SECRET` Bearer auth, scans stale district routes and active
 * partner links, and auto-rotates the BD-time seasonal spotlight when enabled.
 */
export async function handleCronFreshness(
  request: Request,
  deps: CronFreshnessDeps = {},
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return cronJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed." },
      405,
      { Allow: "GET, POST" },
    );
  }

  if (!verifyCronAuthorization(request, deps.cronSecret)) {
    return cronJsonResponse({ ok: false, code: "UNAUTHORIZED", message: "Unauthorized." }, 401);
  }

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return cronJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const triggerSource = resolveTriggerSource(request, deps.triggerSource);
  const runFreshness = deps.runFreshness ?? executeFreshnessCheck;

  try {
    const result = await runFreshness(db, {
      now: deps.now,
      triggerSource,
      loadBundles: deps.loadBundles,
      fetchImpl: deps.fetchImpl,
    });
    return cronJsonResponse(
      {
        ok: true,
        job: "freshness",
        triggerSource,
        ...result,
      },
      200,
    );
  } catch {
    return cronJsonResponse(
      { ok: false, code: "FRESHNESS_FAILED", message: "Freshness sentinel check failed." },
      500,
    );
  }
}

export const GET: APIRoute = async ({ request }) => handleCronFreshness(request);

export const POST: APIRoute = async ({ request }) => handleCronFreshness(request);

export const ALL: APIRoute = async ({ request }) => handleCronFreshness(request);
