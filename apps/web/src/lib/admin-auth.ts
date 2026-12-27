import { Buffer } from "node:buffer";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import process from "node:process";
import { hasAdminRole, type AdminRole, type SafeAdminUser } from "@64places/db";

export const ADMIN_SESSION_COOKIE = "64p_admin_session";
export const ADMIN_SESSION_COOKIE_HTTPS = "__Host-64p_admin_session";
const DEFAULT_SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

// Ephemeral 256-bit per-process fallback secret used only when `SESSION_SECRET` env var is unset.
let ephemeralProcessSecret: string | null = null;

function getSessionSecret(explicitSecret?: string): string {
  const explicit = explicitSecret?.trim();
  if (explicit) {
    return explicit;
  }
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }
  if (!ephemeralProcessSecret) {
    ephemeralProcessSecret = randomBytes(32).toString("hex");
  }
  return ephemeralProcessSecret;
}

/**
 * Determines whether the incoming request arrived over HTTPS.
 */
export function isHttpsRequest(request: Request): boolean {
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Returns the strict `__Host-` prefixed cookie name on HTTPS and standard name on local HTTP dev.
 */
export function getSessionCookieName(isHttps: boolean): string {
  return isHttps ? ADMIN_SESSION_COOKIE_HTTPS : ADMIN_SESSION_COOKIE;
}

/**
 * Parses the admin session cookie value matching the request protocol security level.
 */
export function parseSessionCookie(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const targetName = getSessionCookieName(isHttpsRequest(request));
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = pair.slice(0, eqIndex).trim();
    if (name !== targetName) {
      continue;
    }
    const rawVal = pair.slice(eqIndex + 1).trim();
    if (!rawVal) {
      return null;
    }
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Builds the `Set-Cookie` header for an authenticated admin session.
 */
export function buildSessionSetCookieHeader(
  token: string,
  isHttps: boolean,
  maxAgeSeconds: number = DEFAULT_SESSION_MAX_AGE_SECONDS,
): string {
  const name = getSessionCookieName(isHttps);
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

/**
 * Builds a clearing `Set-Cookie` header for admin logout.
 */
export function buildSessionClearCookieHeader(isHttps: boolean): string {
  const name = getSessionCookieName(isHttps);
  const parts = [
    `${name}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

/**
 * Derives an HMAC-SHA256 CSRF token bound to the current admin session token hash.
 */
export function deriveCsrfToken(sessionTokenHash: string, secret?: string): string {
  return createHmac("sha256", getSessionSecret(secret))
    .update(`csrf:${sessionTokenHash}`)
    .digest("base64url");
}

function parseUrlOrigin(rawUrl: string | null | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed || trimmed === "null") {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Checks whether `Origin` / `Referer` / `Sec-Fetch-Site` on an unauthenticated login POST
 * indicate a cross-site request forgery attempt.
 */
export function verifyLoginOrigin(request: Request, expectedOrigin?: string): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const targetOrigin = parseUrlOrigin(expectedOrigin ?? request.url);
  if (!targetOrigin) {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    return parseUrlOrigin(originHeader) === targetOrigin;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader !== null) {
    return parseUrlOrigin(refererHeader) === targetOrigin;
  }

  return true;
}

/**
 * Enforces strict same-origin (`Origin` or `Referer`) and constant-time HMAC CSRF token verification.
 */
export function verifyCsrfRequest(
  request: Request,
  sessionTokenHash: string,
  providedToken: string | null,
  expectedOrigin?: string,
): boolean {
  if (!sessionTokenHash || !providedToken || !providedToken.trim()) {
    return false;
  }

  const targetOrigin = parseUrlOrigin(expectedOrigin ?? request.url);
  if (!targetOrigin) {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    if (parseUrlOrigin(originHeader) !== targetOrigin) {
      return false;
    }
  } else {
    const refererHeader = request.headers.get("referer");
    if (!refererHeader || parseUrlOrigin(refererHeader) !== targetOrigin) {
      return false;
    }
  }

  const expectedToken = deriveCsrfToken(sessionTokenHash);
  const expectedBuf = Buffer.from(expectedToken, "utf8");
  const providedBuf = Buffer.from(providedToken.trim(), "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Extracts a CSRF token from `x-csrf-token` header or cloned form `_csrf` field without consuming the body.
 */
export async function extractCsrfToken(request: Request): Promise<string | null> {
  const headerToken = request.headers.get("x-csrf-token");
  if (headerToken && headerToken.trim()) {
    return headerToken.trim();
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    try {
      const formData = await request.clone().formData();
      const rawField = formData.get("_csrf");
      if (typeof rawField === "string" && rawField.trim()) {
        return rawField.trim();
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Builds a JSON `Response` with strict admin security and anti-indexing headers.
 */
export function adminJsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((value, key) => {
      if (key.toLowerCase() === "set-cookie") {
        headers.append(key, value);
      } else {
        headers.set(key, value);
      }
    });
  }
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Clones a `Response` with `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: no-store`.
 */
export function withAdminSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Guards an admin endpoint against unauthenticated (`401`) or unauthorized (`403`) access.
 */
export function requireAdminRole(
  locals: { adminUser?: SafeAdminUser | null } | undefined,
  allowedRoles: readonly AdminRole[],
): Response | null {
  if (!locals?.adminUser) {
    return adminJsonResponse(
      { ok: false, code: "UNAUTHORIZED", message: "Authentication required." },
      401,
    );
  }
  if (!hasAdminRole(locals.adminUser.role, allowedRoles)) {
    return adminJsonResponse(
      { ok: false, code: "FORBIDDEN", message: "Insufficient permissions." },
      403,
    );
  }
  return null;
}
