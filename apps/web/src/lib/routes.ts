import type { SupportedLocale } from "@64places/config";
import type { NumericRange, Route } from "@64places/schema";
import { formatBdt, toBanglaDigits } from "./i18n.js";

const MONTH_SHORT: Record<SupportedLocale, readonly string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  bn: ["জানু", "ফেব্রু", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টে", "অক্টো", "নভে", "ডিসে"],
};

function formatSingleDuration(totalMinutes: number, lang: SupportedLocale): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;

  if (lang === "bn") {
    if (hours === 0) {
      return `${toBanglaDigits(mins)} মি.`;
    }
    if (mins === 0) {
      return `${toBanglaDigits(hours)} ঘণ্টা`;
    }
    return `${toBanglaDigits(hours)} ঘণ্টা ${toBanglaDigits(mins)} মি.`;
  }

  if (hours === 0) {
    return `${mins}m`;
  }
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}m`;
}

/**
 * Purely sorts district routes so `easiestBadge: true` routes come first,
 * followed by shortest `totalDurationMin.max`, then alphabetical `id`.
 */
export function sortDistrictRoutes(routes: readonly Route[]): Route[] {
  return [...routes].sort((a, b) => {
    if (a.easiestBadge !== b.easiestBadge) {
      return a.easiestBadge ? -1 : 1;
    }
    if (a.totalDurationMin.max !== b.totalDurationMin.max) {
      return a.totalDurationMin.max - b.totalDurationMin.max;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Returns `true` when a route operates in the given 1-indexed calendar month (`1`–`12`).
 * Routes without `seasonalMonths` (or with an empty array) operate year-round.
 */
export function isRouteAvailableInMonth(route: Route, month: number): boolean {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return false;
  }
  if (!route.seasonalMonths || route.seasonalMonths.length === 0) {
    return true;
  }
  return route.seasonalMonths.includes(month);
}

/**
 * Formats a duration range in minutes accurately for English and Bangla,
 * preserving sub-hour minute labels (e.g., `45–60 min`, `6h–7h 30m`).
 */
export function formatDurationRange(range: NumericRange, lang: SupportedLocale): string {
  const min = Math.max(0, Math.round(range.min));
  const max = Math.max(0, Math.round(range.max));

  if (min < 60 && max <= 60) {
    if (lang === "bn") {
      return min === max
        ? `${toBanglaDigits(min)} মি.`
        : `${toBanglaDigits(min)}–${toBanglaDigits(max)} মি.`;
    }
    return min === max ? `${min} min` : `${min}–${max} min`;
  }

  if (min === max) {
    return formatSingleDuration(min, lang);
  }

  return `${formatSingleDuration(min, lang)}–${formatSingleDuration(max, lang)}`;
}

/**
 * Formats a BDT fare range using localized currency digits via {@link formatBdt}.
 */
export function formatFareRange(range: NumericRange, lang: SupportedLocale): string {
  if (range.min === range.max) {
    return formatBdt(range.min, lang);
  }
  return `${formatBdt(range.min, lang)}–${formatBdt(range.max, lang)}`;
}

/**
 * Formats a list of 1-indexed months into a concise localized span (e.g., `Nov–Mar` / `নভে–মার্চ`)
 * or comma-separated list when non-contiguous.
 */
export function formatMonthsLabel(months: readonly number[], lang: SupportedLocale): string {
  const valid = Array.from(
    new Set(months.filter((month) => Number.isInteger(month) && month >= 1 && month <= 12)),
  );
  if (valid.length === 0) {
    return "";
  }

  const names = MONTH_SHORT[lang];
  if (valid.length === 1) {
    return names[valid[0]! - 1] ?? "";
  }

  const isContiguous = valid.every(
    (month, index) => index === 0 || (valid[index - 1]! % 12) + 1 === month,
  );
  if (isContiguous) {
    const first = names[valid[0]! - 1] ?? "";
    const last = names[valid[valid.length - 1]! - 1] ?? "";
    return `${first}–${last}`;
  }

  return valid.map((month) => names[month - 1] ?? "").join(", ");
}
