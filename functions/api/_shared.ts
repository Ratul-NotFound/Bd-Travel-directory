import { z } from "zod";

/**
 * Minimal Cloudflare KV namespace contract compatible with Workers runtime and test mocks.
 */
export interface KVNamespaceLike {
  get(key: string, type?: "text"): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

/**
 * Minimal Cloudflare Pages Functions context using pure Web Standards.
 */
export interface PagesContext<Env = WorkerEnvBase> {
  request: Request;
  env: Env;
  params?: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * Shared environment bindings for 64 Places Edge Functions.
 */
export interface WorkerEnvBase {
  CACHE_KV?: KVNamespaceLike;
  RATE_LIMIT_KV?: KVNamespaceLike;
  SUBMISSIONS_KV?: KVNamespaceLike;
  ALLOW_UNBOUND_SUBMISSIONS?: string;
  TURNSTILE_SECRET_KEY?: string;
  OPEN_METEO_API_URL?: string;
  FX_API_URL?: string;
  TURNSTILE_VERIFY_URL?: string;
}

export const SAFE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SUBMISSION_TTL_SECONDS = 365 * 24 * 60 * 60; // 12 months (<= 365 days per Spec §5.2)
export const DEFAULT_FETCH_TIMEOUT_MS = 4000;
const TURNSTILE_DEFAULT_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const SubmissionTopicSchema = z.enum([
  "general",
  "outdated",
  "tip",
  "partnership",
  "privacy",
  "press",
]);

function normalizeOptionalString(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

const OptionalSlugSchema = z.preprocess(
  normalizeOptionalString,
  z.string().regex(SAFE_SLUG_RE, "District must be a lowercase kebab-case slug").optional(),
);

const OptionalRouteSchema = z.preprocess(
  normalizeOptionalString,
  z.string().max(120, "Route ID must be 120 characters or fewer").optional(),
);

const OptionalTokenSchema = z.preprocess(normalizeOptionalString, z.string().max(2048).optional());

export function createSubmissionSchema(kind: "contact" | "report") {
  const baseSchema = z.object({
    topic: SubmissionTopicSchema.default(kind === "report" ? "outdated" : "general"),
    district: OptionalSlugSchema,
    route: OptionalRouteSchema,
    name: z.string().trim().min(1, "Name is required").max(120),
    email: z.string().trim().email("A valid email address is required").max(200),
    message: z.string().trim().min(10, "Message must be at least 10 characters").max(4000),
    turnstileToken: OptionalTokenSchema,
    website: z.string().max(500).optional(),
  });

  if (kind === "report") {
    return baseSchema.superRefine((data, ctx) => {
      if (!data.district && data.topic !== "outdated") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Report submissions require a valid district or topic "outdated"',
          path: ["district"],
        });
      }
    });
  }

  return baseSchema;
}

export function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function firstForwardedIp(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const first = value.split(",")[0]?.trim();
  return first || null;
}

export function getClientIp(request: Request): string {
  const vercelIp = firstForwardedIp(request.headers.get("x-vercel-forwarded-for"));
  if (vercelIp) {
    return vercelIp;
  }

  const isVercel = typeof process !== "undefined" && process.env?.VERCEL === "1";
  const hasCfRay = request.headers.has("cf-ray");
  if (!isVercel || hasCfRay) {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) {
      return cfIp;
    }
  }

  if (!hasCfRay) {
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) {
      return realIp;
    }
  }

  const forwarded = firstForwardedIp(request.headers.get("x-forwarded-for"));
  if (forwarded) {
    return forwarded;
  }

  return "unknown";
}

export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
  nowMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Fixed-window KV-backed rate limit guard. Fails open on transient KV read/write errors
 * so temporary KV outages do not take public read/contact routes offline.
 */
export async function checkRateLimit(
  kv: KVNamespaceLike | undefined,
  bucketKey: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  if (!kv) {
    return { allowed: true, remaining: options.limit, retryAfterSeconds: 0 };
  }

  const nowMs = options.nowMs ?? Date.now();
  const windowMs = options.windowSeconds * 1000;
  const bucket = Math.floor(nowMs / windowMs);
  const key = `ratelimit:${bucketKey}:${bucket}`;
  const retryAfterSeconds = Math.max(1, Math.ceil(((bucket + 1) * windowMs - nowMs) / 1000));

  try {
    const rawCount = await kv.get(key, "text");
    const parsedCount = rawCount === null ? 0 : Number.parseInt(rawCount, 10);
    const currentCount = Number.isFinite(parsedCount) && parsedCount >= 0 ? parsedCount : 0;

    if (currentCount >= options.limit) {
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    const nextCount = currentCount + 1;
    await kv.put(key, String(nextCount), {
      expirationTtl: Math.max(60, options.windowSeconds),
    });
    return {
      allowed: true,
      remaining: Math.max(0, options.limit - nextCount),
      retryAfterSeconds: 0,
    };
  } catch {
    return { allowed: true, remaining: options.limit, retryAfterSeconds: 0 };
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Verifies a Cloudflare Turnstile response token against the siteverify API.
 * Fails closed (`false`) on missing token, non-OK HTTP status, or network error.
 */
export async function verifyTurnstile(
  token: string | undefined,
  secretKey: string,
  remoteIp?: string,
  verifyUrl: string = TURNSTILE_DEFAULT_VERIFY_URL,
): Promise<boolean> {
  const trimmedToken = token?.trim() ?? "";
  if (!trimmedToken) {
    return false;
  }

  const form = new URLSearchParams({
    secret: secretKey,
    response: trimmedToken,
  });
  if (remoteIp && remoteIp !== "unknown") {
    form.set("remoteip", remoteIp);
  }

  try {
    const res = await fetchWithTimeout(verifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!res.ok) {
      return false;
    }
    const payload: unknown = await res.json();
    return (
      typeof payload === "object" &&
      payload !== null &&
      "success" in payload &&
      (payload as { success: unknown }).success === true
    );
  } catch {
    return false;
  }
}

export function generateSubmissionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export type SubmissionPayload = z.infer<ReturnType<typeof createSubmissionSchema>>;

export type ParsedSubmissionResult =
  { ok: true; data: SubmissionPayload; clientIp: string } | { ok: false; response: Response };

/**
 * Parses JSON or form submission bodies, rejects non-POST / honeypot traps, and validates via Zod.
 */
export async function parseAndValidateSubmission(
  request: Request,
  kind: "contact" | "report",
): Promise<ParsedSubmissionResult> {
  if (request.method !== "POST") {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "Method not allowed" }, 405, {
        Allow: "POST",
      }),
    };
  }

  let rawBody: unknown;
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    try {
      const formData = await request.formData();
      const formRecord: Record<string, unknown> = {};
      formData.forEach((value, key) => {
        if (typeof value === "string") {
          formRecord[key] = value;
        }
      });
      if (
        formRecord.turnstileToken === undefined &&
        typeof formRecord["cf-turnstile-response"] === "string"
      ) {
        formRecord.turnstileToken = formRecord["cf-turnstile-response"];
      }
      rawBody = formRecord;
    } catch {
      return { ok: false, response: jsonResponse({ ok: false, error: "Invalid form body" }, 400) };
    }
  } else {
    try {
      rawBody = await request.json();
    } catch {
      return { ok: false, response: jsonResponse({ ok: false, error: "Invalid JSON body" }, 400) };
    }
  }

  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "Request body must be a JSON object" }, 400),
    };
  }

  const record = rawBody as Record<string, unknown>;
  if (typeof record.website === "string" && record.website.trim() !== "") {
    return { ok: false, response: jsonResponse({ ok: false, error: "Submission rejected" }, 400) };
  }

  const schema = createSubmissionSchema(kind);
  const parsed = schema.safeParse(record);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: "Validation failed",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        400,
      ),
    };
  }

  return {
    ok: true,
    data: parsed.data,
    clientIp: getClientIp(request),
  };
}

/**
 * Verifies Turnstile token when `TURNSTILE_SECRET_KEY` is configured, returning a 403 Response on failure.
 */
export async function verifyTurnstileIfConfigured(
  token: string | undefined,
  clientIp: string,
  env: Pick<WorkerEnvBase, "TURNSTILE_SECRET_KEY" | "TURNSTILE_VERIFY_URL">,
): Promise<Response | null> {
  const turnstileSecret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!turnstileSecret) {
    return null;
  }
  const verified = await verifyTurnstile(
    token,
    turnstileSecret,
    clientIp,
    env.TURNSTILE_VERIFY_URL,
  );
  if (!verified) {
    return jsonResponse({ ok: false, error: "Bot verification failed" }, 403);
  }
  return null;
}

export interface HandleSubmissionOptions {
  kind: "contact" | "report";
  rateLimitMax?: number;
  rateLimitWindowSeconds?: number;
}

/**
 * Shared handler for `/api/contact` and `/api/report`:
 * enforces POST, honeypot rejection, Zod validation, KV rate limiting,
 * Turnstile verification (when configured), and 12-month KV submission storage.
 */
export async function handleSubmission(
  context: PagesContext<WorkerEnvBase>,
  options: HandleSubmissionOptions,
): Promise<Response> {
  const { request, env } = context;

  const parsedResult = await parseAndValidateSubmission(request, options.kind);
  if (!parsedResult.ok) {
    return parsedResult.response;
  }

  const { data, clientIp } = parsedResult;
  const rateLimitKv = env.RATE_LIMIT_KV ?? env.CACHE_KV;
  const rateLimit = await checkRateLimit(rateLimitKv, `${options.kind}:${clientIp}`, {
    limit: options.rateLimitMax ?? 10,
    windowSeconds: options.rateLimitWindowSeconds ?? 60,
  });

  if (!rateLimit.allowed) {
    return jsonResponse({ ok: false, error: "Rate limit exceeded. Please try again later." }, 429, {
      "Retry-After": String(rateLimit.retryAfterSeconds),
    });
  }

  const turnstileFailure = await verifyTurnstileIfConfigured(data.turnstileToken, clientIp, env);
  if (turnstileFailure) {
    return turnstileFailure;
  }

  const id = generateSubmissionId();
  const createdAt = new Date().toISOString();
  const storedRecord = {
    id,
    kind: options.kind,
    topic: data.topic,
    ...(data.district ? { district: data.district } : {}),
    ...(data.route ? { route: data.route } : {}),
    name: data.name,
    email: data.email,
    message: data.message,
    createdAt,
  };

  let stored = false;
  if (env.SUBMISSIONS_KV) {
    try {
      await env.SUBMISSIONS_KV.put(
        `submission:${options.kind}:${Date.now()}:${id}`,
        JSON.stringify(storedRecord),
        { expirationTtl: SUBMISSION_TTL_SECONDS },
      );
      stored = true;
    } catch {
      return jsonResponse({ ok: false, error: "Storage unavailable" }, 503);
    }
  } else if (env.ALLOW_UNBOUND_SUBMISSIONS !== "true") {
    return jsonResponse({ ok: false, error: "Submissions storage unavailable" }, 503);
  }

  return jsonResponse(
    {
      ok: true,
      id,
      kind: options.kind,
      stored,
    },
    201,
  );
}
