import { LocalJsonContentSource } from "./local-source.js";
import {
  DEFAULT_SANITY_API_VERSION,
  SanityContentSource,
  type SanityContentSourceOptions,
} from "./sanity-source.js";
import type { ContentSource } from "./types.js";

export { LocalJsonContentSource } from "./local-source.js";
export { DEFAULT_SANITY_API_VERSION, SanityContentSource, type SanityContentSourceOptions };
export type { ContentSource, DistrictFilter } from "./types.js";

let cachedKey: string | null = null;
let cachedSource: ContentSource | null = null;

/**
 * Returns the active {@link ContentSource} adapter for the application.
 * Selects {@link SanityContentSource} when both `SANITY_PROJECT_ID` and
 * `SANITY_DATASET` are configured, otherwise falls back to offline
 * {@link LocalJsonContentSource}.
 */
export function getContentSource(): ContentSource {
  const projectId = process.env.SANITY_PROJECT_ID?.trim() ?? "";
  const dataset = process.env.SANITY_DATASET?.trim() ?? "";
  const apiVersion = process.env.SANITY_API_VERSION?.trim() || DEFAULT_SANITY_API_VERSION;
  const token = process.env.SANITY_READ_TOKEN?.trim() || undefined;

  const useSanity = projectId.length > 0 && dataset.length > 0;
  const nextKey = useSanity
    ? `sanity:${projectId}:${dataset}:${apiVersion}:${token ? "auth" : "anon"}`
    : "local";

  if (!cachedSource || cachedKey !== nextKey) {
    cachedSource = useSanity
      ? new SanityContentSource({ projectId, dataset, apiVersion, token })
      : new LocalJsonContentSource();
    cachedKey = nextKey;
  }

  return cachedSource;
}
