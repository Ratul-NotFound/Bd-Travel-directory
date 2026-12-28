import { createHash, timingSafeEqual } from "node:crypto";
import process from "node:process";
import { BRAND_NAME, SITE_ORIGIN } from "@64places/config";
import type { LifecycleNotificationEvent, LifecycleNotifier } from "@64places/db";

const DEFAULT_SITE_ORIGIN = SITE_ORIGIN;
const DEFAULT_RESEND_FROM = `${BRAND_NAME} <noreply@cholobangla.com>`;
const NOTIFIER_TIMEOUT_MS = 4_000;
const RESEND_EMAILS_ENDPOINT = "https://api.resend.com/emails";

export interface CreateRenewalNotifierConfig {
  resendApiKey?: string;
  webhookUrl?: string;
  siteOrigin?: string;
  fromEmail?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Verifies a cron request `Authorization: Bearer <secret>` header in constant time using
 * SHA-256 fixed-length 32-byte digests. Fails closed whenever `expectedSecret` is unset or blank.
 */
export function verifyCronAuthorization(
  request: Request,
  expectedSecret: string | undefined = process.env.CRON_SECRET,
): boolean {
  const normalizedExpected = expectedSecret?.trim();
  if (!normalizedExpected) {
    return false;
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    return false;
  }

  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const provided = bearerMatch?.[1]?.trim();
  if (!provided) {
    return false;
  }

  // Hash both values into fixed 32-byte SHA-256 buffers so timingSafeEqual leaks zero length info
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(normalizedExpected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function parseHttpsWebhookUrl(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeSiteOrigin(rawOrigin: string | undefined): string {
  const trimmed = rawOrigin?.trim();
  if (!trimmed) {
    return DEFAULT_SITE_ORIGIN;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_SITE_ORIGIN;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

async function postJsonWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  payload: unknown,
  headers: Record<string, string> = {},
): Promise<void> {
  const controller = new AbortController();
  const timerId = setTimeout(() => {
    controller.abort();
  }, NOTIFIER_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Renewal notification request failed with HTTP ${response.status}`);
    }
  } finally {
    clearTimeout(timerId);
  }
}

function buildRenewalEmailHtml(
  event: LifecycleNotificationEvent,
  renewalUrl: string,
  windowLabel: string,
): string {
  return [
    `<p>Hello ${escapeHtml(event.partnerNameEn)},</p>`,
    `<p>Your ${escapeHtml(BRAND_NAME)} featured campaign (<strong>${escapeHtml(event.trackingCode)}</strong>) for <strong>${escapeHtml(event.districtSlug)}</strong> (${escapeHtml(event.slot)}) is expiring within <strong>${windowLabel}</strong> on ${escapeHtml(event.endsAt.toISOString())}.</p>`,
    `<p><a href="${escapeHtml(renewalUrl)}">Renew your placement here</a></p>`,
  ].join("");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Creates a renewal notification dispatcher backed by optional HTTPS webhook and/or Resend API.
 * Cleanly no-ops with zero network calls when neither integration is configured.
 */
export function createRenewalNotifier(config: CreateRenewalNotifierConfig = {}): LifecycleNotifier {
  const resendApiKey = (config.resendApiKey ?? process.env.RESEND_API_KEY)?.trim() ?? "";
  const safeWebhookUrl = parseHttpsWebhookUrl(config.webhookUrl ?? process.env.RENEWAL_WEBHOOK_URL);

  if (!resendApiKey && !safeWebhookUrl) {
    return async () => {};
  }

  const siteOrigin = normalizeSiteOrigin(
    config.siteOrigin ?? process.env.SITE_ORIGIN ?? process.env.PUBLIC_SITE_URL,
  );
  const fromEmail =
    (config.fromEmail ?? process.env.RESEND_FROM_EMAIL)?.trim() || DEFAULT_RESEND_FROM;
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;

  return async (event: LifecycleNotificationEvent): Promise<void> => {
    const renewalUrl = `${siteOrigin}/en/partner/apply?district=${encodeURIComponent(event.districtSlug)}`;
    const windowLabel = event.kind === "1d" ? "24 hours" : "7 days";

    if (safeWebhookUrl) {
      await postJsonWithTimeout(fetchImpl, safeWebhookUrl, {
        type: "campaign_renewal_reminder",
        kind: event.kind,
        campaignId: event.campaignId,
        trackingCode: event.trackingCode,
        districtSlug: event.districtSlug,
        slot: event.slot,
        partnerNameEn: event.partnerNameEn,
        partnerNameBn: event.partnerNameBn,
        ownerEmail: event.ownerEmail,
        ownerPhone: event.ownerPhone,
        endsAt: event.endsAt.toISOString(),
        renewalUrl,
      });
    }

    const recipientEmail = event.ownerEmail?.trim();
    if (resendApiKey && recipientEmail) {
      await postJsonWithTimeout(
        fetchImpl,
        RESEND_EMAILS_ENDPOINT,
        {
          from: fromEmail,
          to: [recipientEmail],
          subject: `[${BRAND_NAME}] Featured campaign ${event.trackingCode} expires in ${windowLabel}`,
          text: `Your ${BRAND_NAME} featured campaign (${event.trackingCode}) for ${event.districtSlug} (${event.slot}) expires on ${event.endsAt.toISOString()}. Renew here: ${renewalUrl}`,
          html: buildRenewalEmailHtml(event, renewalUrl, windowLabel),
        },
        {
          Authorization: `Bearer ${resendApiKey}`,
        },
      );
    }
  };
}

/**
 * Builds a JSON `Response` for internal cron endpoints with strict no-cache and no-index headers.
 */
export function cronJsonResponse(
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
      headers.set(key, value);
    });
  }
  return new Response(JSON.stringify(body), { status, headers });
}
