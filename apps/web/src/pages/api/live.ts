import process from "node:process";
import type { APIRoute } from "astro";
import type { KVNamespaceLike, WorkerEnvBase } from "../../../../../functions/api/_shared.js";
import { handleLiveLookup } from "../../../../../functions/api/live.js";
import { checkSlidingWindowRateLimit, hashIpForRateLimit } from "../../lib/rate-limit.js";

export const prerender = false;

const LIVE_RATE_LIMIT = 60;
const LIVE_WINDOW_MS = 60_000;
const MAX_CACHE_ENTRIES = 128;

interface MemoryCacheEntry {
  value: string;
  expiresAtMs: number | null;
}

const memoryCache = new Map<string, MemoryCacheEntry>();

function createMemoryKv(): KVNamespaceLike {
  return {
    async get(key: string): Promise<string | null> {
      const entry = memoryCache.get(key);
      if (!entry) {
        return null;
      }
      if (entry.expiresAtMs !== null && Date.now() >= entry.expiresAtMs) {
        memoryCache.delete(key);
        return null;
      }
      return entry.value;
    },
    async put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> {
      if (memoryCache.size >= MAX_CACHE_ENTRIES && !memoryCache.has(key)) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey !== undefined) {
          memoryCache.delete(oldestKey);
        }
      }
      const expiresAtMs =
        options?.expirationTtl && options.expirationTtl > 0
          ? Date.now() + options.expirationTtl * 1000
          : null;
      memoryCache.set(key, { value, expiresAtMs });
    },
  };
}

const sharedCacheKv = createMemoryKv();

/**
 * Handles `GET /api/live` in Astro SSR with the same contract as Cloudflare Pages Functions.
 */
export async function handleLiveRequest(
  request: Request,
  envOverride?: WorkerEnvBase,
): Promise<Response> {
  const env: WorkerEnvBase = {
    CACHE_KV: sharedCacheKv,
    OPEN_METEO_API_URL: process.env.OPEN_METEO_API_URL,
    FX_API_URL: process.env.FX_API_URL,
    ...envOverride,
  };

  return handleLiveLookup(request, env, async (clientIp) => {
    const nowMs = Date.now();
    const bucketKey = `live:${hashIpForRateLimit(clientIp)}`;
    const rateLimit = checkSlidingWindowRateLimit(
      bucketKey,
      LIVE_RATE_LIMIT,
      LIVE_WINDOW_MS,
      nowMs,
    );
    return {
      allowed: rateLimit.allowed,
      retryAfterSeconds: Math.max(1, Math.ceil((rateLimit.resetAtMs - nowMs) / 1000)),
    };
  });
}

export const GET: APIRoute = async ({ request }) => handleLiveRequest(request);

export const ALL: APIRoute = async ({ request }) => handleLiveRequest(request);
