import { Buffer } from "node:buffer";
import process from "node:process";
import { SITE_ORIGIN } from "@64places/config";

const DEFAULT_FALLBACK_SITE_ORIGIN = SITE_ORIGIN;

export const TRACKING_CODE_RE = /^64P-\d{4}-[A-Z0-9]{4,}$/;

/**
 * Normalizes a partner application tracking code by trimming whitespace and uppercasing.
 */
export function normalizeTrackingCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Builds a `no-store` / `noindex` JSON response for partner onboarding and webhook routes.
 */
export function partnerJsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export type BoundedBodyReadResult = { ok: true; text: string } | { ok: false; response: Response };

/**
 * Reads a request body as UTF-8 text while enforcing a strict maximum byte ceiling.
 */
export async function readBoundedTextBody(
  request: Request,
  maxBytes: number,
): Promise<BoundedBodyReadResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        response: partnerJsonResponse(
          { ok: false, code: "PAYLOAD_TOO_LARGE", message: "Request body exceeds size limit." },
          400,
        ),
      };
    }
  }

  let text = "";
  try {
    text = await request.text();
  } catch {
    return {
      ok: false,
      response: partnerJsonResponse(
        { ok: false, code: "INVALID_BODY", message: "Unable to read request body." },
        400,
      ),
    };
  }

  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return {
      ok: false,
      response: partnerJsonResponse(
        { ok: false, code: "PAYLOAD_TOO_LARGE", message: "Request body exceeds size limit." },
        400,
      ),
    };
  }

  return { ok: true, text };
}

function parseAllowedOrigin(rawOrigin: string | undefined): string | null {
  const trimmed = rawOrigin?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isLocalDev = host === "127.0.0.1" || host === "localhost" || host === "[::1]";
    if (parsed.protocol === "https:" || (parsed.protocol === "http:" && isLocalDev)) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves the canonical site origin for gateway callback URLs without trusting spoofable forwarding headers.
 */
export function resolveRequestOrigin(request: Request, explicitOrigin?: string): string {
  const fromExplicit = parseAllowedOrigin(explicitOrigin);
  if (fromExplicit) {
    return fromExplicit;
  }

  const fromEnv = parseAllowedOrigin(process.env.SITE_ORIGIN || process.env.PUBLIC_SITE_URL);
  if (fromEnv) {
    return fromEnv;
  }

  const fromRequest = parseAllowedOrigin(request.url);
  if (fromRequest) {
    return fromRequest;
  }

  return DEFAULT_FALLBACK_SITE_ORIGIN;
}
