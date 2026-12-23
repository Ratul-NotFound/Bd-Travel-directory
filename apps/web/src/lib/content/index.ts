import { LocalJsonContentSource } from "./local-source.js";
import type { ContentSource } from "./types.js";

export { LocalJsonContentSource } from "./local-source.js";
export type { ContentSource, DistrictFilter } from "./types.js";

let defaultContentSource: ContentSource | null = null;

/**
 * Returns the active {@link ContentSource} adapter for the application.
 */
export function getContentSource(): ContentSource {
  if (!defaultContentSource) {
    defaultContentSource = new LocalJsonContentSource();
  }
  return defaultContentSource;
}
