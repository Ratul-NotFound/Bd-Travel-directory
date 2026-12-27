import { randomBytes } from "node:crypto";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import WebSocket from "ws";
import * as schema from "./schema.js";

if (typeof globalThis.WebSocket === "undefined") {
  neonConfig.webSocketConstructor = WebSocket;
}

export type DbClient = NeonDatabase<typeof schema> & { $client: Pool };
export type DbTransaction = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
export type DbLike = NeonDatabase<typeof schema> | DbTransaction;

const TRACKING_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 unambiguous uppercase chars

let cachedUrl: string | null = null;
let cachedClient: DbClient | null = null;

/**
 * Returns true when `DATABASE_URL` is present and non-empty.
 */
export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * Creates a Drizzle ORM client backed by a Neon serverless connection pool.
 */
export function createDbFromUrl(url: string): DbClient {
  const pool = new Pool({ connectionString: url });
  return drizzle(pool, { schema });
}

/**
 * Returns a cached Drizzle DB client, or `null` when `DATABASE_URL` is unset (fail-open).
 */
export function getDb(): DbClient | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return null;
  }
  if (cachedClient && cachedUrl === url) {
    return cachedClient;
  }
  cachedUrl = url;
  cachedClient = createDbFromUrl(url);
  return cachedClient;
}

/**
 * Clears the cached singleton DB instance (primarily for tests).
 */
export function resetDbCache(): void {
  cachedUrl = null;
  cachedClient = null;
}

/**
 * Generates a cryptographically random tracking code in `64P-YYYY-XXXXXX` format.
 */
export function generateTrackingCode(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const bytes = randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += TRACKING_ALPHABET[bytes[i]! % TRACKING_ALPHABET.length];
  }
  return `64P-${year}-${suffix}`;
}
