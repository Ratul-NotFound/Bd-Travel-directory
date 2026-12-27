import {
  runLifecycleSweep,
  writeAuditLog,
  type DbLike,
  type LifecycleNotifier,
  type LifecycleSweepResult,
  type RunLifecycleSweepOptions,
  type WriteAuditLogInput,
} from "@64places/db";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../lib/admin-auth.js";
import { createRenewalNotifier } from "../../../../lib/cron-auth.js";
import { TimeoutError, withTimeout } from "../../../../lib/db-timeout.js";
import {
  executeFreshnessCheck,
  resolveDbSafely,
  type ExecuteFreshnessCheckOptions,
  type FreshnessCheckResult,
} from "../../../../lib/freshness-worker.js";
import { readBoundedTextBody } from "../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";
import {
  executeAiRefresh,
  type AiRefreshResult,
  type ExecuteAiRefreshOptions,
} from "../../cron/ai-refresh.js";

export const prerender = false;

const MAX_CRON_TRIGGER_BODY_BYTES = 4 * 1024;
const CRON_TRIGGER_TIMEOUT_MS = 25_000;

const CronTriggerBodySchema = z.object({
  job: z.enum(["lifecycle", "freshness", "ai-refresh"]),
});

export type ManualCronJob = z.infer<typeof CronTriggerBodySchema>["job"];

export interface AdminCronTriggerDeps {
  getDb?: () => DbLike | null;
  runLifecycleSweep?: (
    db: DbLike,
    options?: RunLifecycleSweepOptions,
  ) => Promise<LifecycleSweepResult>;
  executeFreshnessCheck?: (
    db: DbLike,
    options?: ExecuteFreshnessCheckOptions,
  ) => Promise<FreshnessCheckResult>;
  executeAiRefresh?: (db: DbLike, options?: ExecuteAiRefreshOptions) => Promise<AiRefreshResult>;
  writeAuditLog?: (db: DbLike, entry: WriteAuditLogInput) => Promise<void>;
  notifier?: LifecycleNotifier;
  fetchImpl?: typeof fetch;
  geminiApiKey?: string;
  timeoutMs?: number;
  now?: Date;
}

/**
 * Handles `POST /api/v1/admin/cron-trigger` to execute autonomous workers manually
 * with `triggerSource = "admin_manual"`. Strictly restricted to `super_admin`.
 */
export async function handleAdminCronTriggerPost(
  context: {
    request: Request;
    locals: App.Locals;
  },
  deps: AdminCronTriggerDeps = {},
): Promise<Response> {
  const { request, locals } = context;
  if (request.method !== "POST") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
    );
  }

  const roleError = requireAdminRole(locals, ["super_admin"]);
  if (roleError) {
    return roleError;
  }
  const adminUser = locals.adminUser!;

  const bodyResult = await readBoundedTextBody(request, MAX_CRON_TRIGGER_BODY_BYTES);
  if (!bodyResult.ok) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_BODY",
        message: "Request body exceeds size limit or is unreadable.",
      },
      400,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(bodyResult.text);
  } catch {
    return adminJsonResponse(
      { ok: false, code: "INVALID_JSON", message: "Request body must be valid JSON." },
      400,
    );
  }

  const parsedInput = CronTriggerBodySchema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message:
          parsedInput.error.issues[0]?.message ??
          "Invalid job. Expected one of: lifecycle, freshness, ai-refresh.",
      },
      400,
    );
  }

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return adminJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const { job } = parsedInput.data;
  const timeoutMs = deps.timeoutMs ?? CRON_TRIGGER_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();
  const auditFn = deps.writeAuditLog ?? writeAuditLog;

  try {
    let result: LifecycleSweepResult | FreshnessCheckResult | AiRefreshResult;

    if (job === "lifecycle") {
      const sweepFn = deps.runLifecycleSweep ?? runLifecycleSweep;
      const notifier = deps.notifier ?? createRenewalNotifier();
      result = await withTimeout(
        sweepFn(db, {
          now,
          notifier,
          triggerSource: "admin_manual",
        }),
        timeoutMs,
      );
    } else if (job === "freshness") {
      const freshnessFn = deps.executeFreshnessCheck ?? executeFreshnessCheck;
      result = await withTimeout(
        freshnessFn(db, {
          now,
          triggerSource: "admin_manual",
          fetchImpl: deps.fetchImpl,
        }),
        timeoutMs,
      );
    } else {
      const aiFn = deps.executeAiRefresh ?? executeAiRefresh;
      result = await withTimeout(
        aiFn(db, {
          now,
          triggerSource: "admin_manual",
          fetchImpl: deps.fetchImpl,
          geminiApiKey: deps.geminiApiKey,
        }),
        timeoutMs,
      );
    }

    await withTimeout(
      auditFn(db, {
        adminUserId: adminUser.id,
        action: "cron.manual_trigger",
        targetType: "cron_job",
        targetId: job,
        diffJson: {
          job,
          triggerSource: "admin_manual",
          result,
        },
        ipHash,
      }),
      5000,
    );

    return adminJsonResponse(
      {
        ok: true,
        job,
        triggerSource: "admin_manual",
        result,
      },
      200,
    );
  } catch (err) {
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Worker execution timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "CRON_TRIGGER_FAILED", message: `Failed to execute ${job} worker.` },
      500,
    );
  }
}

export const POST: APIRoute = async ({ request, locals }) =>
  handleAdminCronTriggerPost({ request, locals });

export const ALL: APIRoute = async ({ request, locals }) =>
  handleAdminCronTriggerPost({ request, locals });
