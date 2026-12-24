export const DEFAULT_MAX_TRIP_ITEMS = 12;

export const SAVED_TRIP_STORAGE_KEY = "64places-saved-trip";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function normalizeMaxItems(maxItems: number): number {
  if (!Number.isFinite(maxItems)) {
    return DEFAULT_MAX_TRIP_ITEMS;
  }
  return Math.max(0, Math.floor(maxItems));
}

function normalizeValidSlug(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (!SLUG_RE.test(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Serializes district slugs into a compact, comma-separated query/storage string.
 * Normalizes casing/whitespace, strips malformed values, deduplicates preserving order,
 * and caps the output at `maxItems` (default 12).
 */
export function serializeSavedTrip(
  slugs: readonly string[],
  maxItems: number = DEFAULT_MAX_TRIP_ITEMS,
): string {
  const limit = normalizeMaxItems(maxItems);
  if (limit === 0 || slugs.length === 0) {
    return "";
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of slugs) {
    const slug = normalizeValidSlug(raw);
    if (!slug || seen.has(slug)) {
      continue;
    }
    seen.add(slug);
    result.push(slug);
    if (result.length >= limit) {
      break;
    }
  }

  return result.join(",");
}

/**
 * Parses a comma-separated trip query or storage value into validated, deduplicated
 * district slugs preserving original order and capped at `maxItems` (default 12).
 * Rejects malformed, unknown, or malicious tokens before counting toward `maxItems`.
 */
export function parseSavedTrip(
  queryValue: string | null,
  validSlugs: ReadonlySet<string>,
  maxItems: number = DEFAULT_MAX_TRIP_ITEMS,
): string[] {
  const limit = normalizeMaxItems(maxItems);
  if (limit === 0 || !queryValue || typeof queryValue !== "string") {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const token of queryValue.split(",")) {
    const slug = normalizeValidSlug(token);
    if (!slug || !validSlugs.has(slug) || seen.has(slug)) {
      continue;
    }
    seen.add(slug);
    result.push(slug);
    if (result.length >= limit) {
      break;
    }
  }

  return result;
}
