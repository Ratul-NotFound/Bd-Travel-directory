# 64 Places Phase 1 — Hybrid Runtime, Neon DB & Live Monetization Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable hybrid Vercel/Node SSR on `apps/web`, create the vendor-portable `packages/db` Neon PostgreSQL + Drizzle workspace with all 10 tables, ship live edge-cached `Featured Partner` & AdSense overlays on all 64 district pages, and deliver the bilingual `/[lang]/partner/apply` & `/[lang]/partner/status` self-serve portal with hybrid bKash/Nagad TrxID and SSLCommerz IPN support.

**Architecture:** `apps/web` stays `output: "static"` (all `1,256` public pages remain pre-rendered HTML on CDN) with a dual adapter (`@astrojs/vercel` when `VERCEL=1`, `@astrojs/node` standalone locally/CI) so opt-in `export const prerender = false` routes serve dynamic APIs and portals. Public pages hydrate live partner cards, district overrides, and AdSense/affiliate toggles via one edge-cached `GET /api/v1/placements` endpoint (`s-maxage=60, stale-while-revalidate=300`) that fails open cleanly when `DATABASE_URL` is unset or Neon is sleeping.

**Tech Stack:** Astro 5.18 (`@astrojs/vercel`, `@astrojs/node`), TypeScript 5.7, Neon Serverless PostgreSQL (`@neondatabase/serverless`), Drizzle ORM (`drizzle-orm`, `drizzle-kit`), Zod 3.24, Vitest 3.0, Tailwind CSS 3.4.

**Spec:** [2026-12-27-autonomous-monetization-admin-design.md](file:///d:/Projects/64%20places/.worktrees/phase-1/docs/superpowers/specs/2026-12-27-autonomous-monetization-admin-design.md)

## Global Constraints

- Runs at `$0/mo` on Neon Free + Vercel Hobby; zero DB queries on static page views.
- Public district pages stay `< 4 KB` gzipped JS (well below `150 KB` standard / `250 KB` interactive budget) and `CLS < 0.05`.
- Every paid partner card renders bilingual `Featured Partner` / `প্রচারিত অংশীদার` disclosure and `rel="sponsored noopener noreferrer"`.
- Max concurrent boosted slots per district strictly capped in DB (`2` for `stay-slot`, `food-slot`, `shop-slot`; `1` for `hero-banner`).
- Zero `innerHTML` in dynamic client slot rendering (DOM nodes created via `document.createElement` + `textContent`; URLs allowlisted to `https:` / `tel:`).
- Graceful fail-open: when `DATABASE_URL` is unset or Neon times out (`3,000 ms`), public pages and `GET /api/v1/placements` return `HTTP 200` with empty placements and default safe monetization config.
- Existing 10 release gates (`format:check`, `lint`, `typecheck`, `test`, `validate:seed`, `audit:completeness -- --min-score=95`, `build`, `check:budget`, `check:csp`, `test:e2e`) must remain 100% green.

## Review Focus

1. **Duplicate / whitespace-padded bKash TrxID submission** (`" ab12cd34 "` vs `"AB12CD34"`): must normalize (`trim().toUpperCase()`) and reject with `409 Conflict` rather than creating duplicate pending payments (pinned in Task 3 & Task 6).
2. **XSS / `javascript:` URL injection in partner fields** (merchant enters `javascript:alert(1)` as `websiteUrl` or `mapsUrl`): Zod validation and client renderer must both reject non-`https:` URLs (pinned in Task 1 & Task 5).
3. **Concurrent slot overbooking race** (two merchants apply for the last remaining `stay-slot` in `coxs-bazar` simultaneously): capacity check must count `active + pending_review` against `max_slots_per_district` and reject overflow cleanly with `409` and next-opening date (pinned in Task 3 & Task 6).
4. **SSLCommerz forged client redirect / mismatched BDT amount**: `/api/v1/webhooks/sslcommerz` must call SSLCommerz server-to-server Order Validation API and reject if `status !== "VALID"` or `Number(amount) !== payment.amountBdt` or `currency !== "BDT"` (pinned in Task 6).
5. **Unset `DATABASE_URL` / sleeping Neon during static build & CI Playwright runs**: `getDb()` returns `null` without throwing, and `GET /api/v1/placements` returns `HTTP 200` `{ ok: true, degraded: true, placements: {}, overrides: [], monetization }` within `< 50 ms` (pinned in Task 2 & Task 4).

---

## File Structure

- `packages/config/src/monetization.ts` — Tier A / B / C district classification across all 64 slugs, slot enum, max slot caps, default safe monetization config.
- `packages/schema/src/monetization.ts` — Zod schemas for partner submission, tracking status, placements response, track beacon, live overrides, monetization settings, and SSLCommerz IPN payload.
- `packages/db/` — New workspace `@64places/db`:
  - `package.json`, `tsconfig.json`, `tsconfig.build.json`, `drizzle.config.ts`
  - `src/schema.ts` — All 10 Drizzle PostgreSQL tables & indexes (`admin_users`, `admin_sessions`, `pricing_packages`, `partners`, `boost_campaigns`, `payments`, `placement_events_daily`, `monetization_settings`, `district_live_overrides`, `autonomous_proposals`, `cron_runs`, `audit_logs`).
  - `src/client.ts` — `getDb()`, `createDbFromUrl()`, `isDbConfigured()`, plus `DbLike` interface so tests run deterministically with mock or live Neon Postgres.
  - `src/seed.ts` — Idempotent CLI seed for default Tier A/B/C `pricing_packages`, `monetization_settings`, and initial `super_admin` (`pnpm db:seed-admin`).
  - `src/repos/{partners,campaigns,payments,analytics,settings,overrides}.ts` — Clean typed repository functions.
- `apps/web/astro.config.mjs` — Dual `@astrojs/vercel` (when `VERCEL=1`) / `@astrojs/node` standalone adapter (`output: "static"`).
- `scripts/run-pagefind.mjs` — Resolves static output directory (`dist/client` vs `.vercel/output/static` vs `dist`) before running `pagefind`.
- `scripts/check-bundle-budget.ts` & `scripts/check-csp-hashes.ts` — Auto-resolve `apps/web/dist/client` when standalone adapter output exists.
- `apps/web/src/pages/api/{live,contact,report}.ts` — Astro SSR API parity for Vercel/Node (persisting `/api/report` into `autonomous_proposals` when DB is active).
- `apps/web/src/pages/api/v1/{placements,track}.ts` — Edge-cached live placements read API & cookie-free beacon click/impression tracker.
- `apps/web/src/pages/api/v1/partner/{apply,status}.ts` & `apps/web/src/pages/api/v1/webhooks/sslcommerz.ts` — Merchant application, tracking lookup, and server-validated IPN handler.
- `apps/web/src/scripts/live-placements.ts` & `apps/web/src/components/promo/{LivePromoSlot,LiveAdSlot,LiveDistrictNotice}.astro` — `< 1.8 KB` gz safe DOM overlay + reserved-height AdSense containers mounted on district pages.
- `apps/web/src/pages/[lang]/partner/{apply,status}.astro` — Bilingual EN/BN self-serve merchant portal & tracking status page.

---

### Task 1: Monetization Constants (`@64places/config`) & Zod Contracts (`@64places/schema`)

**Files:**

- Create: `packages/config/src/monetization.ts`
- Modify: `packages/config/src/index.ts`
- Create: `packages/schema/src/monetization.ts`
- Modify: `packages/schema/src/index.ts`
- Test: `packages/schema/src/monetization.test.ts`

**Interfaces:**

- Produces (`@64places/config`):
  - `BOOST_SLOTS = ["stay-slot", "food-slot", "shop-slot", "hero-banner"] as const`
  - `DISTRICT_TIER_A_SLUGS: readonly string[]` (13 high-traffic zillas: 10 flagships + `chattogram`, `rajshahi`, `comilla`)
  - `DISTRICT_TIER_B_SLUGS: readonly string[]` (22 regional hubs)
  - `getDistrictPricingTier(slug: string): "tier_a" | "tier_b" | "tier_c"`
  - `SLOT_MAX_CAPACITY: Record<BoostSlot, number>` (`2` for stay/food/shop, `1` for hero-banner)
  - `DEFAULT_MONETIZATION_PUBLIC_CONFIG`
- Produces (`@64places/schema`):
  - `SafeHttpsUrlSchema` (rejects `javascript:`, `data:`, `http:` except `tel:` where explicitly allowed)
  - `PartnerApplyInputSchema`, `PlacementTrackInputSchema`, `PublicPlacementsResponseSchema`, `MonetizationSettingsSchema`, `DistrictLiveOverrideInputSchema`, `normalizeTrxId(raw: string): string`

- [ ] **Step 1: Write failing unit tests in `packages/schema/src/monetization.test.ts`**
      Assert:
  - `getDistrictPricingTier("coxs-bazar") === "tier_a"`, `getDistrictPricingTier("comilla") === "tier_a"`, `getDistrictPricingTier("tangail") === "tier_b"`, `getDistrictPricingTier("meherpur") === "tier_c"`.
  - `normalizeTrxId("  ab9x77kp ") === "AB9X77KP"`.
  - `PartnerApplyInputSchema.safeParse({ ..., websiteUrl: "javascript:alert(1)" }).success === false` (Review Focus #2).
  - `PartnerApplyInputSchema.safeParse({ ..., websiteUrl: "https://example.com", paymentProvider: "manual_bkash", trxId: "8G7H6K5L" }).success === true`.
  - `PartnerApplyInputSchema` rejects `paymentProvider: "manual_bkash"` when `trxId` or `senderNumber` is omitted.

- [ ] **Step 2: Run Vitest to confirm failure**
      Run: `pnpm test packages/schema/src/monetization.test.ts`
      Expected: FAIL (`Cannot find module './monetization.js'`).

- [ ] **Step 3: Implement `packages/config/src/monetization.ts` and `packages/schema/src/monetization.ts` and re-export from package entrypoints**
      Keep all 64 slugs aligned with `packages/config/src/index.ts`; use strict `new URL(v).protocol === "https:"` refinement in `SafeHttpsUrlSchema`.

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm test packages/schema/src/monetization.test.ts && pnpm -r build && pnpm typecheck`
      Expected: PASS (`0` errors).

- [ ] **Step 5: Commit**
      `git add packages/config packages/schema && git commit -m "feat(schema): add monetization tiers, slot caps, and partner/override Zod contracts"`

---

### Task 2: Dual Vercel/Node Hybrid Astro Adapter & Build Script Compatibility

**Files:**

- Modify: `apps/web/package.json`
- Modify: `apps/web/astro.config.mjs`
- Create: `scripts/run-pagefind.mjs`
- Modify: `scripts/check-bundle-budget.ts`
- Modify: `scripts/check-csp-hashes.ts`
- Modify: `playwright.config.ts`
- Test: `scripts/check-bundle-budget.test.ts`, `scripts/check-csp-hashes.test.ts`

**Interfaces:**

- Produces:
  - `apps/web/astro.config.mjs` selects `@astrojs/vercel()` when `process.env.VERCEL === "1" || process.env.ASTRO_ADAPTER === "vercel"`, otherwise `@astrojs/node({ mode: "standalone" })`, with `output: "static"` and sitemap excluding `/admin`, `/partner/status`, `/api`.
  - `scripts/run-pagefind.mjs` detects `.vercel/output/static` -> `dist/client` -> `dist` and runs `pagefind --site <dir>`.
  - `resolveWebStaticDir(baseDir?: string): Promise<string>` helper in `check-bundle-budget.ts` and `check-csp-hashes.ts`.

- [ ] **Step 1: Add unit test in `scripts/check-bundle-budget.test.ts` and `scripts/check-csp-hashes.test.ts` verifying `dist/client` directory resolution**
      Assert that when `tmpDir/client/en/index.html` exists, both checkers inspect `tmpDir/client` cleanly without failing.

- [ ] **Step 2: Run tests to verify new assertions fail**
      Run: `pnpm test scripts/check-bundle-budget.test.ts scripts/check-csp-hashes.test.ts`
      Expected: FAIL (`resolveWebStaticDir` / `dist/client` not yet handled).

- [ ] **Step 3: Install `@astrojs/vercel` and `@astrojs/node` in `@64places/web`, update `astro.config.mjs`, create `scripts/run-pagefind.mjs`, update `apps/web/package.json` build/preview scripts, and update budget/CSP/Playwright configs**
      Run: `pnpm --filter @64places/web add @astrojs/vercel @astrojs/node`
      Update `apps/web/package.json`: `"build": "astro build && node ../../scripts/run-pagefind.mjs"`, `"preview": "HOST=127.0.0.1 PORT=4321 node ./dist/server/entry.mjs"` (cross-platform via a tiny `scripts/preview-web.mjs` setting `process.env.HOST`/`PORT` for Windows PowerShell compatibility!).

- [ ] **Step 4: Run full build, budget, CSP, and existing E2E gates**
      Run: `pnpm test && pnpm build && pnpm check:budget && pnpm check:csp && pnpm test:e2e`
      Expected: All `120+` unit tests, `1,256` static pages + Pagefind, budget, CSP, and `18/18` Playwright tests PASS.

- [ ] **Step 5: Commit**
      `git add apps/web scripts playwright.config.ts pnpm-lock.yaml && git commit -m "feat(web): enable dual Vercel/Node hybrid Astro 5 adapter with static CDN default"`

---

### Task 3: `@64places/db` Workspace — Neon Postgres Drizzle Schema, Repositories & Seed CLI

**Files:**

- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/tsconfig.build.json`, `packages/db/drizzle.config.ts`
- Create: `packages/db/src/schema.ts`
- Create: `packages/db/src/client.ts`
- Create: `packages/db/src/repos/campaigns.ts`
- Create: `packages/db/src/repos/payments.ts`
- Create: `packages/db/src/repos/partners.ts`
- Create: `packages/db/src/repos/analytics.ts`
- Create: `packages/db/src/repos/settings.ts`
- Create: `packages/db/src/repos/overrides.ts`
- Create: `packages/db/src/seed.ts`
- Create: `packages/db/src/index.ts`
- Modify: `package.json` (add `db:generate`, `db:migrate`, `db:seed`, `db:seed-admin` scripts)
- Test: `packages/db/src/repos.test.ts`

**Interfaces:**

- Produces (`@64places/db`):
  - All 12 table definitions (`adminUsers`, `adminSessions`, `pricingPackages`, `partners`, `boostCampaigns`, `payments`, `placementEventsDaily`, `monetizationSettings`, `districtLiveOverrides`, `autonomousProposals`, `cronRuns`, `auditLogs`).
  - `getDb(): NeonDatabase | null` (returns `null` when `process.env.DATABASE_URL` is unset — Review Focus #5).
  - `generateTrackingCode(now?: Date): string` (`64P-YYYY-XXXX`).
  - `checkSlotAvailability(db, districtSlug, slot, now?): Promise<{ available: boolean; usedSlots: number; maxSlots: number; nextAvailableAt: Date | null }>` (Review Focus #3).
  - `submitPartnerApplication(db, input): Promise<{ trackingCode, campaignId, paymentId, status }>` (normalizes `trxId`, rejects duplicate active/pending `trxId` with typed `DuplicateTrxIdError`, enforces slot cap with `SlotFullError` — Review Focus #1 & #3).
  - `getPublicPlacementsForDistrict(db, districtSlug, now?): Promise<PublicPlacementsPayload>`
  - `recordPlacementEvent(db, campaignId, kind: "impression" | "click", now?): Promise<void>`
  - `getPartnerStatusByTrackingCode(db, trackingCode): Promise<PartnerTrackingStatus | null>`
  - `getPublicMonetizationSettings(db): Promise<PublicMonetizationConfig>`

- [ ] **Step 1: Write failing unit tests in `packages/db/src/repos.test.ts`**
      Test with an in-memory/mockable Drizzle query adapter and pure domain helpers:
  - `getDb()` returns `null` when `DATABASE_URL` is unset (Review Focus #5).
  - `checkSlotAvailability` returns `available: false` and earliest `ends_at` when `active + pending_review >= maxSlots` (`2` for `stay-slot`, `1` for `hero-banner`) (Review Focus #3).
  - `submitPartnerApplication` normalizes `"  trx9988 "` -> `"TRX9988"` and throws `DuplicateTrxIdError` when `TRX9988` already exists (Review Focus #1).
  - `getPublicMonetizationSettings` strips sensitive keys (`sslcommerzStorePassword`, internal tokens) before returning public config.

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test packages/db/src/repos.test.ts`
      Expected: FAIL (`packages/db` not yet created).

- [ ] **Step 3: Scaffold `packages/db`, install `drizzle-orm`, `@neondatabase/serverless`, and `drizzle-kit`, implement `schema.ts`, `client.ts`, repositories, and `seed.ts`**
      Generate initial SQL migration under `packages/db/drizzle/` via `pnpm db:generate`. Ensure `schema.ts` includes the partial unique index on `UPPER(TRIM(trx_id))` and compound index `(district_slug, slot, status, ends_at)`.

- [ ] **Step 4: Build & run tests + typecheck**
      Run: `pnpm --filter @64places/db build && pnpm test packages/db/src/repos.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db package.json pnpm-lock.yaml && git commit -m "feat(db): add Neon PostgreSQL Drizzle schema, migrations, repositories, and seed CLI"`

---

### Task 4: Vercel/Node Core API Parity & Live Placements + Tracking Endpoints

**Files:**

- Create: `apps/web/src/pages/api/live.ts` (`export const prerender = false`)
- Create: `apps/web/src/pages/api/contact.ts` (`export const prerender = false`)
- Create: `apps/web/src/pages/api/report.ts` (`export const prerender = false` — writes into `autonomous_proposals` when DB is active)
- Create: `apps/web/src/pages/api/v1/placements.ts` (`export const prerender = false`)
- Create: `apps/web/src/pages/api/v1/track.ts` (`export const prerender = false`)
- Create: `apps/web/src/lib/rate-limit.ts` (IP-hashed in-memory sliding window limiter with clean reset for tests)
- Test: `apps/web/src/pages/api/v1/placements.test.ts`

**Interfaces:**

- Consumes: `@64places/db` (`getDb`, `getPublicPlacementsForDistrict`, `recordPlacementEvent`, `getPublicMonetizationSettings`), `@64places/schema` (`PlacementTrackInputSchema`).
- Produces:
  - `GET /api/v1/placements?district=<slug>&lang=<en|bn>` -> `200 OK` JSON with `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` (or `s-maxage=15` when `degraded: true`).
  - `POST /api/v1/track` -> `202 Accepted` (`{ ok: true }`) for valid `{ campaignId, kind: "impression" | "click" }`, `400` on invalid body, `429` when IP rate limit exceeded.

- [ ] **Step 1: Write failing API tests in `apps/web/src/pages/api/v1/placements.test.ts`**
      Assert:
  - `GET /api/v1/placements?district=comilla&lang=en` with `getDb() === null` returns `200`, `{ ok: true, degraded: true, placements: {}, overrides: [] }` and `Cache-Control` header (Review Focus #5).
  - `GET /api/v1/placements?district=invalid-slug` returns `400`.
  - `POST /api/v1/track` rejects unknown `kind` (`400`), accepts valid UUID + `"click"` (`202`), and enforces rate limit (`429`).

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/v1/placements.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `rate-limit.ts`, `/api/{live,contact,report}.ts`, and `/api/v1/{placements,track}.ts`**
      Wrap Neon queries in a `3,000 ms` `Promise.race` timeout so sleeping DB cold-starts never hang public readers.

- [ ] **Step 4: Run unit tests and typecheck**
      Run: `pnpm test apps/web/src/pages/api/v1/placements.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add apps/web/src/lib/rate-limit.ts apps/web/src/pages/api && git commit -m "feat(api): add edge-cached live placements, beacon tracking, and Vercel API parity"`

---

### Task 5: Live District Slot Overlay, Reserved-Height AdSense & Affiliate Containers

**Files:**

- Create: `apps/web/src/scripts/live-placements.ts`
- Create: `apps/web/src/components/promo/LivePromoSlot.astro`
- Create: `apps/web/src/components/promo/LiveAdSlot.astro`
- Create: `apps/web/src/components/promo/LiveDistrictNotice.astro`
- Modify: `apps/web/src/pages/[lang]/districts/[slug].astro` (mount live notice banner, `hero-banner`, `stay-slot`, `food-slot`, `shop-slot`, optional contextual `data-affiliate-slot` CTA links gated by `monetization.affiliates.enabled`, and zero-CLS `LiveAdSlot` containers + "Promote Your Local Business" link to `/[lang]/partner/apply?district=<slug>`)
- Modify: `apps/web/public/_headers` (keep strict CSP hashes synced + allow `pagead2.googlesyndication.com` / `googleads.g.doubleclick.net` in `script-src`/`frame-src` when AdSense is active)
- Test: `apps/web/src/scripts/live-placements.test.ts`

**Interfaces:**

- Consumes: `GET /api/v1/placements`, `POST /api/v1/track`.
- Produces:
  - `sanitizeExternalUrl(url: string | null | undefined): string | null` (only `https:` and `tel:` pass; `javascript:` / `data:` return `null` — Review Focus #2).
  - `buildFeaturedPartnerCard(partner, lang, onTrack): HTMLElement` (pure DOM construction via `createElement`/`textContent`, sets `rel="sponsored noopener noreferrer"`, renders `Featured Partner` / `প্রচারিত অংশীদার` badge).
  - Total client JS added to `/[lang]/districts/[slug]` stays `< 2.5 KB` gzipped.

- [ ] **Step 1: Write failing tests in `apps/web/src/scripts/live-placements.test.ts`**
      Assert:
  - `sanitizeExternalUrl("javascript:alert(1)") === null`, `sanitizeExternalUrl("https://hotel.bd") === "https://hotel.bd"`, `sanitizeExternalUrl("tel:+8801711000000") === "tel:+8801711000000"`.
  - Rendered card copy includes `Featured Partner` (`en`) / `প্রচারিত অংশীদার` (`bn`) and `rel="sponsored noopener noreferrer"`, and treats `<script>alert(1)</script>` in business name strictly as literal text.

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/scripts/live-placements.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `live-placements.ts`, the 3 Astro slot components, and wire them cleanly into `[slug].astro`**
      Reserve `min-height: 0` when AdSense is off (zero blank gaps!) and `min-height: 250px` only when `adsense.enabled === true` before injecting the ad slot, eliminating CLS.

- [ ] **Step 4: Run tests, build, budget, and CSP checks**
      Run: `pnpm test && pnpm build && pnpm check:budget && pnpm check:csp`
      Expected: PASS; verify district route gzipped JS stays `< 4 KB`.

- [ ] **Step 5: Commit**
      `git add apps/web/src apps/web/public/_headers && git commit -m "feat(monetization): add zero-CLS live partner boost slots, district notices, and AdSense containers"`

---

### Task 6: Self-Serve Merchant Portal (`/[lang]/partner/apply`, `/status`) & Hybrid Payment APIs

**Files:**

- Create: `apps/web/src/pages/api/v1/partner/apply.ts` (`export const prerender = false`)
- Create: `apps/web/src/pages/api/v1/partner/status.ts` (`export const prerender = false`)
- Create: `apps/web/src/pages/api/v1/webhooks/sslcommerz.ts` (`export const prerender = false`)
- Create: `apps/web/src/lib/sslcommerz.ts` (session init + server-to-server Order Validation API client)
- Create: `apps/web/src/pages/[lang]/partner/apply.astro` (`export const prerender = false`)
- Create: `apps/web/src/pages/[lang]/partner/status.astro` (`export const prerender = false`)
- Modify: `apps/web/src/pages/[lang]/advertise.astro` (link primary CTA directly to `/[lang]/partner/apply` and add link to `/[lang]/partner/status`)
- Test: `apps/web/src/pages/api/v1/partner/partner-flow.test.ts`

**Interfaces:**

- Consumes: `@64places/db` (`submitPartnerApplication`, `getPartnerStatusByTrackingCode`, `checkSlotAvailability`, `verifyGatewayPayment`), `@64places/schema` (`PartnerApplyInputSchema`).
- Produces:
  - `POST /api/v1/partner/apply` -> `201 Created` (`{ ok: true, trackingCode, status, paymentRedirectUrl? }`), `400` validation error, `409` duplicate `trx_id` or slot full (`{ ok: false, code: "DUPLICATE_TRX_ID" | "SLOT_FULL", nextAvailableAt? }`).
  - `GET /api/v1/partner/status?code=64P-XXXX-XXXX` -> `200 OK` (status, active dates, total impressions, total clicks, CTR) or `404`.
  - `POST /api/v1/webhooks/sslcommerz` -> validates `val_id` against SSLCommerz Validation API, verifies exact `amount_bdt` and `BDT` currency, marks payment verified (Review Focus #4).

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/api/v1/partner/partner-flow.test.ts`**
      Assert:
  - Manual bKash submission returns `201` with `trackingCode` matching `/^64P-\d{4}-[A-Z0-9]{4,}$/`.
  - Submitting same `trxId` with different case/spaces returns `409` `DUPLICATE_TRX_ID` (Review Focus #1).
  - Full district slot returns `409` `SLOT_FULL` with `nextAvailableAt` (Review Focus #3).
  - SSLCommerz webhook rejects mismatched amount (`amount: "100"` when order is `4500`) or invalid `val_id` (`400`) and succeeds only when server validation returns `status: "VALID"` with matching BDT amount (Review Focus #4).

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/v1/partner/partner-flow.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `sslcommerz.ts`, partner API endpoints, SSLCommerz IPN handler, and bilingual `/[lang]/partner/apply.astro` + `/status.astro` UI**
      Support pre-selecting district via `?district=<slug>`, show Tier A/B/C BDT pricing transparently, show manual bKash/Nagad instructions from `monetization_settings`, and show SSLCommerz button only when enabled.

- [ ] **Step 4: Run full verification suite**
      Run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm check:budget && pnpm check:csp`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add apps/web/src && git commit -m "feat(partner): add bilingual self-serve business boost portal and hybrid bKash/SSLCommerz APIs"`
