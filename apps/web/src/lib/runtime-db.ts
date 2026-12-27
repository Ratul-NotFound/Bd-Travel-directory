import { getDb, isDbConfigured, type DbLike } from "@64places/db";
import { getTestStoreDb, isTestStoreEnabled } from "./test-store.js";

/**
 * Returns true when either Neon `DATABASE_URL` is configured OR the strict isolated
 * Playwright E2E test store flag is enabled.
 */
export function isRuntimeDbConfigured(): boolean {
  if (isTestStoreEnabled()) {
    return true;
  }
  return isDbConfigured();
}

/**
 * Resolves the active `DbLike` client for SSR pages and API routes: delegates directly to
 * Neon `getDb()` in production and returns the isolated E2E test store only when
 * `PLAYWRIGHT_TEST_STORE=1` without `DATABASE_URL` or `VERCEL=1`.
 */
export function getRuntimeDb(): DbLike | null {
  if (isTestStoreEnabled()) {
    return getTestStoreDb();
  }
  return getDb();
}
