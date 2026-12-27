import process from "node:process";
import {
  generateSubmissionId,
  jsonResponse,
  parseAndValidateSubmission,
  verifyTurnstileIfConfigured,
  type SubmissionPayload,
  type WorkerEnvBase,
} from "../../../../functions/api/_shared.js";
import { checkSlidingWindowRateLimit, hashIpForRateLimit } from "./rate-limit.js";

const SUBMISSION_RATE_LIMIT = 10;
const SUBMISSION_WINDOW_MS = 60_000;

export type SsrSubmissionEnv = Pick<WorkerEnvBase, "TURNSTILE_SECRET_KEY" | "TURNSTILE_VERIFY_URL">;

export type PreparedSsrSubmission =
  | {
      ok: true;
      id: string;
      createdAt: string;
      data: SubmissionPayload;
    }
  | {
      ok: false;
      response: Response;
    };

/**
 * Shared SSR validation, IP-hashed sliding-window rate limiting, and Turnstile verification
 * for `/api/contact` and `/api/report`.
 */
export async function prepareSsrSubmission(
  request: Request,
  kind: "contact" | "report",
  envOverride?: SsrSubmissionEnv,
): Promise<PreparedSsrSubmission> {
  const parsed = await parseAndValidateSubmission(request, kind);
  if (!parsed.ok) {
    return parsed;
  }

  const nowMs = Date.now();
  const bucketKey = `${kind}:${hashIpForRateLimit(parsed.clientIp)}`;
  const rateLimit = checkSlidingWindowRateLimit(
    bucketKey,
    SUBMISSION_RATE_LIMIT,
    SUBMISSION_WINDOW_MS,
    nowMs,
  );
  if (!rateLimit.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rateLimit.resetAtMs - nowMs) / 1000));
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: "Rate limit exceeded. Please try again later." },
        429,
        { "Retry-After": String(retryAfterSeconds) },
      ),
    };
  }

  const env: SsrSubmissionEnv = {
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    TURNSTILE_VERIFY_URL: process.env.TURNSTILE_VERIFY_URL,
    ...envOverride,
  };
  const turnstileFailure = await verifyTurnstileIfConfigured(
    parsed.data.turnstileToken,
    parsed.clientIp,
    env,
  );
  if (turnstileFailure) {
    return { ok: false, response: turnstileFailure };
  }

  return {
    ok: true,
    id: generateSubmissionId(),
    createdAt: new Date().toISOString(),
    data: parsed.data,
  };
}
