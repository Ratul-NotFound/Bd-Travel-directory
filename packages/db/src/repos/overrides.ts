import type { OfficialDistrictSlug } from "@64places/config";
import {
  DistrictLiveOverrideInputSchema,
  IsoDateSchema,
  type DistrictLiveOverrideInput,
} from "@64places/schema";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import type { DbLike } from "../client.js";
import {
  autonomousProposals,
  districtLiveOverrides,
  type AutonomousProposalRow,
  type DistrictLiveOverrideRow,
} from "../schema.js";
import { writeAuditLog } from "./admin-ops.js";

export class OverrideNotFoundError extends Error {
  readonly code = "OVERRIDE_NOT_FOUND" as const;

  constructor(overrideId: string) {
    super(`District live override ${overrideId} not found`);
    this.name = "OverrideNotFoundError";
  }
}

export class InvalidOverrideInputError extends Error {
  readonly code = "INVALID_INPUT" as const;
  readonly issues: Array<{ path: string; message: string }>;

  constructor(message: string, issues: Array<{ path: string; message: string }> = []) {
    super(message);
    this.name = "InvalidOverrideInputError";
    this.issues = issues;
  }
}

export interface DistrictOverrideFilters {
  districtSlug?: string;
  active?: boolean;
}

export interface CreateDistrictLiveOverrideParams {
  input: DistrictLiveOverrideInput;
  adminUserId: string;
  ipHash?: string;
  now?: Date;
}

export interface UpdateDistrictLiveOverrideParams {
  overrideId: string;
  active?: boolean;
  expiresAt?: string | Date | null;
  adminUserId: string;
  ipHash?: string;
  now?: Date;
}

export interface DeleteDistrictLiveOverrideParams {
  overrideId: string;
  adminUserId: string;
  ipHash?: string;
  now?: Date;
}

/**
 * Returns active, unexpired live overrides for a district ordered newest-first.
 */
export async function listActiveDistrictOverrides(
  db: DbLike,
  districtSlug: OfficialDistrictSlug,
  now: Date = new Date(),
): Promise<DistrictLiveOverrideRow[]> {
  const rows = await db
    .select()
    .from(districtLiveOverrides)
    .where(
      and(
        eq(districtLiveOverrides.districtSlug, districtSlug),
        eq(districtLiveOverrides.active, true),
        or(isNull(districtLiveOverrides.expiresAt), gt(districtLiveOverrides.expiresAt, now)),
      ),
    )
    .orderBy(desc(districtLiveOverrides.createdAt));

  return rows.filter(
    (row) =>
      row.districtSlug === districtSlug &&
      row.active === true &&
      (row.expiresAt == null || row.expiresAt.getTime() > now.getTime()),
  );
}

/**
 * Lists live overrides across all 64 districts ordered newest-first, with optional filters.
 */
export async function listAllDistrictOverrides(
  db: DbLike,
  filters: DistrictOverrideFilters = {},
): Promise<DistrictLiveOverrideRow[]> {
  const districtSlug = filters.districtSlug?.trim();
  const hasDistrictFilter = Boolean(districtSlug && districtSlug !== "all");
  const hasActiveFilter = typeof filters.active === "boolean";

  const conditions = [];
  if (hasDistrictFilter && districtSlug) {
    conditions.push(eq(districtLiveOverrides.districtSlug, districtSlug));
  }
  if (hasActiveFilter && filters.active !== undefined) {
    conditions.push(eq(districtLiveOverrides.active, filters.active));
  }

  const query = db.select().from(districtLiveOverrides);
  const rows =
    conditions.length > 0
      ? await query.where(and(...conditions)).orderBy(desc(districtLiveOverrides.createdAt))
      : await query.orderBy(desc(districtLiveOverrides.createdAt));

  return rows
    .filter((row) => {
      if (hasDistrictFilter && row.districtSlug !== districtSlug) {
        return false;
      }
      if (hasActiveFilter && row.active !== filters.active) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * Validates via `DistrictLiveOverrideInputSchema`, inserts a live override for a district,
 * and records an `override.create` audit entry.
 */
export async function createDistrictLiveOverride(
  db: DbLike,
  params: CreateDistrictLiveOverrideParams,
): Promise<DistrictLiveOverrideRow> {
  const parsed = DistrictLiveOverrideInputSchema.safeParse(params.input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw new InvalidOverrideInputError(
      issues[0]?.message ?? "Invalid district override input.",
      issues,
    );
  }

  const data = parsed.data;
  const now = params.now ?? new Date();
  const expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;

  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(districtLiveOverrides)
      .values({
        districtSlug: data.districtSlug,
        overrideType: data.overrideType,
        titleEn: data.titleEn,
        titleBn: data.titleBn,
        bodyEn: data.bodyEn,
        bodyBn: data.bodyBn,
        severity: data.severity,
        active: data.active,
        expiresAt,
        createdBy: params.adminUserId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const created = inserted[0];
    if (!created) {
      throw new Error("Failed to insert district live override");
    }

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "override.create",
      targetType: "district_live_override",
      targetId: created.id,
      diffJson: {
        districtSlug: created.districtSlug,
        overrideType: created.overrideType,
        severity: created.severity,
        titleEn: created.titleEn,
        active: created.active,
        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      },
      ipHash: params.ipHash,
    });

    return created;
  });
}

function parseOptionalExpiresAtUpdate(
  raw: string | Date | null | undefined,
): { provided: false } | { provided: true; value: Date | null } {
  if (raw === undefined) {
    return { provided: false };
  }
  if (raw === null) {
    return { provided: true, value: null };
  }
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      throw new InvalidOverrideInputError("expiresAt must be a valid date.", [
        { path: "expiresAt", message: "Invalid date" },
      ]);
    }
    return { provided: true, value: raw };
  }
  const parsed = IsoDateSchema.safeParse(raw);
  if (!parsed.success) {
    throw new InvalidOverrideInputError(
      parsed.error.issues[0]?.message ?? "expiresAt must be a valid ISO-8601 date.",
      [{ path: "expiresAt", message: parsed.error.issues[0]?.message ?? "Invalid ISO-8601 date" }],
    );
  }
  return { provided: true, value: new Date(parsed.data) };
}

/**
 * Toggles `active` or updates `expiresAt` on an existing district live override,
 * throwing `OverrideNotFoundError` when unknown and logging `override.update`.
 */
export async function updateDistrictLiveOverride(
  db: DbLike,
  params: UpdateDistrictLiveOverrideParams,
): Promise<DistrictLiveOverrideRow> {
  if (params.active === undefined && params.expiresAt === undefined) {
    throw new InvalidOverrideInputError(
      "At least one update field (active or expiresAt) is required.",
    );
  }
  if (params.active !== undefined && typeof params.active !== "boolean") {
    throw new InvalidOverrideInputError("active must be a boolean.", [
      { path: "active", message: "Must be a boolean" },
    ]);
  }

  const parsedExpiresAt = parseOptionalExpiresAtUpdate(params.expiresAt);
  const now = params.now ?? new Date();

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(districtLiveOverrides)
      .where(eq(districtLiveOverrides.id, params.overrideId));
    const existing = rows.find((row) => row.id === params.overrideId);
    if (!existing) {
      throw new OverrideNotFoundError(params.overrideId);
    }

    const nextActive = params.active !== undefined ? params.active : existing.active;
    const nextExpiresAt = parsedExpiresAt.provided ? parsedExpiresAt.value : existing.expiresAt;

    await tx
      .update(districtLiveOverrides)
      .set({
        active: nextActive,
        expiresAt: nextExpiresAt,
        updatedAt: now,
      })
      .where(eq(districtLiveOverrides.id, existing.id));

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "override.update",
      targetType: "district_live_override",
      targetId: existing.id,
      diffJson: {
        districtSlug: existing.districtSlug,
        previousActive: existing.active,
        nextActive,
        previousExpiresAt: existing.expiresAt ? existing.expiresAt.toISOString() : null,
        nextExpiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
      },
      ipHash: params.ipHash,
    });

    return {
      ...existing,
      active: nextActive,
      expiresAt: nextExpiresAt,
      updatedAt: now,
    };
  });
}

/**
 * Deletes an existing district live override and writes an `override.delete` audit record.
 */
export async function deleteDistrictLiveOverride(
  db: DbLike,
  params: DeleteDistrictLiveOverrideParams,
): Promise<{ deleted: true; id: string }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(districtLiveOverrides)
      .where(eq(districtLiveOverrides.id, params.overrideId));
    const existing = rows.find((row) => row.id === params.overrideId);
    if (!existing) {
      throw new OverrideNotFoundError(params.overrideId);
    }

    await tx.delete(districtLiveOverrides).where(eq(districtLiveOverrides.id, existing.id));

    await writeAuditLog(tx, {
      adminUserId: params.adminUserId,
      action: "override.delete",
      targetType: "district_live_override",
      targetId: existing.id,
      diffJson: {
        districtSlug: existing.districtSlug,
        overrideType: existing.overrideType,
        titleEn: existing.titleEn,
      },
      ipHash: params.ipHash,
    });

    return { deleted: true, id: existing.id };
  });
}

/**
 * Returns open visitor-submitted reports (`source === "user_report"` and `status === "open"`)
 * ordered newest-first for `/admin/districts`.
 */
export async function listOpenUserReports(db: DbLike): Promise<AutonomousProposalRow[]> {
  const rows = await db
    .select()
    .from(autonomousProposals)
    .where(
      and(eq(autonomousProposals.source, "user_report"), eq(autonomousProposals.status, "open")),
    )
    .orderBy(desc(autonomousProposals.createdAt));

  return rows
    .filter((row) => row.source === "user_report" && row.status === "open")
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
