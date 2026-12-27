import {
  getSeasonalDistrictsForMonth,
  getSeasonalSpotlightSetting,
  listActivePartnerWebsites,
  recordCronRun,
  upsertOpenProposal,
  upsertSeasonalSpotlightSetting,
  type CronTriggerSource,
  type DbLike,
} from "@64places/db";
import { isRouteStale, type DistrictBundle } from "@64places/schema";
import { LocalJsonContentSource } from "./content/local-source.js";

const DEFAULT_CHECK_TIMEOUT_MS = 4_000;
const MAX_REDIRECTS = 4;
const LINK_CHECK_CONCURRENCY = 5;
const STALE_ROUTE_THRESHOLD_DAYS = 90;
const BD_UTC_OFFSET_MS = 6 * 3_600_000;
const IPV4_DOTTED_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export interface UrlHealthResult {
  ok: boolean;
  status?: number;
  error?: string;
}

export interface ExecuteFreshnessCheckOptions {
  now?: Date;
  triggerSource?: CronTriggerSource;
  loadBundles?: () => Promise<DistrictBundle[]>;
  fetchImpl?: typeof fetch;
}

export interface FreshnessCheckResult {
  scannedDistricts: number;
  staleRoutesFound: number;
  linksChecked: number;
  brokenLinksFound: number;
  seasonalRotated: boolean;
  month: number;
  featuredDistrictSlugs: string[];
}

function isBlockedIpv4(host: string): boolean {
  const match = IPV4_DOTTED_RE.exec(host);
  if (!match) {
    return false;
  }
  const octets = match.slice(1).map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const a = octets[0]!;
  const b = octets[1]!;

  if (a === 0 || a === 10 || a === 127 || a >= 224) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  return false;
}

function isBlockedHost(rawHostname: string): boolean {
  const bare = rawHostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");

  if (!bare) {
    return true;
  }

  if (
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare.endsWith(".local") ||
    bare.endsWith(".internal")
  ) {
    return true;
  }

  // Block IPv6 loopback, unspecified, link-local, unique-local, and IPv4-mapped ranges
  if (
    bare === "::1" ||
    bare === "::" ||
    bare.startsWith("fe80:") ||
    bare.startsWith("fc") ||
    bare.startsWith("fd") ||
    bare.startsWith("::ffff:") ||
    bare.includes(":")
  ) {
    return true;
  }

  return isBlockedIpv4(bare);
}

function validatePublicHttpsUrl(
  rawUrl: string,
  baseUrl?: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "INVALID_URL" };
  }

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
  } catch {
    return { ok: false, error: "INVALID_URL" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "UNSAFE_PROTOCOL" };
  }

  if (parsed.username || parsed.password || isBlockedHost(parsed.hostname)) {
    return { ok: false, error: "SSRF_BLOCKED_HOST" };
  }

  return { ok: true, url: parsed.toString() };
}

async function fetchHopWithAbort(
  url: string,
  signal: AbortSignal,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const onAbort = () => {
      reject(new Error(`Request timed out after ${timeoutMs}ms`));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    Promise.resolve(
      fetchImpl(url, {
        method: "HEAD",
        redirect: "manual",
        signal,
      }),
    )
      .then(async (res) => {
        if (res.status === 405 && !signal.aborted) {
          await res.body?.cancel().catch(() => {});
          return fetchImpl(url, {
            method: "GET",
            redirect: "manual",
            signal,
          });
        }
        return res;
      })
      .then((res) => {
        signal.removeEventListener("abort", onAbort);
        resolve(res);
      })
      .catch((err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      });
  });
}

/**
 * Validates that `rawUrl` is a public `https://` target (blocking SSRF targets such as HTTP,
 * localhost, trailing-dot hostnames, and private/metadata IP ranges) and performs a bounded `HEAD`
 * request (falling back to `GET` on HTTP `405`, and manually validating up to 4 redirects) with
 * an `AbortController` timeout. Never throws unhandled rejections.
 */
export async function checkUrlHealth(
  rawUrl: string,
  timeoutMs: number = DEFAULT_CHECK_TIMEOUT_MS,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<UrlHealthResult> {
  const initialValidation = validatePublicHttpsUrl(rawUrl);
  if (!initialValidation.ok) {
    return { ok: false, error: initialValidation.error };
  }

  const effectiveTimeoutMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.floor(timeoutMs) : DEFAULT_CHECK_TIMEOUT_MS;
  const controller = new AbortController();
  const timerId = setTimeout(() => {
    controller.abort();
  }, effectiveTimeoutMs);

  try {
    let currentUrl = initialValidation.url;
    let redirects = 0;

    while (true) {
      const response = await fetchHopWithAbort(
        currentUrl,
        controller.signal,
        effectiveTimeoutMs,
        fetchImpl,
      );
      await response.body?.cancel().catch(() => {});

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location")?.trim();
        if (!location) {
          return { ok: false, status: response.status, error: "REDIRECT_MISSING_LOCATION" };
        }
        if (redirects >= MAX_REDIRECTS) {
          return { ok: false, status: response.status, error: "TOO_MANY_REDIRECTS" };
        }
        const nextValidation = validatePublicHttpsUrl(location, currentUrl);
        if (!nextValidation.ok) {
          return { ok: false, status: response.status, error: nextValidation.error };
        }
        currentUrl = nextValidation.url;
        redirects += 1;
        continue;
      }

      if (response.ok) {
        return { ok: true, status: response.status };
      }
      return { ok: false, status: response.status, error: `HTTP_${response.status}` };
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, error: `Request timed out after ${effectiveTimeoutMs}ms` };
    }
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Executes async work over `items` using a bounded worker pool capped at `concurrency`.
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number = LINK_CHECK_CONCURRENCY,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }
  const workerCount = Math.max(1, Math.min(items.length, Math.floor(concurrency)));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await fn(items[currentIndex]!, currentIndex);
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * Safely invokes a DB resolver without throwing on configuration errors.
 */
export function resolveDbSafely(resolveDb: () => DbLike | null): DbLike | null {
  try {
    return resolveDb();
  } catch {
    return null;
  }
}

/**
 * Resolves the cron trigger source from an explicit override or `x-cron-source` header.
 */
export function resolveTriggerSource(
  request: Request,
  explicit?: CronTriggerSource,
): CronTriggerSource {
  if (explicit) {
    return explicit;
  }
  const sourceHeader = request.headers.get("x-cron-source")?.trim().toLowerCase();
  if (sourceHeader === "github_actions") {
    return "github_actions";
  }
  if (sourceHeader === "admin_manual") {
    return "admin_manual";
  }
  return "vercel_cron";
}

/**
 * Computes the 1-indexed calendar month (`1..12`) in Bangladesh Standard Time (`UTC+6`).
 */
export function getBangladeshMonth(now: Date = new Date()): number {
  return new Date(now.getTime() + BD_UTC_OFFSET_MS).getUTCMonth() + 1;
}

/**
 * Runs the weekly freshness & link health sentinel: flags stale district routes (>90 days),
 * checks active partner websites (5-way bounded concurrency, 4s timeout), auto-rotates the
 * BD-time seasonal spotlight when enabled, and records telemetry into `cron_runs`.
 */
export async function executeFreshnessCheck(
  db: DbLike,
  options: ExecuteFreshnessCheckOptions = {},
): Promise<FreshnessCheckResult> {
  const now = options.now ?? new Date();
  const triggerSource: CronTriggerSource = options.triggerSource ?? "vercel_cron";
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const startedAt = new Date();

  let scannedDistricts = 0;
  let staleRoutesFound = 0;
  let linksChecked = 0;
  let brokenLinksFound = 0;
  let seasonalRotated = false;
  const month = getBangladeshMonth(now);
  let featuredDistrictSlugs: string[] = [];

  try {
    // 1. Load district bundles & flag routes older than 90 days
    const bundles = options.loadBundles
      ? await options.loadBundles()
      : await new LocalJsonContentSource().listAllDistrictBundles();
    scannedDistricts = bundles.length;

    for (const bundle of bundles) {
      for (const route of bundle.routes) {
        if (!isRouteStale(route.lastVerified, now, STALE_ROUTE_THRESHOLD_DAYS)) {
          continue;
        }
        staleRoutesFound += 1;
        await upsertOpenProposal(db, {
          source: "freshness_cron",
          districtSlug: bundle.district.slug,
          entityRef: `route:${route.id}`,
          severity: "medium",
          title: `Stale route: ${route.id} (${bundle.district.name.en})`,
          summary: `Route "${route.id}" in ${bundle.district.name.en} was last verified on ${route.lastVerified} (> ${STALE_ROUTE_THRESHOLD_DAYS} days ago).`,
          proposedPayloadJson: {
            routeId: route.id,
            districtSlug: bundle.district.slug,
            origin: route.origin,
            summaryMode: route.summaryMode,
            lastVerified: route.lastVerified,
          },
        });
      }
    }

    // 2. Check websiteUrl of currently active partners with bounded concurrency
    const partnersWithUrls = await listActivePartnerWebsites(db, now);
    if (partnersWithUrls.length > 0) {
      const checks = await runWithConcurrency(
        partnersWithUrls,
        LINK_CHECK_CONCURRENCY,
        async (partner) => {
          const health = await checkUrlHealth(
            partner.websiteUrl,
            DEFAULT_CHECK_TIMEOUT_MS,
            fetchImpl,
          );
          return { partner, health };
        },
      );

      linksChecked = checks.length;
      for (const { partner, health } of checks) {
        if (health.ok) {
          continue;
        }
        brokenLinksFound += 1;
        await upsertOpenProposal(db, {
          source: "link_checker",
          districtSlug: partner.districtSlug,
          entityRef: `partner:${partner.id}`,
          severity: "medium",
          title: `Broken partner link: ${partner.nameEn}`,
          summary: `Health check failed for ${partner.websiteUrl} (${health.error ?? `HTTP ${health.status ?? "unknown"}`}).`,
          proposedPayloadJson: {
            partnerId: partner.id,
            partnerNameEn: partner.nameEn,
            websiteUrl: partner.websiteUrl,
            status: health.status ?? null,
            error: health.error ?? null,
          },
        });
      }
    }

    // 3. Auto-rotate seasonal_spotlight if autoRotate !== false
    const existingSetting = await getSeasonalSpotlightSetting(db);
    const autoRotate = existingSetting?.autoRotate !== false;

    if (autoRotate) {
      featuredDistrictSlugs = getSeasonalDistrictsForMonth(bundles, month, 8);
      await upsertSeasonalSpotlightSetting(
        db,
        {
          month,
          featuredDistrictSlugs,
          autoRotate: true,
        },
        now,
      );
      seasonalRotated = true;
    } else if (existingSetting?.featuredDistrictSlugs) {
      featuredDistrictSlugs = [...existingSetting.featuredDistrictSlugs];
    }

    // 4. Log telemetry into cron_runs
    await recordCronRun(db, {
      jobName: "freshness",
      triggerSource,
      status: "success",
      metricsJson: {
        scannedDistricts,
        staleRoutesFound,
        linksChecked,
        brokenLinksFound,
        seasonalRotated,
      },
      errorMessage: null,
      startedAt,
      finishedAt: new Date(),
    });

    return {
      scannedDistricts,
      staleRoutesFound,
      linksChecked,
      brokenLinksFound,
      seasonalRotated,
      month,
      featuredDistrictSlugs,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    try {
      await recordCronRun(db, {
        jobName: "freshness",
        triggerSource,
        status: "failed",
        metricsJson: {
          scannedDistricts,
          staleRoutesFound,
          linksChecked,
          brokenLinksFound,
          seasonalRotated,
        },
        errorMessage,
        startedAt,
        finishedAt: new Date(),
      });
    } catch {
      // Preserve primary failure if telemetry insert fails
    }
    throw error;
  }
}
