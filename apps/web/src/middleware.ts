import { getSessionAdmin, type DbLike, type SafeAdminUser } from "@64places/db";
import type { APIContext, MiddlewareHandler, MiddlewareNext } from "astro";
import {
  adminJsonResponse,
  deriveCsrfToken,
  extractCsrfToken,
  parseSessionCookie,
  verifyCsrfRequest,
  withAdminSecurityHeaders,
} from "./lib/admin-auth.js";
import { withTimeout } from "./lib/db-timeout.js";
import { getRuntimeDb } from "./lib/runtime-db.js";

const MIDDLEWARE_DB_TIMEOUT_MS = 3000;
const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface AdminMiddlewareDeps {
  getDb?: () => DbLike | null;
  getSessionAdmin?: (db: DbLike, rawToken: string, now?: Date) => Promise<SafeAdminUser | null>;
  timeoutMs?: number;
}

function isPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function resolveDbSafely(resolveDb: () => DbLike | null): DbLike | null {
  try {
    return resolveDb();
  } catch {
    return null;
  }
}

/**
 * Central Astro middleware enforcing admin session auth, CSRF protection,
 * and `X-Robots-Tag: noindex, nofollow, noarchive` + `Cache-Control: no-store` on `/admin*` and `/api/*`.
 */
export async function handleAdminMiddleware(
  context: Pick<APIContext, "request" | "url" | "locals">,
  next: MiddlewareNext,
  deps: AdminMiddlewareDeps = {},
): Promise<Response> {
  const { request, url, locals } = context;
  const pathname = url.pathname;

  const isAdminPage = isPathPrefix(pathname, "/admin");
  const isAdminApi = isPathPrefix(pathname, "/api/v1/admin");
  const isAnyApi = isPathPrefix(pathname, "/api");

  if (!isAdminPage && !isAnyApi) {
    return next();
  }

  const isAdminLoginPage = pathname === "/admin/login" || pathname === "/admin/login/";
  const isAdminLoginApi = pathname === "/api/v1/admin/login" || pathname === "/api/v1/admin/login/";

  if (isAdminPage || isAdminApi) {
    const rawToken = parseSessionCookie(request);
    const db = resolveDbSafely(deps.getDb ?? getRuntimeDb);
    const lookupSession = deps.getSessionAdmin ?? getSessionAdmin;
    const timeoutMs = deps.timeoutMs ?? MIDDLEWARE_DB_TIMEOUT_MS;

    let sessionUser: SafeAdminUser | null = null;
    if (rawToken && db) {
      try {
        sessionUser = await withTimeout(lookupSession(db, rawToken), timeoutMs);
      } catch {
        // Fail closed on DB timeout or transient error.
        sessionUser = null;
      }
    }

    locals.adminUser = sessionUser;
    locals.csrfToken = sessionUser ? deriveCsrfToken(sessionUser.sessionTokenHash) : null;
  }

  if (isAdminLoginApi) {
    return withAdminSecurityHeaders(await next());
  }

  if (isAdminLoginPage) {
    if (locals.adminUser) {
      return withAdminSecurityHeaders(
        new Response(null, { status: 302, headers: { Location: "/admin" } }),
      );
    }
    return withAdminSecurityHeaders(await next());
  }

  if (isAdminApi) {
    if (!locals.adminUser) {
      return adminJsonResponse(
        { ok: false, code: "UNAUTHORIZED", message: "Authentication required." },
        401,
      );
    }

    const method = request.method.toUpperCase();
    if (!SAFE_HTTP_METHODS.has(method)) {
      const providedToken = await extractCsrfToken(request);
      const csrfValid = verifyCsrfRequest(
        request,
        locals.adminUser.sessionTokenHash,
        providedToken,
      );
      if (!csrfValid) {
        return adminJsonResponse(
          { ok: false, code: "CSRF_INVALID", message: "Invalid or missing CSRF token." },
          403,
        );
      }
    }

    return withAdminSecurityHeaders(await next());
  }

  if (isAdminPage) {
    if (!locals.adminUser) {
      return withAdminSecurityHeaders(
        new Response(null, { status: 302, headers: { Location: "/admin/login" } }),
      );
    }

    const method = request.method.toUpperCase();
    if (!SAFE_HTTP_METHODS.has(method)) {
      const providedToken = await extractCsrfToken(request);
      const csrfValid = verifyCsrfRequest(
        request,
        locals.adminUser.sessionTokenHash,
        providedToken,
      );
      if (!csrfValid) {
        return adminJsonResponse(
          { ok: false, code: "CSRF_INVALID", message: "Invalid or missing CSRF token." },
          403,
        );
      }
    }

    return withAdminSecurityHeaders(await next());
  }

  // Non-admin /api/* routes still receive strict anti-indexing and no-store headers.
  return withAdminSecurityHeaders(await next());
}

export const onRequest: MiddlewareHandler = (context, next) => handleAdminMiddleware(context, next);
