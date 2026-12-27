import {
  CampaignNotFoundError,
  InvalidCampaignStateError,
  SlotFullError,
  approveCampaignTransaction,
  rejectCampaignTransaction,
  type ApproveCampaignParams,
  type ApproveCampaignResult,
  type DbLike,
  type RejectCampaignParams,
  type RejectCampaignResult,
} from "@64places/db";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../../lib/runtime-db.js";

export const prerender = false;

const MAX_APPROVAL_BODY_BYTES = 16 * 1024;
const APPROVAL_DB_TIMEOUT_MS = 5000;

const UuidSchema = z.string().uuid();

const ApprovalActionSchema = z
  .object({
    action: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === "reject" && (!data.reason || data.reason.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A rejection reason is required.",
        path: ["reason"],
      });
    }
  });

export interface AdminApprovalRouteDeps {
  getDb?: () => DbLike | null;
  approveCampaignTransaction?: (
    db: DbLike,
    params: ApproveCampaignParams,
  ) => Promise<ApproveCampaignResult>;
  rejectCampaignTransaction?: (
    db: DbLike,
    params: RejectCampaignParams,
  ) => Promise<RejectCampaignResult>;
  timeoutMs?: number;
  now?: Date;
}

function resolveDbSafely(resolveDb: () => DbLike | null): DbLike | null {
  try {
    return resolveDb();
  } catch {
    return null;
  }
}

/**
 * Handles `POST /api/v1/admin/approvals/:id` for 1-click TrxID approval or rejection.
 * Restricted strictly to `super_admin` and `finance` roles.
 */
export async function handleAdminApprovalPost(
  context: {
    params: { id?: string };
    request: Request;
    locals: App.Locals;
  },
  deps: AdminApprovalRouteDeps = {},
): Promise<Response> {
  const { params, request, locals } = context;
  if (request.method !== "POST") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
    );
  }

  const roleError = requireAdminRole(locals, ["super_admin", "finance"]);
  if (roleError) {
    return roleError;
  }
  const adminUser = locals.adminUser!;

  const idParsed = UuidSchema.safeParse(params.id ?? "");
  if (!idParsed.success) {
    return adminJsonResponse(
      { ok: false, code: "INVALID_ID", message: "Valid campaign UUID is required." },
      400,
    );
  }
  const campaignId = idParsed.data;

  const bodyResult = await readBoundedTextBody(request, MAX_APPROVAL_BODY_BYTES);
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

  const parsedInput = ApprovalActionSchema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid approval request.",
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

  const timeoutMs = deps.timeoutMs ?? APPROVAL_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    if (parsedInput.data.action === "approve") {
      const approveFn = deps.approveCampaignTransaction ?? approveCampaignTransaction;
      const result = await withTimeout(
        approveFn(db, {
          campaignId,
          adminUserId: adminUser.id,
          ipHash,
          notes: parsedInput.data.notes,
          now,
        }),
        timeoutMs,
      );
      return adminJsonResponse(
        {
          ok: true,
          action: "approve",
          ...result,
          startsAt: result.startsAt.toISOString(),
          endsAt: result.endsAt.toISOString(),
        },
        200,
      );
    }

    const rejectFn = deps.rejectCampaignTransaction ?? rejectCampaignTransaction;
    const result = await withTimeout(
      rejectFn(db, {
        campaignId,
        adminUserId: adminUser.id,
        reason: parsedInput.data.reason ?? "",
        ipHash,
        now,
      }),
      timeoutMs,
    );
    return adminJsonResponse(
      {
        ok: true,
        action: "reject",
        ...result,
      },
      200,
    );
  } catch (err) {
    if (err instanceof SlotFullError) {
      return adminJsonResponse(
        {
          ok: false,
          code: "SLOT_FULL",
          message: err.message,
          usedSlots: err.usedSlots,
          maxSlots: err.maxSlots,
          nextAvailableAt: err.nextAvailableAt ? err.nextAvailableAt.toISOString() : null,
        },
        409,
      );
    }
    if (err instanceof InvalidCampaignStateError) {
      return adminJsonResponse(
        {
          ok: false,
          code: "INVALID_CAMPAIGN_STATE",
          message: err.message,
          currentStatus: err.currentStatus,
        },
        409,
      );
    }
    if (err instanceof CampaignNotFoundError) {
      return adminJsonResponse(
        { ok: false, code: "CAMPAIGN_NOT_FOUND", message: err.message },
        404,
      );
    }
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Database operation timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to process campaign approval." },
      500,
    );
  }
}

export const POST: APIRoute = async ({ params, request, locals }) =>
  handleAdminApprovalPost({ params, request, locals });

export const ALL: APIRoute = async ({ params, request, locals }) =>
  handleAdminApprovalPost({ params, request, locals });
