import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function resolveHeadersFile(): string {
  const candidates = [
    path.resolve(process.cwd(), "apps/web/.vercel/output/static/_headers"),
    path.resolve(process.cwd(), "apps/web/dist/client/_headers"),
    path.resolve(process.cwd(), "apps/web/dist/_headers"),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[2]!;
}

const HEADERS_FILE = resolveHeadersFile();
const LOCAL_ORIGIN = "http://127.0.0.1:4321";

function parseGlobalHeaders(): Record<string, string> {
  const raw = fs.readFileSync(HEADERS_FILE, "utf8");
  const headers: Record<string, string> = {};
  let inGlobalBlock = false;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (!/^\s/.test(line)) {
      inGlobalBlock = trimmed === "/*";
      continue;
    }

    if (!inGlobalBlock) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    const value = trimmed.slice(colonIdx + 1).trim();
    if (key.toLowerCase() === "strict-transport-security") continue;
    headers[key] = value;
  }

  return headers;
}

const GLOBAL_SECURITY_HEADERS = parseGlobalHeaders();

async function enforceProductionHeaders(page: Page) {
  await page.route(`${LOCAL_ORIGIN}/**`, async (route) => {
    const reqUrl = new URL(route.request().url());
    // astro preview serves static dist/ only; mirror functions/api/live.ts offline fallback contract.
    if (reqUrl.pathname === "/api/live") {
      const district = reqUrl.searchParams.get("district") ?? "";
      await route.fulfill({
        status: 200,
        contentType: "application/json; charset=utf-8",
        headers: {
          "Cache-Control": "no-store",
          ...GLOBAL_SECURITY_HEADERS,
        },
        body: JSON.stringify({ available: false, district }),
      });
      return;
    }

    try {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          ...GLOBAL_SECURITY_HEADERS,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/disposed|closed|aborted|ended/i.test(message)) {
        return;
      }
      throw error;
    }
  });
}

function trackConsoleAndPageErrors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });

  return { pageErrors, consoleErrors };
}

test.describe("64 Places Phase 1 MVP Release Gate", () => {
  test("production _headers defines strict CSP, security headers, and immutable asset caching", () => {
    const raw = fs.readFileSync(HEADERS_FILE, "utf8");
    const csp = GLOBAL_SECURITY_HEADERS["Content-Security-Policy"] ?? "";

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toMatch(/script-src[^;]*'sha256-/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("worker-src 'self'");

    expect(raw).toContain(
      "Strict-Transport-Security: max-age=31536000; includeSubDomains; preload",
    );
    expect(raw).toContain("X-Content-Type-Options: nosniff");
    expect(raw).toContain("X-Frame-Options: DENY");
    expect(raw).toContain("Referrer-Policy: strict-origin-when-cross-origin");
    expect(raw).toContain("Permissions-Policy: camera=(), microphone=(), geolocation=()");
    expect(raw).toMatch(/\/_astro\/\*\s+Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/);
    expect(raw).toMatch(
      /\/images\/seed\/\*\s+Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/,
    );
    expect(raw).toMatch(/\/sw\.js\s+Cache-Control:\s*public,\s*max-age=0,\s*must-revalidate/);
  });

  test("root (/) renders the direct landing page, interactive hero/bento/UNESCO controls, and navbar EN <-> BN toggle", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator('svg a[data-district-slug="sylhet"]')).toBeVisible();

    // Hero 01-05 destination scrubber switches active backdrop + destination deck
    const coxsBtn = page.locator('[data-scene-btn="coxs-bazar"]');
    await coxsBtn.click();
    await expect(coxsBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-scene-meta="coxs-bazar"]')).toBeVisible();

    // Asymmetric Bento terrain filter & Show all 10 toggle
    await page.locator('[data-bento-filter="hills"]').click();
    await expect(page.locator("[data-bento-grid]")).toHaveAttribute("data-filtered", "true");
    await expect(page.locator('[data-bento-card][data-bento-cat="coast"]').first()).toBeHidden();
    await page.locator('[data-bento-filter="all"]').click();
    const toggleAll = page.locator("[data-bento-toggle-all]");
    await toggleAll.click();
    await expect(toggleAll).toHaveAttribute("aria-expanded", "true");

    // Split-Stage UNESCO tab switches active stage panel
    const secondUnescoTab = page.locator("[data-unesco-tab]").nth(1);
    const secondSlug = await secondUnescoTab.getAttribute("data-unesco-tab");
    await secondUnescoTab.click();
    await expect(secondUnescoTab).toHaveAttribute("aria-selected", "true");
    if (secondSlug) {
      await expect(page.locator(`[data-unesco-stage="${secondSlug}"]`)).toBeVisible();
    }

    // Navbar language toggle switches EN <-> BN cleanly
    await page.locator('header a[hreflang="bn"]').first().click();
    await page.waitForURL(/\/bn\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");

    await page.locator('header a[hreflang="en"]').first().click();
    await page.waitForURL(/\/en\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("landing map clicks navigate to flagship (Sylhet) and preview (Tangail) guides with zero errors", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/en/");
    await expect(page.locator('svg a[data-district-slug="sylhet"]')).toBeVisible();
    await page.locator('svg a[data-district-slug="sylhet"]').click();
    await page.waitForURL(/\/en\/districts\/sylhet\/?$/);
    await expect(page.locator("h1")).toContainText(/Sylhet/i);

    await page.goto("/en/");
    await expect(page.locator('svg a[data-district-slug="tangail"]')).toBeVisible();
    await page.locator('svg a[data-district-slug="tangail"]').click();
    await page.waitForURL(/\/en\/districts\/tangail\/?$/);
    await expect(page.locator("h1")).toContainText(/Tangail/i);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("language toggle preserves district slug between EN and BN", async ({ page }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/en/districts/sylhet/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.locator('header a[hreflang="bn"]').first().click();
    await page.waitForURL(/\/bn\/districts\/sylhet\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(page.locator("h1")).toContainText("সিলেট");

    await page.locator('header a[hreflang="en"]').first().click();
    await page.waitForURL(/\/en\/districts\/sylhet\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("h1")).toContainText(/Sylhet/i);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("Pagefind search matches Banglish, English, and Bangla queries plus kind filter pills under strict CSP", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    // EN search: Banglish query + product filter pill
    await page.goto("/en/search/");
    const enInput = page.locator("[data-search-input]");
    await enInput.fill("bogurar doi");
    await enInput.press("Enter");

    const enResults = page.locator("[data-search-results] li");
    await expect(enResults.first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-search-results]")).toContainText(/bogura|বগুড়া|doi|দই/i);

    await page.locator('button[data-kind-filter="product"]').click();
    await expect(page.locator("[data-search-status]")).toContainText("result(s) found", {
      timeout: 15_000,
    });
    await expect(enResults.first()).toBeVisible({ timeout: 15_000 });
    const badgeTexts = await page
      .locator("[data-search-results] .search-kind-badge")
      .allTextContents();
    expect(badgeTexts.length).toBeGreaterThan(0);
    for (const badge of badgeTexts) {
      expect(badge.trim()).toBe("GI Product");
    }

    // EN search: English query
    await page.locator('button[data-kind-filter="all"]').click();
    await enInput.fill("Sundarbans");
    await enInput.press("Enter");
    await expect(enResults.first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-search-results]")).toContainText(/Sundarbans/i);

    // BN search: Bangla query
    await page.goto("/bn/search/");
    const bnInput = page.locator("[data-search-input]");
    await bnInput.fill("সিলেট");
    await bnInput.press("Enter");
    const bnResults = page.locator("[data-search-results] li");
    await expect(bnResults.first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-search-results]")).toContainText(/সিলেট|Sylhet/i);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("route cards on Sylhet flagship display Dhaka hubs, Easiest Way badge, and Verified date", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/en/districts/sylhet/");
    const main = page.locator("main");

    await expect(main).toContainText(/Kamalapur/i);
    await expect(main).toContainText(/Gabtoli/i);
    await expect(main).toContainText(/HSIA/i);
    await expect(main).toContainText(/Easiest Way/i);
    await expect(main.locator("time[datetime]").first()).toBeVisible();
    await expect(main).toContainText(/Verified/i);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("404 renders cleanly with expected status and message", async ({ page }) => {
    const { pageErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    const notFoundResp = await page.goto("/en/nonexistent-qa-route/");
    expect(notFoundResp?.status()).toBe(404);
    await expect(page.locator("h1")).toContainText("This route doesn't exist on the map");

    expect(pageErrors).toEqual([]);
  });

  test("/districts filter chips hide non-matching cards with zero errors", async ({ page }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/en/districts/");
    const allCards = page.locator("[data-district-card]");
    await expect(allCards).toHaveCount(64);

    await page.locator('button[data-filter-division="sylhet"]').click();
    const visibleCards = page.locator("[data-district-card]:visible");
    const hiddenCards = page.locator("[data-district-card][hidden]");

    await expect(visibleCards).toHaveCount(4);
    await expect(hiddenCards).toHaveCount(60);
    await expect(hiddenCards.first()).toBeHidden();
    await expect(page.locator("[data-filter-status]")).toContainText("Showing 4 of 64 districts");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("service worker caches visited routes and serves offline fallback when disconnected", async ({
    context,
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);

    await page.goto("/en/");
    await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) {
        throw new Error("Service Worker not supported");
      }
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });

    // Reload once so the active Service Worker controls the page and caches /en/
    await page.reload({ waitUntil: "load" });
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(hasController).toBe(true);

    // Wait for navigation cache write triggered by the SW fetch handler
    await expect
      .poll(async () => page.evaluate(async () => Boolean(await caches.match("/en/"))), {
        timeout: 10_000,
      })
      .toBe(true);

    await context.setOffline(true);
    try {
      // Unvisited route should fall back to /en/offline/
      await page.goto("/en/districts/dhaka/", { waitUntil: "domcontentloaded" });
      await expect(page.locator("h1")).toContainText("You are currently offline");

      // Previously cached route should still render while offline
      await page.goto("/en/", { waitUntil: "domcontentloaded" });
      await expect(page.locator('svg a[data-district-slug="sylhet"]')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  const a11yRoutes = [
    "/en/",
    "/bn/",
    "/en/discover/",
    "/en/plan/",
    "/en/districts/sylhet/",
    "/bn/districts/sylhet/",
    "/en/bangladesh-essentials/",
    "/en/search/",
  ];

  test("smart discovery engine (/en/discover/) filters by Banglish, permit-free, and travel style with zero errors", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/en/discover/", { waitUntil: "networkidle" });
    await page.fill("[data-discover-query]", "Chittagong");
    await expect(page.locator('[data-discover-card="chattogram"]')).toBeVisible();
    await expect(page.locator('[data-discover-card="dhaka"]')).toBeHidden();

    await page.click("[data-discover-reset]");
    await expect(page.locator("[data-discover-status]")).toContainText("Matched: 64 districts");

    await page.check("[data-discover-permit]");
    await expect(page.locator('[data-discover-card="bandarban"]')).toBeHidden();
    await expect(page.locator('[data-discover-card="sylhet"]')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("/en/plan/ calculates itemized trip cost dynamically when adding a flagship district", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
    await enforceProductionHeaders(page);

    await page.goto("/en/plan/", { waitUntil: "networkidle" });
    await page.click('[data-quick-add="sylhet"]');
    await expect(page.locator("[data-cost-calculator]")).toBeVisible();
    await expect(page.locator("[data-calc-out-total]")).toContainText("৳");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  for (const routePath of a11yRoutes) {
    test(`axe-core reports 0 critical or serious violations on ${routePath}`, async ({ page }) => {
      const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);
      await enforceProductionHeaders(page);

      await page.goto(routePath, { waitUntil: "networkidle" });
      const results = await new AxeBuilder({ page }).analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );

      expect(
        blocking,
        `Accessibility violations on ${routePath}:\n${JSON.stringify(
          blocking.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.map((n) => n.target),
          })),
          null,
          2,
        )}`,
      ).toEqual([]);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  }
});
