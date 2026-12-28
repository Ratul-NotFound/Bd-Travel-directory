import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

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

  page.on("response", (response) => {
    if (response.status() >= 400) {
      consoleErrors.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });

  return { pageErrors, consoleErrors };
}

async function assertNoBlockingA11yViolations(page: Page, routeLabel: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious",
  );
  expect(
    blocking,
    `Accessibility violations on ${routeLabel}:\n${JSON.stringify(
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
}

test.describe("Phase 3 Monetization, Admin & Deployment Release Gate", () => {
  test("vercel.json and .env.example define production crons, security/noindex headers, and required env docs", async ({
    request,
  }) => {
    const vercelPath = path.resolve(process.cwd(), "vercel.json");
    const envExamplePath = path.resolve(process.cwd(), ".env.example");

    expect(fs.existsSync(vercelPath)).toBe(true);
    expect(fs.existsSync(envExamplePath)).toBe(true);

    const vercelConfig = JSON.parse(fs.readFileSync(vercelPath, "utf8")) as {
      crons?: Array<{ path: string; schedule: string }>;
      headers?: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
    };

    expect(vercelConfig.crons).toEqual(
      expect.arrayContaining([
        { path: "/api/cron/lifecycle", schedule: "5 18 * * *" },
        { path: "/api/cron/freshness", schedule: "0 3 * * 1" },
      ]),
    );

    const headerMap = new Map<string, Map<string, string>>();
    for (const rule of vercelConfig.headers ?? []) {
      const map = new Map<string, string>();
      for (const h of rule.headers) {
        map.set(h.key, h.value);
      }
      headerMap.set(rule.source, map);
    }

    expect(headerMap.get("/_astro/(.*)")?.get("Cache-Control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(headerMap.get("/images/(.*)")?.get("Cache-Control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(headerMap.get("/admin")?.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(headerMap.get("/admin")?.get("Cache-Control")).toBe("no-store");
    expect(headerMap.get("/admin/(.*)")?.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    expect(headerMap.get("/admin/(.*)")?.get("Cache-Control")).toBe("no-store");
    expect(headerMap.get("/api/(.*)")?.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");

    const globalHeaders = headerMap.get("/(.*)");
    expect(globalHeaders?.get("X-Content-Type-Options")).toBe("nosniff");
    expect(globalHeaders?.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(globalHeaders?.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(globalHeaders?.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(headerMap.get("/en/partner/status")?.get("X-Robots-Tag")).toBe(
      "noindex, nofollow, noarchive",
    );
    expect(headerMap.get("/bn/partner/status")?.get("X-Robots-Tag")).toBe(
      "noindex, nofollow, noarchive",
    );

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain("Disallow: /admin");
    expect(robotsTxt).toMatch(
      /Sitemap: https:\/\/cholobangla\.(?:vercel\.app|com)\/sitemap-index\.xml/,
    );

    const envExample = fs.readFileSync(envExamplePath, "utf8");
    for (const key of [
      "DATABASE_URL",
      "SESSION_SECRET",
      "CRON_SECRET",
      "INITIAL_ADMIN_EMAIL",
      "INITIAL_ADMIN_PASSWORD",
      "SITE_ORIGIN",
      "ASTRO_ADAPTER",
      "SSLCOMMERZ_STORE_ID",
      "SSLCOMMERZ_STORE_PASSWORD",
      "SSLCOMMERZ_SANDBOX",
      "RESEND_API_KEY",
      "RENEWAL_WEBHOOK_URL",
      "GEMINI_API_KEY",
    ]) {
      expect(envExample).toContain(`${key}=`);
    }
  });

  test("admin routes fail closed with noindex headers when unauthenticated", async ({
    request,
  }) => {
    const adminPageRes = await request.get("/admin", { maxRedirects: 0 });
    expect(adminPageRes.status()).toBe(302);
    expect(adminPageRes.headers()["location"]).toContain("/admin/login");
    expect(adminPageRes.headers()["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
    expect(adminPageRes.headers()["cache-control"]).toBe("no-store");

    const adminApiRes = await request.get("/api/v1/admin/campaigns");
    expect(adminApiRes.status()).toBe(401);
    expect(adminApiRes.headers()["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
  });

  test.describe.serial("end-to-end onboarding -> admin approval -> live district overlay", () => {
    let trackingCode = "";

    test("1) merchant submits manual bKash application on /en/partner/apply and views status", async ({
      page,
    }) => {
      const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);

      await page.goto("/en/partner/apply?district=comilla", { waitUntil: "networkidle" });
      await assertNoBlockingA11yViolations(page, "/en/partner/apply?district=comilla");

      await expect(page.locator("#pa-district")).toHaveValue("comilla");
      await page.selectOption("#pa-slot", "stay-slot");
      await page.selectOption("#pa-duration", "30");
      await page.check('input[name="paymentProvider"][value="manual_bkash"]');

      await page.fill("#pa-name-en", "Comilla Heritage Inn");
      await page.fill("#pa-name-bn", "কুমিল্লা হেরিটেজ ইন");
      await page.fill("#pa-tagline-en", "Boutique stay near Mainamati archaeological ruins");
      await page.fill("#pa-tagline-bn", "ময়নামতি প্রত্নতাত্ত্বিক নিদর্শনের পাশে বুটিক স্টে");
      await page.fill("#pa-address-en", "Kandirpar, Comilla Sadar");
      await page.fill("#pa-address-bn", "কান্দিরপাড়, কুমিল্লা সদর");
      await page.fill("#pa-price-range", "৳2,200 - ৳4,000");
      await page.fill("#pa-phone", "+8801711223344");
      await page.fill("#pa-website-url", "https://comilla-heritage.example.com");
      await page.fill("#pa-owner-name", "Tariq Hasan");
      await page.fill("#pa-owner-phone", "01711223344");
      await page.fill("#pa-sender-number", "01711223344");
      await page.fill("#pa-trx-id", "8E2E99AABB");

      const applyResponsePromise = page.waitForResponse(
        (res) => res.url().includes("/api/v1/partner/apply") && res.request().method() === "POST",
      );
      await page.click("[data-apply-submit]");
      const applyResponse = await applyResponsePromise;
      expect(applyResponse.status()).toBe(201);

      const codeEl = page.locator("[data-apply-tracking-code]");
      await expect(codeEl).toBeVisible();
      trackingCode = (await codeEl.textContent())?.trim() ?? "";
      expect(trackingCode).toMatch(/^64P-\d{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

      const statusResponse = await page.goto(
        `/en/partner/status?code=${encodeURIComponent(trackingCode)}`,
        { waitUntil: "networkidle" },
      );
      expect(statusResponse?.status()).toBe(200);
      expect(statusResponse?.headers()["x-robots-tag"]).toContain("noindex");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        /noindex,\s*nofollow/i,
      );
      await expect(page.locator("main")).toContainText(trackingCode);
      await expect(page.locator("main")).toContainText(/Pending.*Review/i);

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test("2) admin logs in, approves pending campaign, publishes live district override, and verifies /en/districts/comilla/", async ({
      page,
    }) => {
      expect(trackingCode).toMatch(/^64P-/);
      const { pageErrors, consoleErrors } = trackConsoleAndPageErrors(page);

      await page.goto("/admin/login", { waitUntil: "networkidle" });
      await page.fill("#admin-email", "e2e-admin@cholobangla.com");
      await page.fill("#admin-password", "E2E-Test-Password-2026!");

      await Promise.all([page.waitForURL(/\/admin\/?$/), page.click("#login-submit")]);

      // Executive Dashboard renders 1 pending approval
      await expect(page.locator("h1")).toContainText("Control Center Overview");
      const approvalsBadgeLink = page.locator('a[href="/admin/approvals"]').first();
      await expect(approvalsBadgeLink).toContainText("1");

      // Navigate to Payment Approvals and click Approve & Publish
      await page.goto("/admin/approvals", { waitUntil: "networkidle" });
      const approvalCard = page.locator("[data-card-root]").filter({ hasText: trackingCode });
      await expect(approvalCard).toBeVisible();
      await expect(approvalCard).toContainText("Comilla Heritage Inn");
      await expect(approvalCard).toContainText("8E2E99AABB");

      const approvePromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/v1/admin/approvals/") && res.request().method() === "POST",
      );
      await approvalCard.locator("[data-approve-btn]").click();
      const approveRes = await approvePromise;
      expect(approveRes.status()).toBe(200);
      await expect(page.locator("[data-approval-feedback]")).toContainText(
        `Approved and published ${trackingCode}`,
      );

      // Publish a live advisory override on comilla
      await page.goto("/admin/districts", { waitUntil: "networkidle" });
      await page.selectOption("#override-district", "comilla");
      await page.selectOption("#override-type", "advisory");
      await page.selectOption("#override-severity", "warning");
      await page.fill("#override-title-en", "E2E Live Highway Update");
      await page.fill("#override-title-bn", "ইটুই লাইভ হাইওয়ে আপডেট");
      await page.fill(
        "#override-body-en",
        "Dhaka-Chattogram highway maintenance near Comilla bypass; allow 20 extra minutes.",
      );
      await page.fill(
        "#override-body-bn",
        "কুমিল্লা বাইপাস এলাকায় সড়কের কাজের জন্য অতিরিক্ত ২০ মিনিট সময় হাতে রাখুন।",
      );

      const overridePromise = page.waitForResponse(
        (res) => res.url().includes("/api/v1/admin/overrides") && res.request().method() === "POST",
      );
      await page.click("[data-create-override-btn]");
      const overrideRes = await overridePromise;
      expect(overrideRes.status()).toBe(201);
      await expect(page.locator("[data-override-feedback]")).toContainText("comilla");

      // Verify live Featured Partner card and live advisory banner on public /en/districts/comilla/
      await page.goto("/en/districts/comilla/", { waitUntil: "networkidle" });

      const partnerCard = page.locator('aside[aria-label="Featured Partner"]');
      await expect(partnerCard).toBeVisible();
      await expect(partnerCard).toContainText("Comilla Heritage Inn");
      await expect(
        partnerCard.locator('a[rel="sponsored noopener noreferrer"]').first(),
      ).toBeVisible();

      const overrideBanner = page.locator("[data-live-overrides]");
      await expect(overrideBanner).toBeVisible();
      await expect(overrideBanner).toContainText("E2E Live Highway Update");

      await assertNoBlockingA11yViolations(page, "/en/districts/comilla/");
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });
});
