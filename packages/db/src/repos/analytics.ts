import { sql } from "drizzle-orm";
import type { DbLike } from "../client.js";
import { placementEventsDaily } from "../schema.js";

/**
 * Atomically increments daily impression or click counters for a campaign on the UTC date of `now`.
 */
export async function recordPlacementEvent(
  db: DbLike,
  campaignId: string,
  kind: "impression" | "click",
  now: Date = new Date(),
): Promise<void> {
  const eventDate = now.toISOString().slice(0, 10);
  const impressionDelta = kind === "impression" ? 1 : 0;
  const clickDelta = kind === "click" ? 1 : 0;

  await db
    .insert(placementEventsDaily)
    .values({
      campaignId,
      eventDate,
      impressions: impressionDelta,
      clicks: clickDelta,
    })
    .onConflictDoUpdate({
      target: [placementEventsDaily.campaignId, placementEventsDaily.eventDate],
      set: {
        impressions: sql`${placementEventsDaily.impressions} + ${impressionDelta}`,
        clicks: sql`${placementEventsDaily.clicks} + ${clickDelta}`,
      },
    });
}
