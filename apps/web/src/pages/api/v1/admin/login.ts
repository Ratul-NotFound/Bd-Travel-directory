import {
  authenticateAdmin,
  type AdminAuthMeta,
  type AdminAuthResult,
  type DbLike,
} from "@64places/db";
import type { APIRoute } from "astro";
import { z } from "zod";
import { getClientIp } from "../../../../../../../functions/api/_shared.js";
import {
  adminJsonResponse,
  buildSessionSetCookieHeader,
  deriveCsrfToken,
  isHttpsRequest,
  verifyLoginOrigin,
} from "../../../../lib/admin-auth.js";
import { TimeoutError, withTimeout } from "../../../../lib/db-timeout.js";
import { readBoundedTextBody } from "../../../../lib/partner-api.js";
import { checkSlidingWindowRateLimit, hashIpForRateLimit } from "../../../../lib/rate-limit.js";
import { getRuntimeDb } from "../../../../lib/runtime-db.js";

export const prerender = false;

const MAX_LOGIN_BODY_BYTES = 8 * 1024;
const LOGIN_RATE_LIMIT = 10;
const LOGIN_WINDOW_MS = 60_000;
const LOGIN_DB_TIMEOUT_MS = 5000;

const AdminLoginInputSchema = z.object({
  email: z.string().trim().email("A valid email address is required.").max(254),
  password: z.string().min(1, "Password is required.").max(256),
});

export interface AdminLoginRouteDeps {
  getDb?: () => DbLike | null;
  authenticateAdmin?: (
    db: DbLike,
    email: string,
    password: string,
    meta: AdminAuthMeta,
  ) => Promise<AdminAuthResult>;
  timeoutMs?: number;
  nowMs?: number;
  expectedOrigin?: string;
}

function parseLoginPayload(rawText: string, contentType: string): unknown | null {
  if (contentType.toLowerCase().includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(rawText);
    return {
      email: params.get("email") ?? "",
      password: params.get("password") ?? "",
    };
  }
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

/**
 * Handles `POST /api/v1/admin/login` with origin check, IP-hashed rate limiting,
 * scrypt verification, 5-attempt lockout, and HttpOnly session cookie issuance.
 */
export async function handleAdminLoginPost(
  request: Request,
  deps: AdminLoginRouteDeps = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return adminJsonResponse(
      { ok: false, code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
      405,
      { Allow: "POST" },
    );
  }

  if (!verifyLoginOrigin(request, deps.expectedOrigin)) {
    return adminJsonResponse(
      { ok: false, code: "CSRF_INVALID", message: "Cross-site login request rejected." },
      403,
    );
  }

  const bodyResult = await readBoundedTextBody(request, MAX_LOGIN_BODY_BYTES);
  if (!bodyResult.ok) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_BODY",
        message: "Request body exceeds size limit or is unreadable.",
      },
      400,
    );
  }

  const nowMs = deps.nowMs ?? Date.now();
  const clientIp = getClientIp(request);
  const ipHash = hashIpForRateLimit(clientIp);
  const rateLimit = checkSlidingWindowRateLimit(
    `admin-login:${ipHash}`,
    LOGIN_RATE_LIMIT,
    LOGIN_WINDOW_MS,
    nowMs,
  );
  if (!rateLimit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rateLimit.resetAtMs - nowMs) / 1000));
    return adminJsonResponse(
      { ok: false, code: "RATE_LIMIT_EXCEEDED", message: "Too many login attempts. Please wait." },
      429,
      { "Retry-After": String(retryAfterSeconds) },
    );
  }

  const rawPayload = parseLoginPayload(bodyResult.text, request.headers.get("content-type") ?? "");
  const parsed = AdminLoginInputSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return adminJsonResponse(
      {
        ok: false,
        code: "INVALID_INPUT",
        message: parsed.error.issues[0]?.message ?? "Valid email and password are required.",
      },
      400,
    );
  }

  const resolveDb = deps.getDb ?? getRuntimeDb;
  let db: DbLike | null = null;
  try {
    db = resolveDb();
  } catch {
    db = null;
  }

  if (!db) {
    return adminJsonResponse(
      { ok: false, code: "DB_UNAVAILABLE", message: "Database is not configured yet." },
      503,
    );
  }

  const authFn = deps.authenticateAdmin ?? authenticateAdmin;
  const timeoutMs = deps.timeoutMs ?? LOGIN_DB_TIMEOUT_MS;
  const userAgent = request.headers.get("user-agent")?.trim() || "unknown";

  let authResult: AdminAuthResult;
  try {
    authResult = await withTimeout(
      authFn(db, parsed.data.email, parsed.data.password, {
        ipHash,
        userAgent,
        now: new Date(nowMs),
      }),
      timeoutMs,
    );
  } catch (err) {
    if (err instanceof TimeoutError) {
      return adminJsonResponse(
        { ok: false, code: "DB_TIMEOUT", message: "Authentication timed out. Please try again." },
        503,
      );
    }
    return adminJsonResponse(
      { ok: false, code: "SERVER_ERROR", message: "Unable to process login." },
      500,
    );
  }

  if (!authResult.ok) {
    if (authResult.code === "LOCKED") {
      const retryAfterSeconds = authResult.lockedUntil
        ? Math.max(1, Math.ceil((authResult.lockedUntil.getTime() - nowMs) / 1000))
        : 900;
      return adminJsonResponse(
        {
          ok: false,
          code: "LOCKED",
          lockedUntil: authResult.lockedUntil ? authResult.lockedUntil.toISOString() : null,
          message: "Account temporarily locked. Please try again later.",
        },
        429,
        { "Retry-After": String(retryAfterSeconds) },
      );
    }
    return adminJsonResponse(
      { ok: false, code: "INVALID_CREDENTIALS", message: "Invalid email or password." },
      401,
    );
  }

  const isHttps = isHttpsRequest(request);
  const setCookieHeader = buildSessionSetCookieHeader(authResult.token, isHttps);
  const csrfToken = deriveCsrfToken(authResult.user.sessionTokenHash);

  return adminJsonResponse(
    {
      ok: true,
      user: {
        id: authResult.user.id,
        email: authResult.user.email,
        name: authResult.user.name,
        role: authResult.user.role,
        expiresAt: authResult.user.expiresAt.toISOString(),
      },
      csrfToken,
    },
    200,
    { "Set-Cookie": setCookieHeader },
  );
}

export const POST: APIRoute = async ({ request }) => handleAdminLoginPost(request);

export const ALL: APIRoute = async ({ request }) => handleAdminLoginPost(request);
