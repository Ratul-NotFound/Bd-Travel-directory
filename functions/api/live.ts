import { DISTRICT_COORDINATES } from "./_district-coords.js";
import {
  SAFE_SLUG_RE,
  checkRateLimit,
  fetchWithTimeout,
  getClientIp,
  jsonResponse,
  type KVNamespaceLike,
  type PagesContext,
  type WorkerEnvBase,
} from "./_shared.js";

export const WEATHER_TTL_SECONDS = 3 * 3600;
export const FX_TTL_SECONDS = 12 * 3600;
// Keep cached records longer than fresh TTL so stale-while-error fallback works on upstream outage.
const STALE_BACKUP_TTL_SECONDS = 7 * 24 * 3600;
const DEFAULT_OPEN_METEO_API_URL = "https://api.open-meteo.com/v1/forecast";
const DEFAULT_FX_API_URL = "https://open.er-api.com/v6/latest/BDT";

export interface WeatherPayload {
  tempC: number;
  weatherCode: number;
  condition: string;
  conditionBn: string;
  stale: boolean;
}

export interface FxPayload {
  base: "BDT";
  rates: {
    USD: number;
    EUR: number;
    GBP: number;
  };
  stale: boolean;
}

interface CachedWeatherRecord {
  tempC: number;
  weatherCode: number;
  condition: string;
  conditionBn: string;
  fetchedAt: number;
}

interface CachedFxRecord {
  base: "BDT";
  rates: {
    USD: number;
    EUR: number;
    GBP: number;
  };
  fetchedAt: number;
}

export const WMO_CONDITIONS: Readonly<Record<number, string>> = {
  0: "Clear",
  1: "Partly cloudy",
  2: "Partly cloudy",
  3: "Cloudy",
  45: "Foggy",
  48: "Foggy",
  51: "Drizzle",
  53: "Drizzle",
  55: "Drizzle",
  56: "Drizzle",
  57: "Drizzle",
  61: "Rain",
  63: "Rain",
  65: "Rain",
  66: "Rain",
  67: "Rain",
  71: "Snow",
  73: "Snow",
  75: "Snow",
  77: "Snow",
  80: "Rain showers",
  81: "Rain showers",
  82: "Rain showers",
  85: "Snow showers",
  86: "Snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm",
  99: "Thunderstorm",
};

export const WMO_CONDITIONS_BN: Readonly<Record<number, string>> = {
  0: "পরিষ্কার আকাশ",
  1: "আংশিক মেঘলা",
  2: "আংশিক মেঘলা",
  3: "মেঘলা",
  45: "কুয়াশাচ্ছন্ন",
  48: "কুয়াশাচ্ছন্ন",
  51: "গুঁড়ি গুঁড়ি বৃষ্টি",
  53: "গুঁড়ি গুঁড়ি বৃষ্টি",
  55: "গুঁড়ি গুঁড়ি বৃষ্টি",
  56: "গুঁড়ি গুঁড়ি বৃষ্টি",
  57: "গুঁড়ি গুঁড়ি বৃষ্টি",
  61: "বৃষ্টি",
  63: "বৃষ্টি",
  65: "বৃষ্টি",
  66: "বৃষ্টি",
  67: "বৃষ্টি",
  71: "তুষারপাত",
  73: "তুষারপাত",
  75: "তুষারপাত",
  77: "তুষারপাত",
  80: "বৃষ্টির ঝলক",
  81: "বৃষ্টির ঝলক",
  82: "বৃষ্টির ঝলক",
  85: "তুষার ঝড়",
  86: "তুষার ঝড়",
  95: "বজ্রবৃষ্টি",
  96: "বজ্রবৃষ্টি",
  99: "বজ্রবৃষ্টি",
};

const CONDITION_EN_TO_BN: Readonly<Record<string, string>> = {
  clear: "পরিষ্কার আকাশ",
  "partly cloudy": "আংশিক মেঘলা",
  cloudy: "মেঘলা",
  foggy: "কুয়াশাচ্ছন্ন",
  drizzle: "গুঁড়ি গুঁড়ি বৃষ্টি",
  rain: "বৃষ্টি",
  snow: "তুষারপাত",
  "rain showers": "বৃষ্টির ঝলক",
  "snow showers": "তুষার ঝড়",
  thunderstorm: "বজ্রবৃষ্টি",
  variable: "পরিবর্তনশীল",
};

function wmoCodeToCondition(code: number): string {
  if (Object.hasOwn(WMO_CONDITIONS, code)) return WMO_CONDITIONS[code]!;
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  if (code >= 95 && code <= 99) return "Thunderstorm";
  return "Variable";
}

function wmoCodeToConditionBn(code: number): string {
  if (Object.hasOwn(WMO_CONDITIONS_BN, code)) return WMO_CONDITIONS_BN[code]!;
  if (code >= 51 && code <= 57) return "গুঁড়ি গুঁড়ি বৃষ্টি";
  if (code >= 61 && code <= 67) return "বৃষ্টি";
  if (code >= 71 && code <= 77) return "তুষারপাত";
  if (code >= 80 && code <= 82) return "বৃষ্টির ঝলক";
  if (code >= 85 && code <= 86) return "তুষার ঝড়";
  if (code >= 95 && code <= 99) return "বজ্রবৃষ্টি";
  return "পরিবর্তনশীল";
}

function conditionToBnFallback(condition: string, weatherCode: number): string {
  if (weatherCode >= 0) {
    return wmoCodeToConditionBn(weatherCode);
  }
  const normalized = condition.trim().toLowerCase();
  if (Object.hasOwn(CONDITION_EN_TO_BN, normalized)) {
    return CONDITION_EN_TO_BN[normalized]!;
  }
  return "পরিবর্তনশীল";
}

function parseCachedWeather(raw: string | null): CachedWeatherRecord | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    if (
      typeof obj.tempC !== "number" ||
      !Number.isFinite(obj.tempC) ||
      typeof obj.condition !== "string" ||
      obj.condition.trim() === ""
    ) {
      return null;
    }
    const weatherCode =
      typeof obj.weatherCode === "number" && Number.isFinite(obj.weatherCode)
        ? obj.weatherCode
        : -1;
    const conditionBn =
      typeof obj.conditionBn === "string" && obj.conditionBn.trim() !== ""
        ? obj.conditionBn.trim()
        : conditionToBnFallback(obj.condition, weatherCode);
    const fetchedAt =
      typeof obj.fetchedAt === "number" && Number.isFinite(obj.fetchedAt) ? obj.fetchedAt : 0;
    return {
      tempC: obj.tempC,
      weatherCode,
      condition: obj.condition,
      conditionBn,
      fetchedAt,
    };
  } catch {
    return null;
  }
}

function parseCachedFx(raw: string | null): CachedFxRecord | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    if (obj.base !== "BDT" || typeof obj.rates !== "object" || obj.rates === null) {
      return null;
    }
    const rates = obj.rates as Record<string, unknown>;
    if (
      typeof rates.USD !== "number" ||
      !Number.isFinite(rates.USD) ||
      typeof rates.EUR !== "number" ||
      !Number.isFinite(rates.EUR) ||
      typeof rates.GBP !== "number" ||
      !Number.isFinite(rates.GBP)
    ) {
      return null;
    }
    const fetchedAt =
      typeof obj.fetchedAt === "number" && Number.isFinite(obj.fetchedAt) ? obj.fetchedAt : 0;
    return {
      base: "BDT",
      rates: { USD: rates.USD, EUR: rates.EUR, GBP: rates.GBP },
      fetchedAt,
    };
  } catch {
    return null;
  }
}

async function readKvSafe(kv: KVNamespaceLike | undefined, key: string): Promise<string | null> {
  if (!kv) return null;
  try {
    return await kv.get(key, "text");
  } catch {
    return null;
  }
}

async function writeKvSafe(
  kv: KVNamespaceLike | undefined,
  key: string,
  value: unknown,
  expirationTtl: number,
): Promise<void> {
  if (!kv) return;
  try {
    await kv.put(key, JSON.stringify(value), { expirationTtl });
  } catch {
    // Non-fatal: still return live upstream data even if KV write fails.
  }
}

async function resolveWeather(
  district: string,
  coords: { readonly lat: number; readonly lng: number },
  env: WorkerEnvBase,
  nowMs: number,
): Promise<WeatherPayload | null> {
  const key = `weather:${district}`;
  const cached = parseCachedWeather(await readKvSafe(env.CACHE_KV, key));

  if (cached && cached.fetchedAt > 0 && nowMs - cached.fetchedAt < WEATHER_TTL_SECONDS * 1000) {
    return {
      tempC: cached.tempC,
      weatherCode: cached.weatherCode,
      condition: cached.condition,
      conditionBn: cached.conditionBn,
      stale: false,
    };
  }

  const baseUrl = env.OPEN_METEO_API_URL?.trim() || DEFAULT_OPEN_METEO_API_URL;
  const query = new URLSearchParams({
    latitude: String(coords.lat),
    longitude: String(coords.lng),
    current: "temperature_2m,weather_code",
    timezone: "Asia/Dhaka",
  });

  try {
    const res = await fetchWithTimeout(`${baseUrl}?${query.toString()}`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const payload: unknown = await res.json();
      if (typeof payload === "object" && payload !== null && "current" in payload) {
        const current = (payload as { current?: unknown }).current;
        if (typeof current === "object" && current !== null) {
          const rec = current as Record<string, unknown>;
          const tempC = rec.temperature_2m;
          const code = typeof rec.weather_code === "number" ? rec.weather_code : -1;
          if (typeof tempC === "number" && Number.isFinite(tempC)) {
            const condition = wmoCodeToCondition(code);
            const conditionBn = wmoCodeToConditionBn(code);
            await writeKvSafe(
              env.CACHE_KV,
              key,
              {
                tempC,
                weatherCode: code,
                condition,
                conditionBn,
                fetchedAt: nowMs,
              } satisfies CachedWeatherRecord,
              STALE_BACKUP_TTL_SECONDS,
            );
            return { tempC, weatherCode: code, condition, conditionBn, stale: false };
          }
        }
      }
    }
  } catch {
    // Fall through to stale KV cache fallback.
  }

  if (cached) {
    return {
      tempC: cached.tempC,
      weatherCode: cached.weatherCode,
      condition: cached.condition,
      conditionBn: cached.conditionBn,
      stale: true,
    };
  }
  return null;
}

async function resolveFx(env: WorkerEnvBase, nowMs: number): Promise<FxPayload | null> {
  const key = "fx:BDT";
  const cached = parseCachedFx(await readKvSafe(env.CACHE_KV, key));

  if (cached && cached.fetchedAt > 0 && nowMs - cached.fetchedAt < FX_TTL_SECONDS * 1000) {
    return { base: "BDT", rates: cached.rates, stale: false };
  }

  const fxUrl = env.FX_API_URL?.trim() || DEFAULT_FX_API_URL;
  try {
    const res = await fetchWithTimeout(fxUrl, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const payload: unknown = await res.json();
      if (typeof payload === "object" && payload !== null && "rates" in payload) {
        const rates = (payload as { rates?: unknown }).rates;
        if (typeof rates === "object" && rates !== null) {
          const r = rates as Record<string, unknown>;
          const usd = r.USD;
          const eur = r.EUR;
          const gbp = r.GBP;
          if (
            typeof usd === "number" &&
            Number.isFinite(usd) &&
            usd > 0 &&
            typeof eur === "number" &&
            Number.isFinite(eur) &&
            eur > 0 &&
            typeof gbp === "number" &&
            Number.isFinite(gbp) &&
            gbp > 0
          ) {
            const nextRates = { USD: usd, EUR: eur, GBP: gbp };
            await writeKvSafe(
              env.CACHE_KV,
              key,
              { base: "BDT", rates: nextRates, fetchedAt: nowMs } satisfies CachedFxRecord,
              STALE_BACKUP_TTL_SECONDS,
            );
            return { base: "BDT", rates: nextRates, stale: false };
          }
        }
      }
    }
  } catch {
    // Fall through to stale KV cache fallback.
  }

  if (cached) {
    return { base: "BDT", rates: cached.rates, stale: true };
  }
  return null;
}

/**
 * Shared handler for `GET /api/live?district=<slug>` across Cloudflare Pages Functions and Astro SSR.
 */
export async function handleLiveLookup(
  request: Request,
  env: WorkerEnvBase,
  checkLimit: (clientIp: string) => Promise<{ allowed: boolean; retryAfterSeconds: number }>,
): Promise<Response> {
  if (request.method !== "GET") {
    return jsonResponse({ available: false, error: "Method not allowed" }, 405, {
      Allow: "GET",
    });
  }

  const url = new URL(request.url);
  const district = url.searchParams.get("district")?.trim().toLowerCase() ?? "";

  if (!district || !SAFE_SLUG_RE.test(district)) {
    return jsonResponse({ available: false, error: "Invalid or missing district slug" }, 400);
  }

  const coords = Object.hasOwn(DISTRICT_COORDINATES, district)
    ? DISTRICT_COORDINATES[district]
    : undefined;
  if (!coords) {
    return jsonResponse({ available: false, district, error: "Unknown district" }, 404);
  }

  const rateLimit = await checkLimit(getClientIp(request));
  if (!rateLimit.allowed) {
    return jsonResponse({ available: false, district, error: "Rate limit exceeded" }, 429, {
      "Retry-After": String(rateLimit.retryAfterSeconds),
    });
  }

  const nowMs = Date.now();
  const [weather, fx] = await Promise.all([
    resolveWeather(district, coords, env, nowMs),
    resolveFx(env, nowMs),
  ]);

  if (!weather && !fx) {
    return jsonResponse({ available: false, district }, 200, {
      "Cache-Control": "no-store",
    });
  }

  const anyStale = Boolean(weather?.stale || fx?.stale || !weather || !fx);
  return jsonResponse(
    {
      available: true,
      district,
      weather,
      fx,
    },
    200,
    {
      "Cache-Control": anyStale
        ? "public, max-age=60, s-maxage=60"
        : "public, max-age=300, s-maxage=1800",
    },
  );
}

/**
 * Cloudflare Pages Function handler for `GET /api/live?district=<slug>`.
 * Serves 3h-cached Open-Meteo weather and 12h-cached BDT FX rates with stale-while-error KV fallback.
 */
export async function onRequest(context: PagesContext<WorkerEnvBase>): Promise<Response> {
  const { request, env } = context;
  const rateLimitKv = env.RATE_LIMIT_KV ?? env.CACHE_KV;
  return handleLiveLookup(request, env, (clientIp) =>
    checkRateLimit(rateLimitKv, `live:${clientIp}`, {
      limit: 60,
      windowSeconds: 60,
    }),
  );
}

export const onRequestGet = onRequest;
