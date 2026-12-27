import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequest as contactOnRequest } from "./contact.js";
import { onRequest as liveOnRequest } from "./live.js";
import { onRequest as reportOnRequest } from "./report.js";
import { getClientIp, type KVNamespaceLike, type WorkerEnvBase } from "./_shared.js";

function createMockKv() {
  const store = new Map<string, { value: string; expirationTtl?: number }>();
  const kv: KVNamespaceLike = {
    async get(key: string) {
      return store.get(key)?.value ?? null;
    },
    async put(key: string, value: string, options?: { expirationTtl?: number }) {
      store.set(key, { value, expirationTtl: options?.expirationTtl });
    },
  };
  return { kv, store };
}

function makeJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("/api/live", () => {
  it("returns 400 for missing or invalid district slug", async () => {
    const env: WorkerEnvBase = {};

    const missingRes = await liveOnRequest({
      request: new Request("https://64places.example/api/live"),
      env,
    });
    expect(missingRes.status).toBe(400);

    const invalidRes = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=../etc/passwd"),
      env,
    });
    expect(invalidRes.status).toBe(400);
  });

  it("normalizes mixed-case district query (?district=Sylhet) and returns bilingual weather", async () => {
    const { kv, store } = createMockKv();
    const now = Date.now();
    store.set("weather:sylhet", {
      value: JSON.stringify({
        tempC: 26.8,
        weatherCode: 2,
        condition: "Partly cloudy",
        conditionBn: "আংশিক মেঘলা",
        fetchedAt: now,
      }),
    });

    const res = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=Sylhet"),
      env: { CACHE_KV: kv },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      available: boolean;
      district: string;
      weather: {
        tempC: number;
        weatherCode: number;
        condition: string;
        conditionBn: string;
        stale: boolean;
      };
    };
    expect(body.available).toBe(true);
    expect(body.district).toBe("sylhet");
    expect(body.weather).toEqual({
      tempC: 26.8,
      weatherCode: 2,
      condition: "Partly cloudy",
      conditionBn: "আংশিক মেঘলা",
      stale: false,
    });
  });

  it("returns 404 for syntactically valid unknown district", async () => {
    const res = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=atlantis"),
      env: {},
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { available: boolean; district: string };
    expect(body.available).toBe(false);
    expect(body.district).toBe("atlantis");

    const protoRes = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=constructor"),
      env: {},
    });
    expect(protoRes.status).toBe(404);
    const protoBody = (await protoRes.json()) as { available: boolean; district: string };
    expect(protoBody.available).toBe(false);
    expect(protoBody.district).toBe("constructor");
  });

  it("returns fresh KV cache hit without calling upstream APIs", async () => {
    const { kv, store } = createMockKv();
    const now = Date.now();
    store.set("weather:sylhet", {
      value: JSON.stringify({
        tempC: 27.4,
        weatherCode: 2,
        condition: "Partly cloudy",
        conditionBn: "আংশিক মেঘলা",
        fetchedAt: now,
      }),
    });
    store.set("fx:BDT", {
      value: JSON.stringify({
        base: "BDT",
        rates: { USD: 0.0083, EUR: 0.0076, GBP: 0.0065 },
        fetchedAt: now,
      }),
    });

    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=sylhet"),
      env: { CACHE_KV: kv },
    });

    expect(res.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();

    const body = (await res.json()) as {
      available: boolean;
      district: string;
      weather: {
        tempC: number;
        weatherCode: number;
        condition: string;
        conditionBn: string;
        stale: boolean;
      };
      fx: { base: string; rates: { USD: number; EUR: number; GBP: number }; stale: boolean };
    };
    expect(body).toEqual({
      available: true,
      district: "sylhet",
      weather: {
        tempC: 27.4,
        weatherCode: 2,
        condition: "Partly cloudy",
        conditionBn: "আংশিক মেঘলা",
        stale: false,
      },
      fx: {
        base: "BDT",
        rates: { USD: 0.0083, EUR: 0.0076, GBP: 0.0065 },
        stale: false,
      },
    });
  });

  it("fetches Open-Meteo and FX API on cache miss and stores in KV", async () => {
    const { kv, store } = createMockKv();
    const fetchSpy = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("open-meteo.com")) {
        return makeJsonResponse({
          current: { temperature_2m: 31.2, weather_code: 0 },
        });
      }
      if (url.includes("er-api.com") || url.includes("exchangerate")) {
        return makeJsonResponse({
          result: "success",
          base_code: "BDT",
          rates: { USD: 0.0084, EUR: 0.0077, GBP: 0.0066 },
        });
      }
      return makeJsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchSpy);

    const res = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=sylhet"),
      env: { CACHE_KV: kv },
    });

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const body = (await res.json()) as {
      available: boolean;
      district: string;
      weather: {
        tempC: number;
        weatherCode: number;
        condition: string;
        conditionBn: string;
        stale: boolean;
      };
      fx: { base: string; rates: { USD: number; EUR: number; GBP: number }; stale: boolean };
    };
    expect(body.available).toBe(true);
    expect(body.district).toBe("sylhet");
    expect(body.weather).toEqual({
      tempC: 31.2,
      weatherCode: 0,
      condition: "Clear",
      conditionBn: "পরিষ্কার আকাশ",
      stale: false,
    });
    expect(body.fx).toEqual({
      base: "BDT",
      rates: { USD: 0.0084, EUR: 0.0077, GBP: 0.0066 },
      stale: false,
    });
    expect(store.has("weather:sylhet")).toBe(true);
    expect(store.has("fx:BDT")).toBe(true);
    expect(store.get("weather:sylhet")?.expirationTtl).toBeGreaterThanOrEqual(3 * 3600);
    expect(store.get("fx:BDT")?.expirationTtl).toBeGreaterThanOrEqual(12 * 3600);
  });

  it("falls back to stale KV values when upstream returns 500 or times out", async () => {
    const { kv, store } = createMockKv();
    const expiredWeatherAt = Date.now() - 4 * 3600 * 1000;
    const expiredFxAt = Date.now() - 13 * 3600 * 1000;

    store.set("weather:coxs-bazar", {
      value: JSON.stringify({
        tempC: 29.0,
        condition: "Rain showers",
        fetchedAt: expiredWeatherAt,
      }),
    });
    store.set("fx:BDT", {
      value: JSON.stringify({
        base: "BDT",
        rates: { USD: 0.0082, EUR: 0.0075, GBP: 0.0064 },
        fetchedAt: expiredFxAt,
      }),
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("open-meteo.com")) {
          return new Response("upstream error", { status: 500 });
        }
        throw new Error("timeout");
      }),
    );

    const res = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=coxs-bazar"),
      env: { CACHE_KV: kv },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      available: boolean;
      district: string;
      weather: {
        tempC: number;
        weatherCode: number;
        condition: string;
        conditionBn: string;
        stale: boolean;
      };
      fx: { base: string; rates: { USD: number; EUR: number; GBP: number }; stale: boolean };
    };
    expect(body).toEqual({
      available: true,
      district: "coxs-bazar",
      weather: {
        tempC: 29.0,
        weatherCode: -1,
        condition: "Rain showers",
        conditionBn: "বৃষ্টির ঝলক",
        stale: true,
      },
      fx: {
        base: "BDT",
        rates: { USD: 0.0082, EUR: 0.0075, GBP: 0.0064 },
        stale: true,
      },
    });
  });

  it("returns { available: false, district } when upstream fails and KV is empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("boom", { status: 503 })),
    );

    const res = await liveOnRequest({
      request: new Request("https://64places.example/api/live?district=dhaka"),
      env: {},
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { available: boolean; district: string };
    expect(body).toEqual({ available: false, district: "dhaka" });
  });
});

describe("/api/contact & /api/report", () => {
  const validContact = {
    topic: "general",
    district: "",
    route: "",
    name: "Amina Rahman",
    email: "amina@example.com",
    message: "When is the best month to visit Ratargul Swamp Forest?",
    turnstileToken: "valid-token",
    website: "",
  };

  it("rejects non-POST methods with 405", async () => {
    const res = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", { method: "GET" }),
      env: {},
    });
    expect(res.status).toBe(405);
  });

  it("rejects honeypot submission with 400", async () => {
    const res = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...validContact, website: "https://spam.invalid" }),
      }),
      env: {},
    });
    expect(res.status).toBe(400);
  });

  it("rejects invalid contact payloads with 400", async () => {
    const res = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validContact,
          name: "",
          email: "not-an-email",
          message: "short",
        }),
      }),
      env: {},
    });
    expect(res.status).toBe(400);
  });

  it("rejects /api/report without district when topic is not outdated", async () => {
    const res = await reportOnRequest({
      request: new Request("https://64places.example/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validContact,
          topic: "general",
          district: "",
        }),
      }),
      env: {},
    });
    expect(res.status).toBe(400);
  });

  it("rejects missing or invalid Turnstile token with 403 when secret is configured", async () => {
    const missingRes = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...validContact, turnstileToken: "" }),
      }),
      env: { TURNSTILE_SECRET_KEY: "test-secret" },
    });
    expect(missingRes.status).toBe(403);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => makeJsonResponse({ success: false })),
    );

    const invalidRes = await reportOnRequest({
      request: new Request("https://64places.example/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validContact,
          topic: "outdated",
          district: "sylhet",
          route: "dhaka-to-sylhet-train",
          turnstileToken: "bad-token",
        }),
      }),
      env: { TURNSTILE_SECRET_KEY: "test-secret" },
    });
    expect(invalidRes.status).toBe(403);
  });

  it("stores validated submission in SUBMISSIONS_KV with <= 365 day TTL after Turnstile passes", async () => {
    const { kv: submissionsKv, store: submissionsStore } = createMockKv();
    const fetchSpy = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
      return makeJsonResponse({ success: true });
    });
    vi.stubGlobal("fetch", fetchSpy);

    const res = await reportOnRequest({
      request: new Request("https://64places.example/api/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "cf-connecting-ip": "203.0.113.10",
        },
        body: JSON.stringify({
          ...validContact,
          topic: "outdated",
          district: "sylhet",
          route: "dhaka-to-sylhet-train",
        }),
      }),
      env: {
        TURNSTILE_SECRET_KEY: "test-secret",
        SUBMISSIONS_KV: submissionsKv,
      },
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; id: string; stored: boolean };
    expect(body.ok).toBe(true);
    expect(body.stored).toBe(true);
    expect(submissionsStore.size).toBe(1);

    const entry = Array.from(submissionsStore.values())[0];
    expect(entry?.expirationTtl).toBeDefined();
    expect(entry?.expirationTtl).toBeLessThanOrEqual(365 * 24 * 60 * 60);
    const saved = JSON.parse(entry?.value ?? "{}") as Record<string, unknown>;
    expect(saved.district).toBe("sylhet");
    expect(saved.route).toBe("dhaka-to-sylhet-train");
    expect(saved.turnstileToken).toBeUndefined();
    expect(saved.website).toBeUndefined();
  });

  it("returns 503 when SUBMISSIONS_KV is bound and put rejects", async () => {
    const failingKv: KVNamespaceLike = {
      async get() {
        return null;
      },
      async put() {
        throw new Error("KV write timeout");
      },
    };

    const res = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validContact),
      }),
      env: { SUBMISSIONS_KV: failingKv },
    });

    expect(res.status).toBe(503);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body).toEqual({ ok: false, error: "Storage unavailable" });
  });

  it("returns 503 when SUBMISSIONS_KV is unbound by default", async () => {
    const res = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validContact),
      }),
      env: {},
    });

    expect(res.status).toBe(503);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body).toEqual({ ok: false, error: "Submissions storage unavailable" });
  });

  it("allows unbound SUBMISSIONS_KV when ALLOW_UNBOUND_SUBMISSIONS is true", async () => {
    const res = await contactOnRequest({
      request: new Request("https://64places.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validContact),
      }),
      env: { ALLOW_UNBOUND_SUBMISSIONS: "true" },
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; kind: string; stored: boolean };
    expect(body.ok).toBe(true);
    expect(body.kind).toBe("contact");
    expect(body.stored).toBe(false);
  });

  it("accepts application/x-www-form-urlencoded POST body and maps cf-turnstile-response", async () => {
    const { kv: submissionsKv, store: submissionsStore } = createMockKv();
    const fetchSpy = vi.fn(async () => makeJsonResponse({ success: true }));
    vi.stubGlobal("fetch", fetchSpy);

    const formBody = new URLSearchParams({
      topic: "outdated",
      district: "sylhet",
      route: "dhaka-to-sylhet-train",
      name: "Tariq Hasan",
      email: "tariq@example.com",
      message: "Train fare increased by BDT 40 on Parabat Express.",
      "cf-turnstile-response": "form-token",
      website: "",
    });

    const res = await reportOnRequest({
      request: new Request("https://64places.example/api/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "cf-connecting-ip": "203.0.113.20",
        },
        body: formBody.toString(),
      }),
      env: {
        TURNSTILE_SECRET_KEY: "test-secret",
        SUBMISSIONS_KV: submissionsKv,
      },
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; kind: string; stored: boolean };
    expect(body.ok).toBe(true);
    expect(body.kind).toBe("report");
    expect(body.stored).toBe(true);
    expect(submissionsStore.size).toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("enforces KV rate limiting with 429 when limit is exceeded", async () => {
    const { kv: rateLimitKv } = createMockKv();
    const env: WorkerEnvBase = {
      RATE_LIMIT_KV: rateLimitKv,
      ALLOW_UNBOUND_SUBMISSIONS: "true",
    };

    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await contactOnRequest({
        request: new Request("https://64places.example/api/contact", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "cf-connecting-ip": "203.0.113.42",
          },
          body: JSON.stringify(validContact),
        }),
        env,
      });
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(201));
    expect(statuses[10]).toBe(429);
  });
});

describe("getClientIp spoof protection", () => {
  it("prefers x-vercel-forwarded-for over spoofed cf-connecting-ip", () => {
    const req = new Request("https://64places.bd/api/v1/partner/apply", {
      headers: {
        "x-vercel-forwarded-for": "198.51.100.25, 10.0.0.1",
        "cf-connecting-ip": "203.0.113.99",
        "x-real-ip": "192.0.2.10",
      },
    });
    expect(getClientIp(req)).toBe("198.51.100.25");
  });

  it("ignores bare cf-connecting-ip on Vercel when cf-ray is absent and falls back to x-real-ip", () => {
    vi.stubEnv("VERCEL", "1");
    const req = new Request("https://64places.bd/api/v1/partner/apply", {
      headers: {
        "cf-connecting-ip": "203.0.113.99",
        "x-real-ip": "192.0.2.10",
      },
    });
    expect(getClientIp(req)).toBe("192.0.2.10");
  });

  it("trusts cf-connecting-ip when cf-ray is present and x-vercel-forwarded-for is absent", () => {
    vi.stubEnv("VERCEL", "1");
    const req = new Request("https://64places.bd/api/live", {
      headers: {
        "cf-ray": "8c1234567890abcd-DAC",
        "cf-connecting-ip": "203.0.113.55",
        "x-real-ip": "192.0.2.10",
      },
    });
    expect(getClientIp(req)).toBe("203.0.113.55");
  });
});
