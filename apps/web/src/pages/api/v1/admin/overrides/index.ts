import {
  InvalidOverrideInputError,
  createDistrictLiveOverride,
  listAllDistrictOverrides,
  type CreateDistrictLiveOverrideParams,
  type DbLike,
  type DistrictLiveOverrideRow,
  type DistrictOverrideFilters,
} from "@64places/db";
import { DistrictLiveOverrideInputSchema, OfficialDistrictSlugSchema } from "@64places/schema";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../../lib/runtime-db.js";

export const prerender = false;

const MAX_OVERRIDE_BODY_BYTES = 16 * 1024;
const OVERRIDES_DB_TIMEOUT_MS = 5000;

const DistrictFilterSchema = z.union([z.literal("all"), OfficialDistrictSlugSchema]);

export interface AdminOverridesIndexRouteDeps {
  getDb?: () => DbLike | null;
  listAllDistrictOverrides?: (
    db: DbLike,
    filters?: DistrictOverrideFilters,
  ) => Promise<DistrictLiveOverrideRow[]>;
  createDistrictLiveOverride?: (
    db: DbLike,
    params: CreateDistrictLiveOverrideParams,
  ) => Promise<DistrictLiveOverrideRow>;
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

export function serializeOverrideRow(row: DistrictLiveOverrideRow) {
  return {
    ...row,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Handles `GET /api/v1/admin/overrides` listing live overrides across all 64 districts
 * for any authenticated admin role.
 */
export async function handleAdminOverridesGet(
  context: { request: Request; locals: App.Locals },
  deps: AdminOverridesIndexRouteDeps = {},
): Promise<Response> {
  const { request, locals } = context;
  const roleError = requireAdminRole(locals, ["super_admin", "moderator", "finance"]);
  if (roleError) {
    return roleError;
  }

  const url = new URL(request.url);
  const rawDistrict =
    (url.searchParams.get("district") ?? url.searchParams.get("districtSlug"))?.trim() || undefined;
  const rawActive = url.searchParams.get("active")?.trim() || undefined;

  let districtSlug: string | undefined;
  if (rawDistrict !== undefined) {
    const parsed = DistrictFilterSchema.safeParse(rawDistrict);
    if (!parsed.success) {
      return adminJsonResponse(
        { ok: false, code: "INVALID_INPUT", message: "Invalid district filter parameter." },
        400,
      );
    }
    districtSlug = parsed.data;
  }

  let active: boolean | undefined;
  if (rawActive !== undefined) {
    if (rawActive === "true") {
      active = true;
    } else if (rawActive === "false") {
      active = false;
    } else {
      return adminJsonResponse(
        { ok: false, code: "INVALID_INPUT", message: "active filter must be true or false." },
        400,
      );
    }
  }

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return adminJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const listFn = deps.listAllDistrictOverrides ?? listAllDistrictOverrides;
  const timeoutMs = deps.timeoutMs ?? OVERRIDES_DB_TIMEOUT_MS;

  try {
    const rows = await withTimeout(listFn(db, { districtSlug, active }), timeoutMs);
    return adminJsonResponse(
      {
        ok: true,
        overrides: rows.map(serializeOverrideRow),
      },
      200,
    );
  } catch (err) {
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Database operation timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to load district overrides." },
      500,
    );
  }
}

/**
 * Handles `POST /api/v1/admin/overrides` publishing a live advisory/fare/seasonal override
 * for one of the 64 districts. Restricted to `super_admin` and `moderator`.
 */
export async function handleAdminOverridesPost(
  context: { request: Request; locals: App.Locals },
  deps: AdminOverridesIndexRouteDeps = {},
): Promise<Response> {
  const { request, locals } = context;
  if (request.method !== "POST") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "GET, POST" },
    );
  }

  const roleError = requireAdminRole(locals, ["super_admin", "moderator"]);
  if (roleError) {
    return roleError;
  }
  const adminUser = locals.adminUser!;

  const bodyResult = await readBoundedTextBody(request, MAX_OVERRIDE_BODY_BYTES);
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

  const parsedInput = DistrictLiveOverrideInputSchema.safeParse(normalized);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid district override payload.",
        issues: parsedInput.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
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

  const createFn = deps.createDistrictLiveOverride ?? createDistrictLiveOverride;
  const timeoutMs = deps.timeoutMs ?? OVERRIDES_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    const created = await withTimeout(
      createFn(db, {
        input: parsedInput.data,
        adminUserId: adminUser.id,
        ipHash,
        now,
      }),
      timeoutMs,
    );

    return adminJsonResponse(
      {
        ok: true,
        override: serializeOverrideRow(created),
      },
      201,
    );
  } catch (err) {
    if (err instanceof InvalidOverrideInputError) {
      return adminJsonResponse(
        { ok: false, code: "INVALID_INPUT", message: err.message, issues: err.issues },
        400,
      );
    }
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Database operation timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to publish district override." },
      500,
    );
  }
}

export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminOverridesGet({ request, locals });

export const POST: APIRoute = async ({ request, locals }) =>
  handleAdminOverridesPost({ request, locals });

export const ALL: APIRoute = async () =>
  adminJsonResponse({ ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" }, 405, {
    Allow: "GET, POST",
  });
