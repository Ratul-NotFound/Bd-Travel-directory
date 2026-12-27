import { revokeSession, type DbLike } from "@64places/db";
import type { APIRoute } from "astro";
import {
  adminJsonResponse,
  buildSessionClearCookieHeader,
  isHttpsRequest,
  parseSessionCookie,
} from "../../../../lib/admin-auth.js";
import { withTimeout } from "../../../../lib/db-timeout.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";

export const prerender = false;

const LOGOUT_DB_TIMEOUT_MS = 3000;

export interface AdminLogoutRouteDeps {
  getDb?: () => DbLike | null;
  revokeSession?: (db: DbLike, rawToken: string) => Promise<void>;
  timeoutMs?: number;
}

/**
 * Handles `POST /api/v1/admin/logout` by revoking the server session row and clearing the cookie.
 */
export async function handleAdminLogoutPost(
  request: Request,
  deps: AdminLogoutRouteDeps = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
    );
  }

  const rawToken = parseSessionCookie(request);
  const resolveDb = deps.getDb ?? getRuntimeDb;
  let db: DbLike | null = null;
  try {
    db = resolveDb();
  } catch {
    db = null;
  }

  if (rawToken && db) {
    const revokeFn = deps.revokeSession ?? revokeSession;
    const timeoutMs = deps.timeoutMs ?? LOGOUT_DB_TIMEOUT_MS;
    try {
      await withTimeout(revokeFn(db, rawToken), timeoutMs);
    } catch {
      // Proceed with clearing the client cookie even if the session row is already gone or DB timed out.
    }
  }

  const clearCookieHeader = buildSessionClearCookieHeader(isHttpsRequest(request));
  return adminJsonResponse({ ok: true }, 200, { "Set-Cookie": clearCookieHeader });
}

export const POST: APIRoute = async ({ request }) => handleAdminLogoutPost(request);

export const ALL: APIRoute = async ({ request }) => handleAdminLogoutPost(request);
