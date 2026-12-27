import { DEFAULT_MONETIZATION_PUBLIC_CONFIG, type OfficialDistrictSlug } from "@64places/config";
import { getPublicPlacementsForDistrict, type DbLike } from "@64places/db";
import {
  OfficialDistrictSlugSchema,
  type MonetizationSettings,
  type PublicPlacementsResponse,
} from "@64places/schema";
import type { APIRoute } from "astro";
import { withTimeout } from "../../../lib/db-timeout.js";
import { getRuntimeDb } from "../../../lib/runtime-db.js";

export const prerender = false;

const PLACEMENTS_DB_TIMEOUT_MS = 3000;
const HEALTHY_CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=300";
const DEGRADED_CACHE_CONTROL = "public, s-maxage=15, stale-while-revalidate=60";

export interface PlacementsRouteDeps {
  getDb?: () => DbLike | null;
  getPublicPlacements?: (
    db: DbLike,
    districtSlug: OfficialDistrictSlug,
  ) => Promise<PublicPlacementsResponse>;
  timeoutMs?: number;
}

function buildPlacementsResponse(
  body: unknown,
  status: number,
  cacheControl: string,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cacheControl,
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  return new Response(JSON.stringify(body), { status, headers });
}

const DEGRADED_MONETIZATION: MonetizationSettings = {
  ...DEFAULT_MONETIZATION_PUBLIC_CONFIG,
  seasonalSpotlight: {
    ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.seasonalSpotlight,
    featuredDistrictSlugs: [],
  },
};

function buildDegradedPayload(districtSlug: OfficialDistrictSlug): PublicPlacementsResponse {
  return {
    ok: true,
    degraded: true,
    districtSlug,
    placements: {
      "stay-slot": [],
      "food-slot": [],
      "shop-slot": [],
      "hero-banner": [],
    },
    overrides: [],
    monetization: DEGRADED_MONETIZATION,
  };
}

/**
 * Handles `GET /api/v1/placements?district=<slug>&lang=<en|bn>` with 3s timeout and graceful
 * edge-cached degradation (`s-maxage=15` degraded vs `s-maxage=60` healthy).
 */
export async function handleGetPlacements(
  request: Request,
  deps: PlacementsRouteDeps = {},
): Promise<Response> {
  if (request.method !== "GET") {
    return buildPlacementsResponse({ ok: false, error: "Method not allowed" }, 405, "no-store", {
      Allow: "GET",
    });
  }

  const url = new URL(request.url);
  const rawDistrict = url.searchParams.get("district")?.trim().toLowerCase() ?? "";
  const parsedDistrict = OfficialDistrictSlugSchema.safeParse(rawDistrict);
  if (!parsedDistrict.success) {
    return buildPlacementsResponse(
      { ok: false, error: "Invalid or missing district slug" },
      400,
      "no-store",
    );
  }

  const rawLang = url.searchParams.get("lang")?.trim().toLowerCase();
  if (rawLang !== undefined && rawLang !== "" && rawLang !== "en" && rawLang !== "bn") {
    return buildPlacementsResponse({ ok: false, error: "Invalid lang parameter" }, 400, "no-store");
  }

  const districtSlug = parsedDistrict.data;
  const resolveDb = deps.getDb ?? getRuntimeDb;
  const fetchPlacements = deps.getPublicPlacements ?? getPublicPlacementsForDistrict;
  const timeoutMs = deps.timeoutMs ?? PLACEMENTS_DB_TIMEOUT_MS;

  let db: DbLike | null = null;
  try {
    db = resolveDb();
  } catch {
    db = null;
  }

  if (!db) {
    return buildPlacementsResponse(buildDegradedPayload(districtSlug), 200, DEGRADED_CACHE_CONTROL);
  }

  try {
    const payload = await withTimeout(fetchPlacements(db, districtSlug), timeoutMs);
    return buildPlacementsResponse(payload, 200, HEALTHY_CACHE_CONTROL);
  } catch {
    return buildPlacementsResponse(buildDegradedPayload(districtSlug), 200, DEGRADED_CACHE_CONTROL);
  }
}

export const GET: APIRoute = async ({ request }) => handleGetPlacements(request);

export const ALL: APIRoute = async ({ request }) => handleGetPlacements(request);
