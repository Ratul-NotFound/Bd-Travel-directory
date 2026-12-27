import {
  CampaignNotFoundError,
  InvalidCampaignStateError,
  SlotFullError,
  updateCampaignState,
  type BoostCampaignRow,
  type DbLike,
  type UpdateCampaignStateParams,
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

const MAX_PATCH_BODY_BYTES = 16 * 1024;
const PATCH_DB_TIMEOUT_MS = 5000;

const UuidSchema = z.string().uuid();

const UpdateCampaignPatchSchema = z
  .object({
    status: z.enum(["active", "paused", "expired"]).optional(),
    priorityWeight: z.coerce.number().int().min(1).max(1000).optional(),
    extendDays: z.coerce.number().int().min(1).max(365).optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.priorityWeight !== undefined ||
      data.extendDays !== undefined,
    {
      message: "At least one update field (status, priorityWeight, or extendDays) is required.",
    },
  );

export interface AdminCampaignPatchRouteDeps {
  getDb?: () => DbLike | null;
  updateCampaignState?: (
    db: DbLike,
    params: UpdateCampaignStateParams,
  ) => Promise<BoostCampaignRow>;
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
 * Handles `PATCH /api/v1/admin/campaigns/:id` for pause/resume/expire, priority weight, or duration extension.
 */
export async function handleAdminCampaignPatch(
  context: {
    params: { id?: string };
    request: Request;
    locals: App.Locals;
  },
  deps: AdminCampaignPatchRouteDeps = {},
): Promise<Response> {
  const { params, request, locals } = context;
  if (request.method !== "PATCH") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "PATCH" },
    );
  }

  const roleError = requireAdminRole(locals, ["super_admin", "moderator"]);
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

  const bodyResult = await readBoundedTextBody(request, MAX_PATCH_BODY_BYTES);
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

  const parsedInput = UpdateCampaignPatchSchema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid campaign update payload.",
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

  const updateFn = deps.updateCampaignState ?? updateCampaignState;
  const timeoutMs = deps.timeoutMs ?? PATCH_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    const updated = await withTimeout(
      updateFn(db, {
        campaignId,
        adminUserId: adminUser.id,
        status: parsedInput.data.status,
        priorityWeight: parsedInput.data.priorityWeight,
        extendDays: parsedInput.data.extendDays,
        ipHash,
        now,
      }),
      timeoutMs,
    );

    return adminJsonResponse(
      {
        ok: true,
        campaign: {
          ...updated,
          startsAt: updated.startsAt ? updated.startsAt.toISOString() : null,
          endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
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
      { ok: false, code: "SERVER_ERROR", message: "Unable to update campaign." },
      500,
    );
  }
}

export const PATCH: APIRoute = async ({ params, request, locals }) =>
  handleAdminCampaignPatch({ params, request, locals });

export const ALL: APIRoute = async ({ params, request, locals }) =>
  handleAdminCampaignPatch({ params, request, locals });
