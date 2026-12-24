import { parseIsoDateMs, type Promotion, type PromotionPlacement } from "@64places/schema";

export interface PromotionFilterOptions {
  placement: PromotionPlacement;
  districtSlug?: string;
  now?: Date;
}

/**
 * Purely filters promotions to those that are active, match the target placement
 * (and optional district slug), and fall within the inclusive `[startsAt, endsAt]` window.
 */
export function filterActivePromotions(
  promotions: readonly Promotion[],
  options: PromotionFilterOptions,
): Promotion[] {
  const { placement, districtSlug, now = new Date() } = options;
  const nowMs = now.getTime();
  if (Number.isNaN(nowMs)) {
    return [];
  }

  return promotions.filter((promo) => {
    if (!promo.active || promo.placement !== placement) {
      return false;
    }
    if (districtSlug && !promo.districtSlugs.includes(districtSlug)) {
      return false;
    }
    const startMs = parseIsoDateMs(promo.startsAt);
    const endMs = parseIsoDateMs(promo.endsAt);
    if (startMs === null || endMs === null) {
      return false;
    }
    return nowMs >= startMs && nowMs <= endMs;
  });
}
