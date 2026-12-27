import { createHash } from "node:crypto";

const MAX_RATE_LIMIT_KEYS = 10_000;

interface RateLimitBucket {
  timestamps: number[];
  windowMs: number;
}

export interface SlidingWindowRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

function pruneStoreIfNeeded(nowMs: number): void {
  if (rateLimitStore.size <= MAX_RATE_LIMIT_KEYS) {
    return;
  }

  for (const [key, bucket] of rateLimitStore.entries()) {
    const cutoff = nowMs - bucket.windowMs;
    const latest = bucket.timestamps[bucket.timestamps.length - 1];
    if (latest === undefined || latest <= cutoff) {
      rateLimitStore.delete(key);
    }
  }

  // If >10k distinct keys are simultaneously active inside their window, evict oldest entries.
  while (rateLimitStore.size > MAX_RATE_LIMIT_KEYS) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    rateLimitStore.delete(oldestKey);
  }
}

/**
 * Hashes an IP address with SHA-256 and a daily UTC salt so zero raw PII IPs are retained.
 */
export function hashIpForRateLimit(ip: string, daySalt?: string): string {
  const normalizedIp = ip.trim() || "unknown";
  const salt = daySalt ?? new Date().toISOString().slice(0, 10);
  return createHash("sha256").update(`${salt}:${normalizedIp}`).digest("hex");
}

/**
 * Enforces an in-memory sliding-window rate limit bounded to 10,000 keys.
 */
export function checkSlidingWindowRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now(),
): SlidingWindowRateLimitResult {
  pruneStoreIfNeeded(nowMs);

  const cutoff = nowMs - windowMs;
  const existing = rateLimitStore.get(bucketKey);
  const activeTimestamps = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (limit <= 0) {
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: nowMs + windowMs,
    };
  }

  if (activeTimestamps.length >= limit) {
    rateLimitStore.set(bucketKey, { timestamps: activeTimestamps, windowMs });
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: (activeTimestamps[0] ?? nowMs) + windowMs,
    };
  }

  activeTimestamps.push(nowMs);
  // Delete and re-insert to keep LRU/insertion order fresh for bounded eviction.
  rateLimitStore.delete(bucketKey);
  rateLimitStore.set(bucketKey, { timestamps: activeTimestamps, windowMs });

  return {
    allowed: true,
    remaining: Math.max(0, limit - activeTimestamps.length),
    resetAtMs: (activeTimestamps[0] ?? nowMs) + windowMs,
  };
}

/**
 * Clears the in-memory sliding-window rate limit store (for deterministic tests).
 */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}
