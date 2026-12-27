import { hashPassword, hashSessionToken, type DbLike, type SafeAdminUser } from "@64places/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_SESSION_COOKIE,
  buildSessionClearCookieHeader,
  buildSessionSetCookieHeader,
  deriveCsrfToken,
  parseSessionCookie,
  requireAdminRole,
  verifyCsrfRequest,
} from "./admin-auth.js";
import { resetRateLimitStore } from "./rate-limit.js";
import { handleAdminMiddleware } from "../middleware.js";
import { handleAdminLoginPost } from "../pages/api/v1/admin/login.js";
import { handleAdminLogoutPost } from "../pages/api/v1/admin/logout.js";

const SAMPLE_SESSION_HASH = hashSessionToken("sample-raw-session-token-xyz");

function makeSafeAdminUser(
  role: SafeAdminUser["role"] = "super_admin",
  overrides: Partial<SafeAdminUser> = {},
): SafeAdminUser {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "admin@64places.bd",
    name: "Admin User",
    role,
    sessionTokenHash: SAMPLE_SESSION_HASH,
    expiresAt: new Date("2027-01-05T00:00:00Z"),
    ...overrides,
  };
}

beforeEach(() => {
  resetRateLimitStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetRateLimitStore();
});

describe("lib/admin-auth cookies, CSRF & RBAC", () => {
  it("builds and parses __Host-64p_admin_session on HTTPS and 64p_admin_session on HTTP", () => {
    const httpsCookie = buildSessionSetCookieHeader("raw-token-abc", true);
    expect(httpsCookie).toContain("__Host-64p_admin_session=raw-token-abc");
    expect(httpsCookie).toContain("HttpOnly");
    expect(httpsCookie).toContain("SameSite=Lax");
    expect(httpsCookie).toContain("Path=/");
    expect(httpsCookie).toContain("Secure");

    const httpCookie = buildSessionSetCookieHeader("raw-token-abc", false);
    expect(httpCookie).toContain(`${ADMIN_SESSION_COOKIE}=raw-token-abc`);
    expect(httpCookie).toContain("HttpOnly");
    expect(httpCookie).toContain("SameSite=Lax");
    expect(httpCookie).toContain("Path=/");
    expect(httpCookie).not.toContain("Secure");

    const httpsReq = new Request("https://64places.bd/admin", {
      headers: { cookie: "__Host-64p_admin_session=raw-token-abc; other=1" },
    });
    expect(parseSessionCookie(httpsReq)).toBe("raw-token-abc");

    // HTTPS must ignore unprefixed cookie planted by a subdomain
    const downgradeReq = new Request("https://64places.bd/admin", {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=forged-token` },
    });
    expect(parseSessionCookie(downgradeReq)).toBeNull();

    const httpReq = new Request("http://127.0.0.1:4321/admin", {
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=local-token` },
    });
    expect(parseSessionCookie(httpReq)).toBe("local-token");

    const cleared = buildSessionClearCookieHeader(true);
    expect(cleared).toContain("__Host-64p_admin_session=");
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("Secure");
  });

  it("verifies HMAC CSRF tokens and rejects external Origin, null Origin, and tampered tokens (Review Focus #2)", () => {
    const token = deriveCsrfToken(SAMPLE_SESSION_HASH, "test-session-secret-32-bytes-min");

    // Temporarily bind env secret for verifyCsrfRequest without explicit secret param
    const prevSecret = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "test-session-secret-32-bytes-min";
    try {
      const validReq = new Request("https://64places.bd/api/v1/admin/monetization", {
        method: "PUT",
        headers: {
          Origin: "https://64places.bd",
          "x-csrf-token": token,
        },
      });
      expect(verifyCsrfRequest(validReq, SAMPLE_SESSION_HASH, token)).toBe(true);

      const evilOriginReq = new Request("https://64places.bd/api/v1/admin/monetization", {
        method: "PUT",
        headers: {
          Origin: "https://evil.example",
          "x-csrf-token": token,
        },
      });
      expect(verifyCsrfRequest(evilOriginReq, SAMPLE_SESSION_HASH, token)).toBe(false);

      const nullOriginReq = new Request("https://64places.bd/api/v1/admin/monetization", {
        method: "PUT",
        headers: {
          Origin: "null",
          "x-csrf-token": token,
        },
      });
      expect(verifyCsrfRequest(nullOriginReq, SAMPLE_SESSION_HASH, token)).toBe(false);

      const missingHeaderReq = new Request("https://64places.bd/api/v1/admin/monetization", {
        method: "PUT",
      });
      expect(verifyCsrfRequest(missingHeaderReq, SAMPLE_SESSION_HASH, token)).toBe(false);

      const sameOriginRefererReq = new Request("https://64places.bd/api/v1/admin/monetization", {
        method: "PUT",
        headers: {
          Referer: "https://64places.bd/admin/monetization",
        },
      });
      expect(verifyCsrfRequest(sameOriginRefererReq, SAMPLE_SESSION_HASH, token)).toBe(true);

      expect(verifyCsrfRequest(validReq, SAMPLE_SESSION_HASH, null)).toBe(false);
      expect(verifyCsrfRequest(validReq, SAMPLE_SESSION_HASH, "tampered-token")).toBe(false);
      expect(verifyCsrfRequest(validReq, hashSessionToken("different-session"), token)).toBe(false);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.SESSION_SECRET;
      } else {
        process.env.SESSION_SECRET = prevSecret;
      }
    }
  });

  it("enforces role permissions in requireAdminRole (Review Focus #1)", () => {
    expect(requireAdminRole(undefined, ["super_admin"])?.status).toBe(401);
    expect(requireAdminRole({ adminUser: null }, ["super_admin"])?.status).toBe(401);

    const modLocals = { adminUser: makeSafeAdminUser("moderator") };
    const forbidden = requireAdminRole(modLocals, ["super_admin", "finance"]);
    expect(forbidden?.status).toBe(403);

    const financeLocals = { adminUser: makeSafeAdminUser("finance") };
    expect(requireAdminRole(financeLocals, ["super_admin", "finance"])).toBeNull();

    const superLocals = { adminUser: makeSafeAdminUser("super_admin") };
    expect(requireAdminRole(superLocals, ["finance"])).toBeNull();
  });
});

describe("POST /api/v1/admin/login and /api/v1/admin/logout", () => {
  it("sets HttpOnly session cookie on valid login, rejects bad creds (401), lockout (429), and cross-site Origin (403)", async () => {
    const fakeDb = {} as DbLike;

    // Cross-site login forgery rejected
    const crossSiteRes = await handleAdminLoginPost(
      new Request("https://64places.bd/api/v1/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
        },
        body: JSON.stringify({ email: "admin@64places.bd", password: "SecretPassword123!" }),
      }),
      { getDb: () => fakeDb },
    );
    expect(crossSiteRes.status).toBe(403);

    // DB unconfigured -> 503
    const noDbRes = await handleAdminLoginPost(
      new Request("https://64places.bd/api/v1/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://64places.bd",
          "x-forwarded-for": "198.51.100.10",
        },
        body: JSON.stringify({ email: "admin@64places.bd", password: "SecretPassword123!" }),
      }),
      { getDb: () => null },
    );
    expect(noDbRes.status).toBe(503);

    // Invalid credentials -> 401
    const badCredsRes = await handleAdminLoginPost(
      new Request("https://64places.bd/api/v1/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://64places.bd",
          "x-forwarded-for": "198.51.100.11",
        },
        body: JSON.stringify({ email: "admin@64places.bd", password: "WrongPassword" }),
      }),
      {
        getDb: () => fakeDb,
        authenticateAdmin: async () => ({ ok: false, code: "INVALID_CREDENTIALS" }),
      },
    );
    expect(badCredsRes.status).toBe(401);

    // Locked account -> 429
    const lockedRes = await handleAdminLoginPost(
      new Request("https://64places.bd/api/v1/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://64places.bd",
          "x-forwarded-for": "198.51.100.12",
        },
        body: JSON.stringify({ email: "admin@64places.bd", password: "SecretPassword123!" }),
      }),
      {
        getDb: () => fakeDb,
        nowMs: 1_700_000_000_000,
        authenticateAdmin: async () => ({
          ok: false,
          code: "LOCKED",
          lockedUntil: new Date(1_700_000_000_000 + 15 * 60 * 1000),
        }),
      },
    );
    expect(lockedRes.status).toBe(429);
    expect(Number(lockedRes.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

    // Success -> 200 + Set-Cookie + noindex/no-store
    const user = makeSafeAdminUser("super_admin");
    const okRes = await handleAdminLoginPost(
      new Request("https://64places.bd/api/v1/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://64places.bd",
          "x-forwarded-for": "198.51.100.13",
        },
        body: JSON.stringify({ email: "admin@64places.bd", password: "SecretPassword123!" }),
      }),
      {
        getDb: () => fakeDb,
        authenticateAdmin: async () => ({
          ok: true,
          token: "raw-opaque-token-123456",
          user,
        }),
      },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const setCookie = okRes.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain("__Host-64p_admin_session=raw-opaque-token-123456");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Secure");

    const okJson = (await okRes.json()) as {
      ok: boolean;
      user: Record<string, unknown>;
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.user.email).toBe("admin@64places.bd");
    expect(okJson.user.sessionTokenHash).toBeUndefined();
    expect(hashPassword("check-unused")).not.toBe("");
  });

  it("enforces 10 requests per 60s IP rate limit on /api/v1/admin/login", async () => {
    const fakeDb = {} as DbLike;
    const statuses: number[] = [];
    let retryAfter: string | null = null;

    for (let i = 0; i < 11; i += 1) {
      const res = await handleAdminLoginPost(
        new Request("https://64places.bd/api/v1/admin/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://64places.bd",
            "x-forwarded-for": "203.0.113.44",
          },
          body: JSON.stringify({ email: "admin@64places.bd", password: "WrongPassword" }),
        }),
        {
          getDb: () => fakeDb,
          nowMs: 1_700_000_000_000 + i * 100,
          authenticateAdmin: async () => ({ ok: false, code: "INVALID_CREDENTIALS" }),
        },
      );
      statuses.push(res.status);
      retryAfter = res.headers.get("Retry-After");
    }

    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses[10]).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });

  it("revokes session and clears cookie on logout", async () => {
    const fakeDb = {} as DbLike;
    const revokeSpy = vi.fn(async () => {});

    const res = await handleAdminLogoutPost(
      new Request("https://64places.bd/api/v1/admin/logout", {
        method: "POST",
        headers: {
          cookie: "__Host-64p_admin_session=session-to-revoke",
        },
      }),
      {
        getDb: () => fakeDb,
        revokeSession: revokeSpy,
      },
    );

    expect(res.status).toBe(200);
    expect(revokeSpy).toHaveBeenCalledWith(fakeDb, "session-to-revoke");
    expect(res.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("Admin middleware (auth, redirects, CSRF, X-Robots-Tag)", () => {
  it("redirects unauthenticated /admin/** HTML requests to /admin/login with noindex & no-store", async () => {
    const nextSpy = vi.fn(async () => new Response("<html>admin</html>", { status: 200 }));
    const locals: App.Locals = {};

    const res = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/admin/approvals"),
        url: new URL("https://64places.bd/admin/approvals"),
        locals,
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => null },
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/admin/login");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(nextSpy).not.toHaveBeenCalled();
  });

  it("returns 401 for unauthenticated /api/v1/admin/** and allows /admin/login & /api/v1/admin/login", async () => {
    const nextSpy = vi.fn(async () => new Response("ok", { status: 200 }));

    const apiRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", { method: "PUT" }),
        url: new URL("https://64places.bd/api/v1/admin/monetization"),
        locals: {},
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => null },
    );
    expect(apiRes.status).toBe(401);
    expect(apiRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(nextSpy).not.toHaveBeenCalled();

    const loginPageRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/admin/login"),
        url: new URL("https://64places.bd/admin/login"),
        locals: {},
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => null },
    );
    expect(loginPageRes.status).toBe(200);
    expect(loginPageRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(nextSpy).toHaveBeenCalledTimes(1);

    const loginApiRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/api/v1/admin/login", { method: "POST" }),
        url: new URL("https://64places.bd/api/v1/admin/login"),
        locals: {},
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => null },
    );
    expect(loginApiRes.status).toBe(200);
    expect(loginApiRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(nextSpy).toHaveBeenCalledTimes(2);
  });

  it("blocks state-changing /api/v1/admin/** with 403 CSRF_INVALID on missing/bad CSRF or external Origin and allows valid CSRF (Review Focus #2)", async () => {
    const user = makeSafeAdminUser("super_admin");
    const csrfToken = deriveCsrfToken(user.sessionTokenHash);
    const nextSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));

    // External origin -> 403 CSRF_INVALID
    const evilRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: {
            cookie: "__Host-64p_admin_session=valid-token",
            Origin: "https://evil.example",
            "x-csrf-token": csrfToken,
          },
        }),
        url: new URL("https://64places.bd/api/v1/admin/monetization"),
        locals: {},
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => user },
    );
    expect(evilRes.status).toBe(403);
    expect((await evilRes.json()).code).toBe("CSRF_INVALID");
    expect(nextSpy).not.toHaveBeenCalled();

    // Missing CSRF token -> 403 CSRF_INVALID
    const missingTokenRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "POST",
          headers: {
            cookie: "__Host-64p_admin_session=valid-token",
            Origin: "https://64places.bd",
          },
        }),
        url: new URL("https://64places.bd/api/v1/admin/monetization"),
        locals: {},
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => user },
    );
    expect(missingTokenRes.status).toBe(403);
    expect(nextSpy).not.toHaveBeenCalled();

    // Valid CSRF token & same Origin -> passes, populates locals
    const locals: App.Locals = {};
    const okRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/api/v1/admin/monetization", {
          method: "PUT",
          headers: {
            cookie: "__Host-64p_admin_session=valid-token",
            Origin: "https://64places.bd",
            "x-csrf-token": csrfToken,
          },
        }),
        url: new URL("https://64places.bd/api/v1/admin/monetization"),
        locals,
      },
      nextSpy,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => user },
    );
    expect(okRes.status).toBe(200);
    expect(locals.adminUser).toEqual(user);
    expect(locals.csrfToken).toBe(csrfToken);
    expect(nextSpy).toHaveBeenCalledTimes(1);
  });

  it("attaches X-Robots-Tag and Cache-Control on /api/* and leaves public routes untouched", async () => {
    const apiNext = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const apiRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/api/v1/placements?district=dhaka"),
        url: new URL("https://64places.bd/api/v1/placements?district=dhaka"),
        locals: {},
      },
      apiNext,
    );
    expect(apiRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(apiRes.headers.get("Cache-Control")).toBe("no-store");

    const publicNext = vi.fn(async () => new Response("<html>public</html>", { status: 200 }));
    const publicRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/en/dhaka/"),
        url: new URL("https://64places.bd/en/dhaka/"),
        locals: {},
      },
      publicNext,
    );
    expect(publicRes.headers.get("X-Robots-Tag")).toBeNull();
    expect(publicRes.headers.get("Cache-Control")).toBeNull();
  });

  it("redirects already-authenticated /admin/login to /admin and supports form _csrf without consuming body", async () => {
    const user = makeSafeAdminUser("super_admin");
    const csrfToken = deriveCsrfToken(user.sessionTokenHash);

    const loginRedirectNext = vi.fn(async () => new Response("login page", { status: 200 }));
    const redirectRes = await handleAdminMiddleware(
      {
        request: new Request("https://64places.bd/admin/login", {
          headers: { cookie: "__Host-64p_admin_session=valid-token" },
        }),
        url: new URL("https://64places.bd/admin/login"),
        locals: {},
      },
      loginRedirectNext,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => user },
    );
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get("Location")).toBe("/admin");
    expect(loginRedirectNext).not.toHaveBeenCalled();

    const formRequest = new Request("https://64places.bd/api/v1/admin/logout", {
      method: "POST",
      headers: {
        cookie: "__Host-64p_admin_session=valid-token",
        Origin: "https://64places.bd",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ _csrf: csrfToken, action: "logout" }).toString(),
    });

    const formNext = vi.fn(async () => {
      const formData = await formRequest.formData();
      expect(formData.get("action")).toBe("logout");
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const formRes = await handleAdminMiddleware(
      {
        request: formRequest,
        url: new URL("https://64places.bd/api/v1/admin/logout"),
        locals: {},
      },
      formNext,
      { getDb: () => ({}) as DbLike, getSessionAdmin: async () => user },
    );
    expect(formRes.status).toBe(200);
    expect(formNext).toHaveBeenCalledTimes(1);
  });
});
