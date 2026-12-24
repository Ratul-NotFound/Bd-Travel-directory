# 64 Places — Phase 1: MVP Launch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify the full Phase 1 MVP of **64 Places** — a bilingual (`en` / `bn`), scroll-animated, offline-ready travel guide covering all 64 districts of Bangladesh (10 Flagship story guides + 54 Interactive Previews), complete with an interactive 64-district SVG map, multi-leg Dhaka route engine, Pagefind BN/EN/Banglish search, Cloudflare Edge Workers (`/api/live`, `/api/contact`, `/api/report`), Sanity CMS schemas + `SanityContentSource`, and automated Playwright/axe/CSP/bundle gates.

**Architecture:** All Astro pages and components read exclusively through `getContentSource()` (`ContentSource` interface), allowing Tasks 1–6 and Playwright E2E tests to run 100% deterministically offline against `LocalJsonContentSource` (`data/seed/districts/`), while Task 7 adds `SanityContentSource`, `apps/studio/`, and Cloudflare Edge Workers with KV stale-while-error caching.

**Tech Stack:** Astro 5, TypeScript 5, Tailwind CSS 3.4, React 18/19 (visibility-hydrated islands only where needed), Zod, Vitest, Pagefind, Playwright, `@axe-core/playwright`, Cloudflare Pages/Workers/KV, Sanity v3.

**Spec:** `docs/specs/2026-12-24-64-places-design.md` (v1.1) and corporate pod map `docs/plans/2026-12-24-64-places-implementation-plan.md` (v1.1).

## Global Constraints

- Bilingual `{ en: string, bn: string }` required on all user-facing text fields; routes live under `/en/...` and `/bn/...` with `<link rel="alternate" hreflang="...">` and `x-default`.
- All 64 districts of Bangladesh must be clickable on the interactive map (10 Flagships -> full story-scroll guide; 54 Previews -> clean mini-page; zero dead clicks).
- Flagship 10 districts (strictly district-accurate): `dhaka`, `coxs-bazar`, `sylhet`, `bandarban`, `rangamati`, `khulna`, `bagerhat`, `bogura`, `naogaon`, `patuakhali`.
- Every `Route` displays its Dhaka departure hub(s), mode(s), `lastVerified` date, "Report outdated" link, and "Easiest Way" badge when applicable.
- Promotion slots collapse cleanly with zero layout gap when empty and always render `DisclosureBadge` (`Sponsored` / `প্রচারিত`) when populated.
- Performance & motion constraints: GPU compositor-only animations (`transform`, `opacity`, CSS Grid `0fr -> 1fr`), `@media (prefers-reduced-motion: reduce)` honored, per-route JS `<= 150 KB` gzipped (`<= 250 KB` on lazy map/interactive routes), `CLS <= 0.10`, `>= 44x44px` interactive touch targets, WCAG 2.2 AA (`0` critical/serious axe violations).
- Windows dev note: use `pnpm.cmd` in PowerShell; CI uses `pnpm`.

## Review Focus

1. **Slug-preserving language switch & unknown routes:** Switching `EN <-> BN` on `/en/districts/sylhet` must navigate to `/bn/districts/sylhet` (never resetting to `/bn/`), and invalid locales or unknown slugs must render `/404` cleanly (`Task 1`, `Task 4`).
2. **All 64 districts interactive & keyboard-accessible:** Every district path/button on the SVG map must be keyboard-focusable (`Enter`/`Space`), carry a localized `aria-label`, and link to a working flagship or preview page (`Task 3`).
3. **Multi-leg route sorting, seasonal flags & empty-state resilience:** Multi-leg routes and seasonal routes (e.g., Saint Martin's Nov–Mar) must sort deterministically (`easiestBadge` first, then shortest max duration) without mutating inputs, and missing weather or zero promotions must degrade gracefully (`Task 4`).
4. **Banglish + Bangla + English search & offline fallback:** Pagefind must return accurate matches for Banglish (`"bogurar doi"`, `"sundorbon"`), Bangla, and English queries via `searchAliases[]`, and Service Worker offline navigation must serve `/offline` or cached pages (`Task 6`).
5. **Edge Worker upstream outage & Turnstile/Zod rejection:** When Open-Meteo/FX fails, `/api/live` must serve KV stale-while-error fallback (never an unhandled 500), and `/api/contact` + `/api/report` must reject invalid payloads or bad Turnstile tokens with `400`/`403` (`Task 7`).

---

### Task 1: Astro Check Tooling & i18n Routing Foundation (Pod 4 — Frontend & SEO)

**Files:**
- Modify: `apps/web/package.json`
- Modify: `eslint.config.mjs`
- Modify: `apps/web/astro.config.mjs`
- Create: `apps/web/src/lib/i18n.ts`
- Modify: `apps/web/src/layouts/BaseLayout.astro`
- Create: `apps/web/src/components/layout/SiteHeader.astro`
- Create: `apps/web/src/components/layout/SiteFooter.astro`
- Create: `apps/web/src/pages/[lang]/index.astro`
- Create: `apps/web/src/pages/404.astro`
- Create: `apps/web/src/pages/[lang]/offline.astro`
- Modify: `apps/web/src/pages/index.astro`
- Test: `apps/web/src/lib/i18n.test.ts`

**Interfaces:**
- Consumes: `SUPPORTED_LOCALES`, `DEFAULT_LOCALE`, `SupportedLocale`, `BRAND_NAME` from `@64places/config`.
- Produces:
  - `@astrojs/check` wired into `apps/web` `typecheck` and `eslint-plugin-astro` into `eslint.config.mjs`.
  - `apps/web/src/lib/i18n.ts`: `isSupportedLocale(value: string): value is SupportedLocale`, `switchLocalePath(pathname: string, targetLang: SupportedLocale): string`, `localizedPath(lang: SupportedLocale, path: string): string`, `pickText(text: LocalizedText, lang: SupportedLocale): string`, `formatBdt(amount: number, lang: SupportedLocale): string`.
  - Shared `SiteHeader.astro` (nav links: Districts, Heritage, GI Products, Food, Essentials, Trip Plan, Search trigger, language switcher using `switchLocalePath`, theme toggle) and `SiteFooter.astro`.
  - Working `/en/`, `/bn/`, `/404`, and `/[lang]/offline` static routes + root `/` redirect/selector.

- [ ] **Step 1: Write failing unit tests in `apps/web/src/lib/i18n.test.ts`**

Test `switchLocalePath("/en/districts/sylhet", "bn") === "/bn/districts/sylhet"`, `switchLocalePath("/bn/gi-products/", "en") === "/en/gi-products/"`, `switchLocalePath("/unknown", "bn") === "/bn/"`, `pickText({ en: "Sylhet", bn: "সিলেট" }, "bn") === "সিলেট"`, and `formatBdt(1250, "bn")` outputs Bangla digits with `৳`.

- [ ] **Step 2: Run test to verify RED failure**

Run: `pnpm.cmd --filter @64places/web test`
Expected: FAIL because `apps/web/src/lib/i18n.ts` does not exist yet.

- [ ] **Step 3: Wire `@astrojs/check` + `eslint-plugin-astro`, implement `i18n.ts`, layout nav/footer, `/[lang]/index`, `/404`, `/[lang]/offline`**

Install `@astrojs/check` and `eslint-plugin-astro` (`pnpm.cmd install`), update `apps/web/package.json` (`"typecheck": "tsc --noEmit && astro check"`), configure `site: "https://64places.bd"` in `apps/web/astro.config.mjs` (so `BaseLayout.astro` builds absolute `canonical` and `hreflang` URLs), implement `i18n.ts`, `SiteHeader.astro`, `SiteFooter.astro`, `/[lang]/index.astro`, `/404.astro`, `/[lang]/offline.astro`, and update `index.astro` (canonical redirect/landing chooser to `/en/` and `/bn/`).

- [ ] **Step 4: Run tests, astro check, lint, format, and build**

Run: `pnpm.cmd --filter @64places/web test && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd format:check && pnpm.cmd build`
Expected: All unit tests pass, `astro check` + `eslint` validate `.astro` files with 0 errors, and static pages build cleanly.

- [ ] **Step 5: Commit**

```powershell
git add apps/web eslint.config.mjs package.json pnpm-lock.yaml
git commit -m "feat(web): wire astro check/eslint and build i18n routing shell"
```

---

### Task 2: Complete 64-District Seed Dataset & Verified Local Media (Pod 6 — Editorial & Cultural Research)

**Files:**
- Create: `data/seed/districts/*.json` (complete 10 flagship fixtures: `dhaka`, `coxs-bazar`, `sylhet`, `bandarban`, `rangamati`, `khulna`, `bagerhat`, `bogura`, `naogaon`, `patuakhali` + 54 preview fixtures covering all remaining districts across all 8 divisions = 64 files total)
- Create: `apps/web/public/images/seed/*.svg` (clean, lightweight, aspect-ratio-locked Delta Editorial placeholder vector artwork for seed media paths so every `<img>` renders with 0 broken 404s and `< 5 KB` per asset until photography is uploaded to R2/Sanity)
- Create: `docs/content/sources/*.md` (dual-source verification logs for the 10 Flagship districts, documenting official Bangladesh Railway / BIWTC / Biman / DPDT GI / UNESCO / CHT & Sundarbans permit sources)
- Modify: `docs/content/image-license-register.md` (register all Phase 1 seed assets)
- Modify: `scripts/validate-seed.ts` (assert exact count of 64 unique districts across all 8 official divisions and all 10 Flagships present)
- Test: `scripts/validate-seed.test.ts`

**Interfaces:**
- Consumes: `@64places/schema` (`DistrictBundleSchema`, `validatePublishableDistrict`), `docs/content/style-guide.md`, `docs/content/source-log-template.md`, `docs/content/foreign-permit-checklist.md`.
- Produces: Validated 64-district dataset consumable via `LocalJsonContentSource`, zero broken seed image paths, and `validate:seed` enforcing 64-district completeness.

- [ ] **Step 1: Write failing tests in `scripts/validate-seed.test.ts`**

Test `validateAllSeedDistricts(seedDir)` asserts: (a) returns 64 valid districts across all 8 divisions (`dhaka`, `chattogram`, `rajshahi`, `khulna`, `barishal`, `sylhet`, `rangpur`, `mymensingh`), (b) all 10 flagship slugs (`dhaka`, `coxs-bazar`, `sylhet`, `bandarban`, `rangamati`, `khulna`, `bagerhat`, `bogura`, `naogaon`, `patuakhali`) have `tier === "flagship"` and pass `validatePublishableDistrict`, and (c) throws/returns errors if a district is missing or duplicated.

- [ ] **Step 2: Run test to verify RED failure**

Run: `pnpm.cmd test scripts/validate-seed.test.ts`
Expected: FAIL because `validateAllSeedDistricts` is not exported and only 3/64 districts exist.

- [ ] **Step 3: Author all 64 district seed fixtures, dual-source logs, seed SVG assets, and update `scripts/validate-seed.ts`**

Use `docs/content/sources/` logs with two verified sources per flagship fact (especially Chittagong Hill Tracts foreign-permit rules for Bandarban/Rangamati/Khagrachari, Sundarbans Forest Dept rules for Khulna/Bagerhat, UNESCO flags for Bagerhat/Naogaon/Khulna, official DPDT GI flags like Bogurar Doi, Jamdani, Hilsa, Fazli Mango, Shital Pati, and multi-leg routes with Dhaka hubs Kamalapur/Sadarghat/Gabtoli/Sayedabad/Mohakhali/HSIA and seasonal ships Nov–Mar for Saint Martin's under Cox's Bazar). Update `scripts/validate-seed.ts` to export `validateAllSeedDistricts` and enforce all 64 districts.

- [ ] **Step 4: Run seed validation and full test suite**

Run: `pnpm.cmd test && pnpm.cmd validate:seed && pnpm.cmd format:check && pnpm.cmd typecheck`
Expected: `64/64` district seed files pass Zod & publish validation; `validate-seed.test.ts` passes.

- [ ] **Step 5: Commit**

```powershell
git add data/seed apps/web/public/images/seed docs/content scripts/validate-seed.ts scripts/validate-seed.test.ts
git commit -m "feat(content): add complete 64-district seed dataset and dual-source logs"
```

---

### Task 3: Animated Landing Page & Interactive 64-District SVG Map (Pod 3 + Pod 4 — Design & Frontend)

**Files:**
- Create: `apps/web/src/data/bangladesh-map-paths.ts` (accurate schematic SVG geometry + centroids for all 64 districts grouped by 8 divisions, strictly matching official 64 district slugs)
- Create: `apps/web/src/islands/BangladeshMap.tsx` (or lightweight Astro + progressive JS component if React island keeps `<= 150 KB` gz — use React island `client:visible` OR lightweight custom element so map JS stays tiny)
- Create: `apps/web/src/components/story/HeroSection.astro`
- Create: `apps/web/src/components/story/SpotlightRails.astro` (Flagship spotlight, "What to Eat" horizontal rail, UNESCO & GI Heritage rail)
- Modify: `apps/web/src/pages/[lang]/index.astro`
- Test: `apps/web/src/data/bangladesh-map-paths.test.ts`

**Interfaces:**
- Consumes: `getContentSource()`, `localizedPath`, `pickText`.
- Produces:
  - `BANGLADESH_MAP_DISTRICTS` covering all 64 district slugs.
  - Interactive map where hovering/focusing a division or district previews its name, division, distance from Dhaka, and flagship/preview badge, and clicking/pressing `Enter` navigates to `/[lang]/districts/[slug]`.
  - Complete `/en/` and `/bn/` animated landing pages.

- [ ] **Step 1: Write failing test in `apps/web/src/data/bangladesh-map-paths.test.ts`**

Test that `BANGLADESH_MAP_DISTRICTS` contains exactly 64 entries, every entry's `slug` matches a seeded district in `LocalJsonContentSource`, every entry has non-empty SVG `path` and localized `name` (`en` + `bn`), and all 8 divisions are represented.

- [ ] **Step 2: Run test to verify RED failure**

Run: `pnpm.cmd --filter @64places/web test`
Expected: FAIL because `bangladesh-map-paths.ts` does not exist yet.

- [ ] **Step 3: Build SVG map geometry, interactive map component/island, HeroSection, SpotlightRails, and wire `[lang]/index.astro`**

Keep animations GPU compositor-only (`transform`, `opacity`), ensure every `<button>`/`<a>` district region has `>= 44px` hit/focus ergonomics or clean division zoom + keyboard tab list so mobile touch and keyboard accessibility pass cleanly, and keep JS bundle well under `150 KB` gz.

- [ ] **Step 4: Run tests, build, and bundle budget check**

Run: `pnpm.cmd test && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd --filter @64places/web build && pnpm.cmd check:budget`
Expected: All 64 districts map cleanly, Astro builds `/en/` and `/bn/`, and JS budget passes.

- [ ] **Step 5: Commit**

```powershell
git add apps/web
git commit -m "feat(map): add animated landing page and interactive 64-district SVG map"
```

---

### Task 4: Multi-Leg Route Engine & District Templates (Pod 4 — Frontend & SEO)

**Files:**
- Create: `apps/web/src/lib/routes.ts`
- Create: `apps/web/src/components/route/RouteSection.astro`
- Create: `apps/web/src/components/route/ForeignEssentialsBox.astro`
- Create: `apps/web/src/components/promo/PromoSlot.astro`
- Create: `apps/web/src/components/story/DistrictFlagshipView.astro`
- Create: `apps/web/src/components/story/DistrictPreviewView.astro`
- Create: `apps/web/src/pages/[lang]/districts/[slug].astro`
- Test: `apps/web/src/lib/routes.test.ts`

**Interfaces:**
- Consumes: `Route`, `ForeignVisitorInfo`, `Promotion`, `DistrictBundle` from `@64places/schema`, `isRouteStale` from `@64places/schema`, `getContentSource()`.
- Produces:
  - `apps/web/src/lib/routes.ts`: `sortDistrictRoutes(routes: Route[]): Route[]` (easiest badge first, then shortest `totalDurationMin.max`, then alphabetical `id`), `isRouteAvailableInMonth(route: Route, month: number): boolean`, `formatDurationRange(range: NumericRange, lang: SupportedLocale): string`, `formatFareRange(range: NumericRange, lang: SupportedLocale): string`.
  - Dynamic static pages `/en/districts/[slug]` and `/bn/districts/[slug]` for all **64 districts** (128 generated district pages total!): full story-scroll layout for the 10 Flagships (`Hero -> Live Weather/Season Slot -> Why Go -> Foreign Visitor Permit/Essentials -> Must-See -> Eat -> Culture -> Heritage/GI -> Stay + PromoSlot -> How to Get There -> Itineraries -> Nearby`) and clean Preview Mini-Page for the 54 Previews (`Hero/Header -> Distance from Dhaka -> 3 Signature Highlights -> Suggest a Tip / Notify link -> Nearby Flagship`).
  - Empty-safe `PromoSlot.astro` (renders nothing when no active promotion matches the placement/date; renders `DisclosureBadge` + `rel="sponsored noopener noreferrer"` when active).

- [ ] **Step 1: Write failing tests in `apps/web/src/lib/routes.test.ts`**

Test `sortDistrictRoutes` (places `easiestBadge: true` first, breaks ties by `totalDurationMin.max`, does not mutate input array), `isRouteAvailableInMonth` (returns `true` when `seasonalMonths` undefined, `false` in July for Nov–Mar `[11,12,1,2,3]`), and `formatDurationRange` / `formatFareRange` for both `en` and `bn` (including sub-hour durations like `45–60 min`).

- [ ] **Step 2: Run test to verify RED failure**

Run: `pnpm.cmd --filter @64places/web test`
Expected: FAIL because `apps/web/src/lib/routes.ts` does not exist.

- [ ] **Step 3: Implement `routes.ts`, route/permit/promo/district components, and `[lang]/districts/[slug].astro`**

Include client-side progressive fetch to `/api/live?district=<slug>` on the district weather pill that silently falls back to static `bestMonths` text whenever `/api/live` is offline or returns unavailable.

- [ ] **Step 4: Run tests, typecheck, build, and bundle budget check**

Run: `pnpm.cmd test && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd --filter @64places/web build && pnpm.cmd check:budget`
Expected: All 128 district pages (`/en/districts/*` + `/bn/districts/*`) build and tests pass cleanly.

- [ ] **Step 5: Commit**

```powershell
git add apps/web
git commit -m "feat(districts): add multi-leg route engine and 64 district story/preview pages"
```

---

### Task 5: Discovery Hubs, Detail Pages, Essentials & Trip Planner (Pod 4 — Frontend & SEO)

**Files:**
- Create: `apps/web/src/lib/trip-plan.ts`
- Create: `apps/web/src/pages/[lang]/districts/index.astro`
- Create: `apps/web/src/pages/[lang]/places/[slug].astro`
- Create: `apps/web/src/pages/[lang]/food/[slug].astro`
- Create: `apps/web/src/pages/[lang]/products/[slug].astro`
- Create: `apps/web/src/pages/[lang]/heritage.astro`
- Create: `apps/web/src/pages/[lang]/gi-products.astro`
- Create: `apps/web/src/pages/[lang]/food/index.astro`
- Create: `apps/web/src/pages/[lang]/bangladesh-essentials.astro`
- Create: `apps/web/src/pages/[lang]/plan.astro`
- Create: `apps/web/src/pages/[lang]/about.astro`
- Create: `apps/web/src/pages/[lang]/contact.astro`
- Create: `apps/web/src/pages/[lang]/advertise.astro`
- Create: `apps/web/src/pages/[lang]/sponsored-policy.astro`
- Create: `apps/web/src/pages/[lang]/privacy.astro`
- Test: `apps/web/src/lib/trip-plan.test.ts`

**Interfaces:**
- Consumes: `getContentSource()`, `BaseLayout.astro`, `i18n.ts`, `routes.ts`.
- Produces:
  - `apps/web/src/lib/trip-plan.ts`: `serializeSavedTrip(slugs: string[]): string`, `parseSavedTrip(queryValue: string | null, validSlugs: Set<string>): string[]` (safe URL + localStorage serialization ignoring unknown slugs).
  - Filterable `/districts` directory (division, tier, month, transport mode), `/places/[slug]`, `/food/[slug]`, `/products/[slug]` SEO detail pages, `/heritage`, `/gi-products`, `/food`, `/bangladesh-essentials` (Visa-on-Arrival, SIM, bKash/cash, CHT/Sundarbans permits, 999 & Tourist Police), `/plan` trip saver, and `/about`, `/contact`, `/advertise`, `/sponsored-policy`, `/privacy`.

- [ ] **Step 1: Write failing tests in `apps/web/src/lib/trip-plan.test.ts`**

Test deduplication, max-item cap, filtering out unknown/malicious district slugs in `parseSavedTrip`, and round-trip serialization.

- [ ] **Step 2: Run test to verify RED failure**

Run: `pnpm.cmd --filter @64places/web test`
Expected: FAIL because `trip-plan.ts` does not exist yet.

- [ ] **Step 3: Implement `trip-plan.ts` and all hub/detail/essentials/trust pages**

Ensure `/contact` and district "Report outdated" links point cleanly to `/api/contact` / `/api/report` (progressively enhanced forms with honeypot + Turnstile placeholder hook).

- [ ] **Step 4: Run tests, lint, typecheck, build, and bundle budget check**

Run: `pnpm.cmd test && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd --filter @64places/web build && pnpm.cmd check:budget`
Expected: Full site builds cleanly with 0 errors.

- [ ] **Step 5: Commit**

```powershell
git add apps/web
git commit -m "feat(pages): add hubs, detail pages, bangladesh essentials, and trip planner"
```

---

### Task 6: Pagefind BN/EN/Banglish Search, PWA, Schema.org SEO & Per-Route JS Budget (Pod 4 + Pod 2)

**Files:**
- Modify: `apps/web/package.json` (add `pagefind`, `@astrojs/sitemap`)
- Modify: `apps/web/astro.config.mjs`
- Create: `apps/web/src/lib/seo.ts`
- Create: `apps/web/src/components/seo/JsonLd.astro`
- Create: `apps/web/src/components/search/SearchModal.astro` (or lazy island)
- Create: `apps/web/public/manifest.webmanifest`
- Create: `apps/web/public/sw.js`
- Modify: `apps/web/src/layouts/BaseLayout.astro` (manifest, SW registration, Pagefind search trigger, `data-pagefind-body` / hidden `searchAliases` index attributes)
- Modify: `apps/web/src/pages/[lang]/districts/[slug].astro` (embed `JsonLd.astro` + `searchAliases` metadata for Pagefind)
- Modify: `scripts/check-bundle-budget.ts` (upgrade from global `_astro/*.js` sum to **per-HTML-route `<script src>` analysis**: `<= 150 KB` gz for standard pages, `<= 250 KB` gz for map/interactive routes)
- Modify: `scripts/check-bundle-budget.test.ts`
- Test: `apps/web/src/lib/seo.test.ts`

**Interfaces:**
- Consumes: `DistrictBundle`, `Place`, `Food`, `Product` from `@64places/schema`.
- Produces:
  - `apps/web/src/lib/seo.ts`: `buildDistrictJsonLd(bundle: DistrictBundle, lang: SupportedLocale, canonicalUrl: string)` producing valid Schema.org `TouristDestination` + `BreadcrumbList` JSON-LD.
  - Pagefind index built into `apps/web/dist/pagefind/` during `build` (`astro build && pagefind --site dist`), indexing English, Bangla, and `searchAliases[]` (Banglish terms).
  - Offline-capable PWA (`manifest.webmanifest` + `sw.js` caching visited pages and falling back to `/en/offline` or `/bn/offline`).
  - Per-route JS bundle checker in `scripts/check-bundle-budget.ts`.

- [ ] **Step 1: Write failing unit tests in `apps/web/src/lib/seo.test.ts` and `scripts/check-bundle-budget.test.ts`**

Test `buildDistrictJsonLd` produces valid `TouristDestination` + `BreadcrumbList` with localized name/description and coordinates, and test `evaluatePerRouteJsBudgets` rejects any standard route exceeding `150 * 1024` bytes while allowing map routes up to `250 * 1024` bytes.

- [ ] **Step 2: Run tests to verify RED failure**

Run: `pnpm.cmd test`
Expected: FAIL before `seo.ts` and per-route budget evaluator exist.

- [ ] **Step 3: Implement SEO JSON-LD, Pagefind indexing + search UI, PWA manifest/SW, and per-route JS budget check**

Update `apps/web/package.json` `build` script to `"astro build && pagefind --site dist"` (excluding `dist/pagefind/*.js` vendor search chunks from standard non-search route budgets, while still capping page scripts per HTML route!).

- [ ] **Step 4: Run tests, build + pagefind, and per-route budget check**

Run: `pnpm.cmd test && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd build && pnpm.cmd check:budget`
Expected: Tests pass, `pagefind` indexes all BN/EN/Banglish pages cleanly, and per-route budgets pass.

- [ ] **Step 5: Commit**

```powershell
git add apps/web scripts package.json pnpm-lock.yaml
git commit -m "feat(search,seo,pwa): add Pagefind BN/EN/Banglish search, JSON-LD, PWA, and per-route budgets"
```

---

### Task 7: Cloudflare Edge Workers, Sanity Studio & Maintenance Jobs (Pod 5 — CMS, Data & Edge)

**Files:**
- Create: `functions/api/live.ts` (Weather via Open-Meteo + BDT FX rates + KV 3h/12h cache & stale-while-error fallback)
- Create: `functions/api/contact.ts` (Zod validation, honeypot, Cloudflare Turnstile check, rate-limit header/KV guard, D1/KV lead storage)
- Create: `functions/api/report.ts` (Outdated route/stay report endpoint with Zod + Turnstile)
- Create: `functions/api/workers.test.ts`
- Create: `apps/studio/package.json`
- Create: `apps/studio/sanity.config.ts`
- Create: `apps/studio/schemas/index.ts` (+ entity schema files matching `@64places/schema`)
- Create: `apps/web/src/lib/content/sanity-source.ts`
- Modify: `apps/web/src/lib/content/index.ts` (`getContentSource()` selects `SanityContentSource` when `SANITY_PROJECT_ID` is configured, else `LocalJsonContentSource`)
- Create: `scripts/check-stale-routes.ts`
- Create: `.github/workflows/weekly-maintenance.yml` (stale-route check + broken-link audit + Sanity NDJSON backup export job)
- Test: `apps/web/src/lib/content/sanity-source.test.ts`

**Interfaces:**
- Consumes: `@64places/schema` (`isRouteStale`, `DistrictBundleSchema`, etc.), `ContentSource` interface.
- Produces: Fully tested Cloudflare Workers (`live`, `contact`, `report`), buildable Sanity Studio matching `@64places/schema`, `SanityContentSource` adapter (tested with mocked fetch client), and weekly maintenance workflow.

- [ ] **Step 1: Write failing TDD unit tests in `functions/api/workers.test.ts` and `apps/web/src/lib/content/sanity-source.test.ts`**

Test `/api/live` cache hit, fresh upstream fetch, and stale KV fallback on upstream timeout/500; test `/api/contact` & `/api/report` reject honeypot triggers, missing Turnstile token, and invalid payloads with `400`/`403`; test `SanityContentSource` maps GROQ responses through `DistrictBundleSchema` cleanly.

- [ ] **Step 2: Run tests to verify RED failure**

Run: `pnpm.cmd test`
Expected: FAIL because `functions/api/*` and `sanity-source.ts` do not exist yet.

- [ ] **Step 3: Implement Edge Workers, `SanityContentSource`, `apps/studio/`, `check-stale-routes.ts`, and `weekly-maintenance.yml`**

Ensure `apps/studio` builds cleanly via `pnpm.cmd --filter @64places/studio typecheck` without requiring live Sanity credentials.

- [ ] **Step 4: Run tests, lint, typecheck, format, and build**

Run: `pnpm.cmd test && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd format:check && pnpm.cmd build`
Expected: All unit tests, typechecks, and builds pass.

- [ ] **Step 5: Commit**

```powershell
git add functions apps/studio apps/web scripts .github package.json pnpm-lock.yaml tsconfig.scripts.json
git commit -m "feat(edge,cms): add Cloudflare Edge Workers, Sanity Studio schemas, and maintenance cron"
```

---

### Task 8: Independent QA, E2E, Accessibility & Security Release Gate (Pod 7)

**Files:**
- Create: `apps/web/public/_headers` (Cloudflare Pages strict CSP, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`)
- Create: `playwright.config.ts`
- Create: `tests/e2e/mvp.spec.ts` (landing map click across flagship + preview, BN<->EN slug-preserving switch, Pagefind BN/EN/Banglish search, route cards, `/404`, offline fallback, `@axe-core/playwright` scan with 0 critical/serious violations)
- Modify: `.github/workflows/ci.yml` (add Playwright E2E + axe gate against built `dist/` via `astro preview`)
- Modify: `docs/plans/board.md` (update Phase 1 Task statuses and release evidence)

**Interfaces:**
- Consumes: Built `apps/web/dist/` static site + Pagefind index.
- Produces: Automated E2E + accessibility verification suite, production security headers (`_headers`), and updated CI pipeline.

- [ ] **Step 1: Write Playwright + axe-core E2E suite in `tests/e2e/mvp.spec.ts`**

Cover all 5 Review Focus items end-to-end against `astro preview`:
- Map click from `/en/` -> `/en/districts/sylhet` (flagship) & `/en/districts/tangail` (preview)
- Language toggle from `/en/districts/sylhet` -> `/bn/districts/sylhet`
- Pagefind search matching `"bogurar doi"` (Banglish), `"সিলেট"` (Bangla), and `"Sundarbans"` (English)
- Route cards displaying Dhaka hub, verified date, and zero JS console errors
- `@axe-core/playwright` returning 0 critical/serious accessibility violations on `/en/`, `/bn/`, `/en/districts/sylhet`, and `/en/bangladesh-essentials`.

- [ ] **Step 2: Install Playwright + `@axe-core/playwright` (and Chromium browser binary), create `_headers`, and run E2E**

Run: `pnpm.cmd exec playwright test`
Expected: All Playwright & axe-core tests pass against the built static site.

- [ ] **Step 3: Run complete Phase 1 Verification Gate**

Run: `pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd format:check && pnpm.cmd test && pnpm.cmd validate:seed && pnpm.cmd build && pnpm.cmd check:budget && pnpm.cmd exec playwright test`
Expected: 100% green across lint, typecheck, formatting, Vitest, 64-district seed validation, Astro + Pagefind build, per-route JS budgets, and Playwright + axe-core E2E.

- [ ] **Step 4: Commit**

```powershell
git add apps/web/public/_headers playwright.config.ts tests .github docs/plans/board.md package.json pnpm-lock.yaml
git commit -m "test(e2e,sec): add Playwright/axe E2E gate, CSP _headers, and Phase 1 CI integration"
```
