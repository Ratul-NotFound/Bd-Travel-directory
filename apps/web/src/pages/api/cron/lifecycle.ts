import {
  runLifecycleSweep,
  type CronTriggerSource,
  type DbLike,
  type LifecycleNotifier,
  type RunLifecycleSweepOptions,
} from "@64places/db";
import type { APIRoute } from "astro";
import {
  createRenewalNotifier,
  cronJsonResponse,
  verifyCronAuthorization,
} from "../../../lib/cron-auth.js";
import { getRuntimeDb } from "../../../lib/runtime-db.js";

export const prerender = false;

export interface CronLifecycleDeps {
  cronSecret?: string;
  getDb?: () => DbLike | null;
  now?: Date;
  notifier?: LifecycleNotifier;
  triggerSource?: CronTriggerSource;
  runSweep?: (
    db: DbLike,
    options?: RunLifecycleSweepOptions,
  ) => ReturnType<typeof runLifecycleSweep>;
}

function resolveDbSafely(resolveDb: () => DbLike | null): DbLike | null {
  try {
    return resolveDb();
  } catch {
    return null;
  }
}

function resolveTriggerSource(request: Request, explicit?: CronTriggerSource): CronTriggerSource {
  if (explicit) {
    return explicit;
  }
  const sourceHeader = request.headers.get("x-cron-source")?.trim().toLowerCase();
  if (sourceHeader === "github_actions") {
    return "github_actions";
  }
  if (sourceHeader === "admin_manual") {
    return "admin_manual";
  }
  return "vercel_cron";
}

/**
 * Guarded handler for `GET`/`POST /api/cron/lifecycle`.
 * Enforces constant-time `CRON_SECRET` Bearer auth and runs daily campaign/session/override maintenance.
 */
export async function handleCronLifecycle(
  request: Request,
  deps: CronLifecycleDeps = {},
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
  const notifier = deps.notifier ?? createRenewalNotifier();
  const sweepFn = deps.runSweep ?? runLifecycleSweep;

  try {
    const result = await sweepFn(db, {
      now: deps.now,
      notifier,
      triggerSource,
    });
    return cronJsonResponse(
      {
        ok: true,
        job: "lifecycle",
        triggerSource,
        ...result,
      },
      200,
    );
  } catch {
    return cronJsonResponse(
      { ok: false, code: "SWEEP_FAILED", message: "Lifecycle sweep failed." },
      500,
    );
  }
}

export const GET: APIRoute = async ({ request }) => handleCronLifecycle(request);

export const POST: APIRoute = async ({ request }) => handleCronLifecycle(request);

export const ALL: APIRoute = async ({ request }) => handleCronLifecycle(request);
