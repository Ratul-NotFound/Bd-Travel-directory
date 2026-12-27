import {
  InvalidOverrideInputError,
  ProposalAlreadyResolvedError,
  ProposalNotFoundError,
  applyAutonomousProposalTransaction,
  dismissAutonomousProposal,
  type ApplyAutonomousProposalParams,
  type ApplyAutonomousProposalResult,
  type AutonomousProposalRow,
  type DbLike,
  type DismissAutonomousProposalParams,
  type DistrictLiveOverrideRow,
} from "@64places/db";
import { DistrictLiveOverrideInputSchema } from "@64places/schema";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../../functions/api/_shared.js";
import { adminJsonResponse, requireAdminRole } from "../../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../../lib/partner-api.js";
import { hashIpForRateLimit } from "../../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../../lib/runtime-db.js";

export const prerender = false;

const MAX_PROPOSAL_BODY_BYTES = 24 * 1024;
const PROPOSAL_DB_TIMEOUT_MS = 5000;

const UuidSchema = z.string().uuid();

const ProposalActionBodySchema = z.object({
  action: z.enum(["apply", "dismiss"]),
  notes: z.string().trim().max(500).optional(),
  overrideInput: DistrictLiveOverrideInputSchema.optional(),
});

export interface AdminProposalRouteDeps {
  getDb?: () => DbLike | null;
  applyAutonomousProposalTransaction?: (
    db: DbLike,
    params: ApplyAutonomousProposalParams,
  ) => Promise<ApplyAutonomousProposalResult>;
  dismissAutonomousProposal?: (
    db: DbLike,
    params: DismissAutonomousProposalParams,
  ) => Promise<AutonomousProposalRow>;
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

function serializeProposal(row: AutonomousProposalRow) {
  return {
    id: row.id,
    source: row.source,
    districtSlug: row.districtSlug,
    entityRef: row.entityRef,
    severity: row.severity,
    title: row.title,
    summary: row.summary,
    proposedPayloadJson: row.proposedPayloadJson,
    status: row.status,
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeOverride(row: DistrictLiveOverrideRow) {
  return {
    id: row.id,
    districtSlug: row.districtSlug,
    overrideType: row.overrideType,
    titleEn: row.titleEn,
    titleBn: row.titleBn,
    bodyEn: row.bodyEn,
    bodyBn: row.bodyBn,
    severity: row.severity,
    active: row.active,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Handles `POST /api/v1/admin/proposals/:id` for 1-click Apply/Resolve or Dismiss of
 * guarded autonomous proposals. Restricted to `super_admin` and `moderator`.
 */
export async function handleAdminProposalPost(
  context: {
    params: { id?: string };
    request: Request;
    locals: App.Locals;
  },
  deps: AdminProposalRouteDeps = {},
): Promise<Response> {
  const { params, request, locals } = context;
  if (request.method !== "POST") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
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
      { ok: false, code: "INVALID_ID", message: "Valid proposal UUID is required." },
      400,
    );
  }
  const proposalId = idParsed.data;

  const bodyResult = await readBoundedTextBody(request, MAX_PROPOSAL_BODY_BYTES);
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

  const parsedInput = ProposalActionBodySchema.safeParse(parsedJson);
  if (!parsedInput.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsedInput.error.issues[0]?.message ?? "Invalid proposal action request.",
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

  const timeoutMs = deps.timeoutMs ?? PROPOSAL_DB_TIMEOUT_MS;
  const ipHash = hashIpForRateLimit(getClientIp(request));
  const now = deps.now ?? new Date();

  try {
    if (parsedInput.data.action === "apply") {
      const applyFn = deps.applyAutonomousProposalTransaction ?? applyAutonomousProposalTransaction;
      const result = await withTimeout(
        applyFn(db, {
          proposalId,
          adminUserId: adminUser.id,
          overrideInput: parsedInput.data.overrideInput,
          notes: parsedInput.data.notes,
          ipHash,
          now,
        }),
        timeoutMs,
      );

      return adminJsonResponse(
        {
          ok: true,
          action: "apply",
          proposal: serializeProposal(result.proposal),
          createdOverride: result.createdOverride
            ? serializeOverride(result.createdOverride)
            : null,
        },
        200,
      );
    }

    const dismissFn = deps.dismissAutonomousProposal ?? dismissAutonomousProposal;
    const proposal = await withTimeout(
      dismissFn(db, {
        proposalId,
        adminUserId: adminUser.id,
        notes: parsedInput.data.notes,
        ipHash,
        now,
      }),
      timeoutMs,
    );

    return adminJsonResponse(
      {
        ok: true,
        action: "dismiss",
        proposal: serializeProposal(proposal),
        createdOverride: null,
      },
      200,
    );
  } catch (err) {
    if (err instanceof ProposalNotFoundError) {
      return adminJsonResponse(
        { ok: false, code: "PROPOSAL_NOT_FOUND", message: err.message },
        404,
      );
    }
    if (err instanceof ProposalAlreadyResolvedError) {
      return adminJsonResponse(
        {
          ok: false,
          code: "ALREADY_RESOLVED",
          message: err.message,
          currentStatus: err.currentStatus,
        },
        409,
      );
    }
    if (err instanceof InvalidOverrideInputError) {
      return adminJsonResponse({ ok: false, code: "INVALID_INPUT", message: err.message }, 400);
    }
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Database operation timed out." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to resolve autonomous proposal." },
      500,
    );
  }
}

export const POST: APIRoute = async ({ params, request, locals }) =>
  handleAdminProposalPost({ params, request, locals });

export const ALL: APIRoute = async ({ params, request, locals }) =>
  handleAdminProposalPost({ params, request, locals });
