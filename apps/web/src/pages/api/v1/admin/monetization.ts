import {
  InvalidMonetizationSettingsError,
  InvalidPricingUpdateError,
  MAX_PACKAGE_PRICE_BDT,
  MAX_SLOTS_PER_DISTRICT,
  MIN_PACKAGE_PRICE_BDT,
  MIN_SLOTS_PER_DISTRICT,
  PricingPackageNotFoundError,
  getPublicMonetizationSettings,
  listPricingPackages,
  updateMonetizationSettings,
  updatePricingPackages,
  type DbLike,
  type PricingPackageRow,
  type UpdateMonetizationSettingsParams,
  type UpdatePricingPackagesParams,
} from "@64places/db";
import {
  MonetizationSettingsSchema,
  NonEmptyStringSchema,
  type MonetizationSettings,
} from "@64places/schema";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";

export const prerender = false;

const MAX_MONETIZATION_BODY_BYTES = 32 * 1024;
const MONETIZATION_DB_TIMEOUT_MS = 5000;

const PackageUpdateItemSchema = z.object({
  idOrSlug: NonEmptyStringSchema.max(120),
  priceBdt: z.coerce.number().int().min(MIN_PACKAGE_PRICE_BDT).max(MAX_PACKAGE_PRICE_BDT),
  maxSlotsPerDistrict: z.coerce
    .number()
    .int()
    .min(MIN_SLOTS_PER_DISTRICT)
    .max(MAX_SLOTS_PER_DISTRICT)
    .optional(),
  isActive: z.boolean().optional(),
});

const MonetizationPutBodySchema = z
  .object({
    settings: MonetizationSettingsSchema.optional(),
    packageUpdates: z.array(PackageUpdateItemSchema).min(1).max(100).optional(),
  })
  .refine((data) => data.settings !== undefined || data.packageUpdates !== undefined, {
    message: "At least one of settings or packageUpdates is required.",
  });

export interface AdminMonetizationRouteDeps {
  getDb?: () => DbLike | null;
  getPublicMonetizationSettings?: (db: DbLike) => Promise<MonetizationSettings>;
  listPricingPackages?: (db: DbLike) => Promise<PricingPackageRow[]>;
  updateMonetizationSettings?: (
    db: DbLike,
    params: UpdateMonetizationSettingsParams,
  ) => Promise<MonetizationSettings>;
  updatePricingPackages?: (
    db: DbLike,
    params: UpdatePricingPackagesParams,
  ) => Promise<PricingPackageRow[]>;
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

function serializePackageRow(pkg: PricingPackageRow) {
  return {
    ...pkg,
    updatedAt: pkg.updatedAt instanceof Date ? pkg.updatedAt.toISOString() : String(pkg.updatedAt),
  };
}

/**
 * Handles `GET /api/v1/admin/monetization` returning public-safe monetization settings and pricing tiers.
 * Restricted strictly to `super_admin` and `finance` roles.
 */
export async function handleAdminMonetizationGet(
  context: { request: Request; locals: App.Locals },
  deps: AdminMonetizationRouteDeps = {},
): Promise<Response> {
  const { locals } = context;
  const roleError = requireAdminRole(locals, ["super_admin", "finance"]);
  if (roleError) {
    return roleError;
  }

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return adminJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const getSettingsFn = deps.getPublicMonetizationSettings ?? getPublicMonetizationSettings;
  const listPackagesFn = deps.listPricingPackages ?? listPricingPackages;
  const timeoutMs = deps.timeoutMs ?? MONETIZATION_DB_TIMEOUT_MS;

  try {
    const [settings, packages] = await withTimeout(
      Promise.all([getSettingsFn(db), listPackagesFn(db)]),
      timeoutMs,
    );
    return adminJsonResponse(
      {
        ok: true,
        settings,
        pricingPackages: packages.map(serializePackageRow),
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
      { ok: false, code: "SERVER_ERROR", message: "Unable to load monetization configuration." },
      500,
    );
  }
}

/**
 * Handles `PUT /api/v1/admin/monetization` updating live AdSense/affiliates/payments settings
 * and/or Tier A/B/C pricing packages with strict Zod validation and audit logging.
 * Restricted strictly to `super_admin` and `finance` roles.
 */
export async function handleAdminMonetizationPut(
  context: { request: Request; locals: App.Locals },
  deps: AdminMonetizationRouteDeps = {},
): Promise<Response> {
  const { request, locals } = context;
  if (request.method !== "PUT") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "GET, PUT" },
    );
  }

  const roleError = requireAdminRole(locals, ["super_admin", "finance"]);
  if (roleError) {
    return roleError;
  }
  const adminUser = locals.adminUser!;

  const bodyResult = await readBoundedTextBody(request, MAX_MONETIZATION_BODY_BYTES);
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

  const parsedInput = MonetizationPutBodySchema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid monetization settings payload.",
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

  const updateSettingsFn = deps.updateMonetizationSettings ?? updateMonetizationSettings;
  const updatePackagesFn = deps.updatePricingPackages ?? updatePricingPackages;
  const getSettingsFn = deps.getPublicMonetizationSettings ?? getPublicMonetizationSettings;
  const listPackagesFn = deps.listPricingPackages ?? listPricingPackages;
  const timeoutMs = deps.timeoutMs ?? MONETIZATION_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    let settings: MonetizationSettings;
    if (parsedInput.data.settings) {
      settings = await withTimeout(
        updateSettingsFn(db, {
          settings: parsedInput.data.settings,
          adminUserId: adminUser.id,
          ipHash,
          now,
        }),
        timeoutMs,
      );
    } else {
      settings = await withTimeout(getSettingsFn(db), timeoutMs);
    }

    if (parsedInput.data.packageUpdates) {
      await withTimeout(
        updatePackagesFn(db, {
          updates: parsedInput.data.packageUpdates,
          adminUserId: adminUser.id,
          ipHash,
          now,
        }),
        timeoutMs,
      );
    }

    const packages = await withTimeout(listPackagesFn(db), timeoutMs);

    return adminJsonResponse(
      {
        ok: true,
        settings,
        pricingPackages: packages.map(serializePackageRow),
      },
      200,
    );
  } catch (err) {
    if (
      err instanceof InvalidMonetizationSettingsError ||
      err instanceof InvalidPricingUpdateError
    ) {
      return adminJsonResponse({ ok: false, code: "INVALID_INPUT", message: err.message }, 400);
    }
    if (err instanceof PricingPackageNotFoundError) {
      return adminJsonResponse({ ok: false, code: "PACKAGE_NOT_FOUND", message: err.message }, 404);
    }
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Database operation timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to save monetization settings." },
      500,
    );
  }
}

export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminMonetizationGet({ request, locals });

export const PUT: APIRoute = async ({ request, locals }) =>
  handleAdminMonetizationPut({ request, locals });

export const ALL: APIRoute = async () =>
  adminJsonResponse({ ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" }, 405, {
    Allow: "GET, PUT",
  });
