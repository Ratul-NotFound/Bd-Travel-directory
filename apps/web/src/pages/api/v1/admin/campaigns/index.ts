import {
  InvalidManualCampaignUrlError,
  InvalidPackageError,
  SlotFullError,
  createManualCampaign,
  listCampaigns,
  type AdminCampaignFilters,
  type AdminCampaignListItem,
  type CreateManualCampaignParams,
  type CreateManualCampaignResult,
  type DbLike,
} from "@64places/db";
import {
  BoostSlotSchema,
  NonEmptyStringSchema,
  OfficialDistrictSlugSchema,
  PartnerCategoryKindSchema,
  SafeHttpsUrlSchema,
} from "@64places/schema";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../../lib/runtime-db.js";

export const prerender = false;

const MAX_CAMPAIGN_BODY_BYTES = 32 * 1024;
const CAMPAIGNS_DB_TIMEOUT_MS = 5000;

const OPTIONAL_PARTNER_STRING_FIELDS = [
  "nameEn",
  "nameBn",
  "taglineEn",
  "taglineBn",
  "addressEn",
  "addressBn",
  "whatsapp",
  "mapsUrl",
  "websiteUrl",
  "imageUrl",
  "ownerEmail",
] as const;

const ManualPartnerInputSchema = z
  .object({
    category: PartnerCategoryKindSchema,
    nameEn: z.string().trim().max(160).optional(),
    nameBn: z.string().trim().max(160).optional(),
    taglineEn: z.string().trim().max(240).optional(),
    taglineBn: z.string().trim().max(240).optional(),
    addressEn: z.string().trim().max(280).optional(),
    addressBn: z.string().trim().max(280).optional(),
    priceRangeBdt: NonEmptyStringSchema.max(80),
    phone: NonEmptyStringSchema.min(7).max(24),
    whatsapp: z.string().trim().min(7).max(24).optional(),
    mapsUrl: SafeHttpsUrlSchema.optional(),
    websiteUrl: SafeHttpsUrlSchema.optional(),
    imageUrl: SafeHttpsUrlSchema.optional(),
    ownerName: NonEmptyStringSchema.max(120),
    ownerEmail: z.string().trim().email().max(160).optional(),
    ownerPhone: NonEmptyStringSchema.min(7).max(24),
  })
  .superRefine((data, ctx) => {
    if (!data.nameEn?.trim() && !data.nameBn?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Business name is required in English or Bangla.",
        path: ["nameEn"],
      });
    }
    if (!data.taglineEn?.trim() && !data.taglineBn?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Business tagline is required in English or Bangla.",
        path: ["taglineEn"],
      });
    }
    if (!data.addressEn?.trim() && !data.addressBn?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Business address is required in English or Bangla.",
        path: ["addressEn"],
      });
    }
  });

const CampaignStatusFilterSchema = z.enum([
  "all",
  "pending_payment",
  "pending_review",
  "scheduled",
  "active",
  "paused",
  "expired",
  "rejected",
]);

const DistrictFilterSchema = z.union([z.literal("all"), OfficialDistrictSlugSchema]);

const CreateManualCampaignBodySchema = z.object({
  districtSlug: OfficialDistrictSlugSchema,
  slot: BoostSlotSchema,
  durationDays: z.coerce.number().int().min(1).max(365),
  priorityWeight: z.coerce.number().int().min(1).max(1000).optional(),
  notes: z.string().trim().max(500).optional(),
  partner: ManualPartnerInputSchema,
});

export interface AdminCampaignsRouteDeps {
  getDb?: () => DbLike | null;
  listCampaigns?: (
    db: DbLike,
    filters?: AdminCampaignFilters,
    now?: Date,
  ) => Promise<AdminCampaignListItem[]>;
  createManualCampaign?: (
    db: DbLike,
    params: CreateManualCampaignParams,
  ) => Promise<CreateManualCampaignResult>;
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

function normalizeManualCampaignPayload(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return raw;
  }
  const rec = { ...(raw as Record<string, unknown>) };
  if (typeof rec.notes === "string" && rec.notes.trim() === "") {
    rec.notes = undefined;
  }
  if (typeof rec.priorityWeight === "string" && rec.priorityWeight.trim() === "") {
    rec.priorityWeight = undefined;
  }
  if (typeof rec.partner === "object" && rec.partner !== null && !Array.isArray(rec.partner)) {
    const partner = { ...(rec.partner as Record<string, unknown>) };
    for (const field of OPTIONAL_PARTNER_STRING_FIELDS) {
      const val = partner[field];
      if (typeof val === "string" && val.trim() === "") {
        partner[field] = undefined;
      }
    }
    rec.partner = partner;
  }
  return rec;
}

/**
 * Handles `GET /api/v1/admin/campaigns` across all 64 districts for any authenticated admin role.
 */
export async function handleAdminCampaignsGet(
  context: { request: Request; locals: App.Locals },
  deps: AdminCampaignsRouteDeps = {},
): Promise<Response> {
  const { request, locals } = context;
  const roleError = requireAdminRole(locals, ["super_admin", "finance", "moderator"]);
  if (roleError) {
    return roleError;
  }

  const url = new URL(request.url);
  const rawDistrict =
    (url.searchParams.get("district") ?? url.searchParams.get("districtSlug"))?.trim() || undefined;
  const rawStatus = url.searchParams.get("status")?.trim() || undefined;
  const search = url.searchParams.get("search") ?? url.searchParams.get("q") ?? undefined;

  let districtSlug: string | undefined;
  if (rawDistrict !== undefined) {
    const parsedDistrict = DistrictFilterSchema.safeParse(rawDistrict);
    if (!parsedDistrict.success) {
      return adminJsonResponse(
        { ok: false, code: "INVALID_INPUT", message: "Invalid district filter parameter." },
        400,
      );
    }
    districtSlug = parsedDistrict.data;
  }

  let status: string | undefined;
  if (rawStatus !== undefined) {
    const parsedStatus = CampaignStatusFilterSchema.safeParse(rawStatus);
    if (!parsedStatus.success) {
      return adminJsonResponse(
        { ok: false, code: "INVALID_INPUT", message: "Invalid status filter parameter." },
        400,
      );
    }
    status = parsedStatus.data;
  }

  const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
  if (!db) {
    return adminJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured." },
      503,
    );
  }

  const listFn = deps.listCampaigns ?? listCampaigns;
  const timeoutMs = deps.timeoutMs ?? CAMPAIGNS_DB_TIMEOUT_MS;
  const now = deps.now ?? new Date();

  try {
    const campaigns = await withTimeout(
      listFn(db, { districtSlug, status, search }, now),
      timeoutMs,
    );
    return adminJsonResponse(
      {
        ok: true,
        campaigns: campaigns.map((item) => ({
          ...item,
          startsAt: item.startsAt ? item.startsAt.toISOString() : null,
          endsAt: item.endsAt ? item.endsAt.toISOString() : null,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        })),
      },
      200,
    );
  } catch (err) {
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Campaign listing timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to load campaigns." },
      500,
    );
  }
}

/**
 * Handles `POST /api/v1/admin/campaigns` to create a manual/seasonal complimentary boost campaign.
 */
export async function handleAdminCampaignsPost(
  context: { request: Request; locals: App.Locals },
  deps: AdminCampaignsRouteDeps = {},
): Promise<Response> {
  const { request, locals } = context;
  const roleError = requireAdminRole(locals, ["super_admin", "moderator"]);
  if (roleError) {
    return roleError;
  }
  const adminUser = locals.adminUser!;

  const bodyResult = await readBoundedTextBody(request, MAX_CAMPAIGN_BODY_BYTES);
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

  const parsedInput = CreateManualCampaignBodySchema.safeParse(
    normalizeManualCampaignPayload(parsedJson),
  );
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid manual campaign payload.",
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

  const createFn = deps.createManualCampaign ?? createManualCampaign;
  const timeoutMs = deps.timeoutMs ?? CAMPAIGNS_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    const result = await withTimeout(
      createFn(db, {
        ...parsedInput.data,
        adminUserId: adminUser.id,
        ipHash,
        now,
      }),
      timeoutMs,
    );
    return adminJsonResponse(
      {
        ok: true,
        ...result,
        startsAt: result.startsAt.toISOString(),
        endsAt: result.endsAt.toISOString(),
      },
      201,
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
    if (err instanceof InvalidPackageError || err instanceof InvalidManualCampaignUrlError) {
      return adminJsonResponse({ ok: false, code: err.code, message: err.message }, 400);
    }
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Database operation timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to create manual campaign." },
      500,
    );
  }
}

export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminCampaignsGet({ request, locals });

export const POST: APIRoute = async ({ request, locals }) =>
  handleAdminCampaignsPost({ request, locals });

export const ALL: APIRoute = async () =>
  adminJsonResponse({ ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" }, 405, {
    Allow: "GET, POST",
  });
