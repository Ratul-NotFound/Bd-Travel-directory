import {
  InvalidOverrideInputError,
  OverrideNotFoundError,
  deleteDistrictLiveOverride,
  updateDistrictLiveOverride,
  type DbLike,
  type DeleteDistrictLiveOverrideParams,
  type DistrictLiveOverrideRow,
  type UpdateDistrictLiveOverrideParams,
} from "@64places/db";
import { IsoDateSchema } from "@64places/schema";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../../lib/runtime-db.js";
import { serializeOverrideRow } from "./index.js";

export const prerender = false;

const MAX_PATCH_BODY_BYTES = 16 * 1024;
const OVERRIDE_DB_TIMEOUT_MS = 5000;

const UuidSchema = z.string().uuid();

const OverridePatchBodySchema = z
  .object({
    active: z.boolean().optional(),
    expiresAt: IsoDateSchema.nullable().optional(),
  })
  .refine((data) => data.active !== undefined || data.expiresAt !== undefined, {
    message: "At least one update field (active or expiresAt) is required.",
  });

export interface AdminOverrideIdRouteDeps {
  getDb?: () => DbLike | null;
  updateDistrictLiveOverride?: (
    db: DbLike,
    params: UpdateDistrictLiveOverrideParams,
  ) => Promise<DistrictLiveOverrideRow>;
  deleteDistrictLiveOverride?: (
    db: DbLike,
    params: DeleteDistrictLiveOverrideParams,
  ) => Promise<{ deleted: true; id: string }>;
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
 * Handles `PATCH /api/v1/admin/overrides/:id` to toggle `active` or update `expiresAt`.
 * Restricted to `super_admin` and `moderator`.
 */
export async function handleAdminOverridePatch(
  context: {
    params: { id?: string };
    request: Request;
    locals: App.Locals;
  },
  deps: AdminOverrideIdRouteDeps = {},
): Promise<Response> {
  const { params, request, locals } = context;
  if (request.method !== "PATCH") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "PATCH, DELETE" },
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
      { ok: false, code: "INVALID_ID", message: "Valid override UUID is required." },
      400,
    );
  }
  const overrideId = idParsed.data;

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

  const normalized =
    typeof parsedJson === "object" && parsedJson !== null && !Array.isArray(parsedJson)
      ? {
          ...(parsedJson as Record<string, unknown>),
          expiresAt:
            typeof (parsedJson as Record<string, unknown>).expiresAt === "string" &&
            (parsedJson as { expiresAt: string }).expiresAt.trim() === ""
              ? null
              : (parsedJson as Record<string, unknown>).expiresAt,
        }
      : parsedJson;

  const parsedInput = OverridePatchBodySchema.safeParse(normalized);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid override update payload.",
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

  const updateFn = deps.updateDistrictLiveOverride ?? updateDistrictLiveOverride;
  const timeoutMs = deps.timeoutMs ?? OVERRIDE_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    const updated = await withTimeout(
      updateFn(db, {
        overrideId,
        active: parsedInput.data.active,
        expiresAt: parsedInput.data.expiresAt,
        adminUserId: adminUser.id,
        ipHash,
        now,
      }),
      timeoutMs,
    );

    return adminJsonResponse(
      {
        ok: true,
        override: serializeOverrideRow(updated),
      },
      200,
    );
  } catch (err) {
    if (err instanceof InvalidOverrideInputError) {
      return adminJsonResponse({ ok: false, code: "INVALID_INPUT", message: err.message }, 400);
    }
    if (err instanceof OverrideNotFoundError) {
      return adminJsonResponse(
        { ok: false, code: "OVERRIDE_NOT_FOUND", message: err.message },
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
      { ok: false, code: "SERVER_ERROR", message: "Unable to update district override." },
      500,
    );
  }
}

/**
 * Handles `DELETE /api/v1/admin/overrides/:id` removing an override and writing `override.delete`.
 * Restricted to `super_admin` and `moderator`.
 */
export async function handleAdminOverrideDelete(
  context: {
    params: { id?: string };
    request: Request;
    locals: App.Locals;
  },
  deps: AdminOverrideIdRouteDeps = {},
): Promise<Response> {
  const { params, request, locals } = context;
  if (request.method !== "DELETE") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "PATCH, DELETE" },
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
      { ok: false, code: "INVALID_ID", message: "Valid override UUID is required." },
      400,
    );
  }
  const overrideId = idParsed.data;

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return adminJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const deleteFn = deps.deleteDistrictLiveOverride ?? deleteDistrictLiveOverride;
  const timeoutMs = deps.timeoutMs ?? OVERRIDE_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    const result = await withTimeout(
      deleteFn(db, {
        overrideId,
        adminUserId: adminUser.id,
        ipHash,
        now,
      }),
      timeoutMs,
    );
    return adminJsonResponse({ ok: true, ...result }, 200);
  } catch (err) {
    if (err instanceof OverrideNotFoundError) {
      return adminJsonResponse(
        { ok: false, code: "OVERRIDE_NOT_FOUND", message: err.message },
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
      { ok: false, code: "SERVER_ERROR", message: "Unable to delete district override." },
      500,
    );
  }
}

export const PATCH: APIRoute = async ({ params, request, locals }) =>
  handleAdminOverridePatch({ params, request, locals });

export const DELETE: APIRoute = async ({ params, request, locals }) =>
  handleAdminOverrideDelete({ params, request, locals });

export const ALL: APIRoute = async () =>
  adminJsonResponse({ ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" }, 405, {
    Allow: "PATCH, DELETE",
  });
