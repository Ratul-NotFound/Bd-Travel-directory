import type { OfficialDistrictSlug } from "@64places/config";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import type { DbLike } from "../client.js";
import { districtLiveOverrides, type DistrictLiveOverrideRow } from "../schema.js";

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
