# 64 Places Production UI/UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform `64 Places` from placeholder SVGs and unbundled system fonts into a production-ready Cinematic National Tourism platform (Visit Norway / Visit Iceland / Condé Nast quality) with real bundled `.woff2` typography, 19 photorealistic local `.webp` images, transparent-to-glass header, full-bleed photographic hero with search bar, warm-canvas interactive map, and photo-first destination/food/heritage layouts.

**Architecture:** Install `@fontsource` variable/weight font packages locally in `apps/web` (keeping `font-src 'self'` strict CSP intact), generate 19 cohesive golden-hour/documentary photographs via `image-generator`, optimize them to `< 350 KB` `.webp` assets under `apps/web/public/images/photos/`, bind them in Flagship seed JSONs + `validate-seed.ts`, and rebuild `tokens.css`, `SiteHeader`, `HeroSection`, `BangladeshMap`, `SpotlightRails`, `[lang]/index.astro`, and `SiteFooter`.

**Tech Stack:** Astro 5.18, Tailwind CSS 3.4, TypeScript, `@fontsource-variable/fraunces`, `@fontsource-variable/plus-jakarta-sans`, `@fontsource/hind-siliguri`, `sharp` (for PNG→WebP resize/compression), Vitest, Playwright + `@axe-core/playwright`.

**Spec:** `C:\Users\USER\.gemini\antigravity\brain\8b3bbc32-fab4-4d4a-b62e-f03b06ee2075\production-ui-redesign-spec.md`

## Global Constraints

- Preserve `tokens.test.ts` CSS contract (`:root`, `[data-theme="dark"]`, `.touch-target >= 44px`, `.reveal`, `.interactive-lift`, `.accordion-panel`, `[hidden] { display: none !important; }` after `@tailwind utilities;`).
- Preserve `tests/e2e/mvp.spec.ts` selectors (`svg a[data-district-slug="sylhet"]`, `svg a[data-district-slug="tangail"]`, `header a[hreflang="bn"]`, `header a[hreflang="en"]`, `[data-food-flip-btn]`).
- Keep JS per-route budgets (`<= 150 KB` gz standard, `<= 250 KB` gz interactive) and strict `_headers` CSP (`100%` SHA-256 hash match, zero external CDNs).
- Zero horizontal overflow at `1280×800` and `816×770` viewports; `0` critical/serious `@axe-core/playwright` violations.

## Review Focus

- Transparent header on `/[lang]/` must preserve `>= 4.5:1` contrast both over hero photography (`y = 0`) and scrolled on frosted glass (`y > 120px`), plus on standard inner pages (`/en/districts/`, `/en/search/`).
- Hero search form must navigate to `localizedPath(lang, "/search")?q=...` cleanly and preserve bilingual `en`/`bn` labels.
- Generated `.webp` assets must render without distortion, broken paths, or exceeding `400 KB` per file in `validate-seed.ts`.
- Interactive division filters (`#interactive-map`), regional dispatches, and food `"Where to try"` drawers must maintain full keyboard/ARIA state synchronization.
- Dark mode (`[data-theme="dark"]`) must adapt warm alabaster/sand sections to deep charcoal slate `#0F1418` / `#171E24` without invisible dark text.

---

### Task 1: Bundle Self-Hosted Typography & Update Warm Tourism Design Tokens

**Files:**

- Modify: `apps/web/package.json`
- Modify: `apps/web/src/styles/tokens.css`
- Modify: `apps/web/src/styles/global.css`
- Modify: `apps/web/src/layouts/BaseLayout.astro`
- Test: `apps/web/src/styles/tokens.test.ts`

- [ ] Install `@fontsource-variable/fraunces`, `@fontsource-variable/plus-jakarta-sans`, and `@fontsource/hind-siliguri` in `@64places/web`.
- [ ] Import font CSS in `BaseLayout.astro` (plus `data-hero-page` body/header hook for transparent overlay on home).
- [ ] Update `tokens.css` to Warm Alabaster `#FAF8F5`, Soft Sand `#F1EDE6`, Deep Slate `#14191D`, River Emerald `#0E5A58`, Terracotta `#C4552D`, and matching `[data-theme="dark"]` `#0F1418` / `#171E24` surfaces + exact `@fontsource` font-family names (`"Fraunces Variable"`, `"Plus Jakarta Sans Variable"`, `"Hind Siliguri"`).
- [ ] Update `global.css` to support subtle smooth scroll glass header state and remove fake graph-paper `.paper-grid` dependency from hero.
- [ ] Run `pnpm.cmd --filter @64places/web test` to confirm `tokens.test.ts` passes.

---

### Task 2: Generate 19 Photorealistic Bangladesh Travel Photographs & Optimize to WebP

**Files:**

- Create: `apps/web/public/images/photos/*.webp` (10 flagship hero photos + 6 food photos + 3 GI craft photos)
- Modify: `data/seed/districts/{dhaka,sylhet,coxs-bazar,bandarban,khulna,bagerhat,bogura,naogaon,patuakhali,rangamati}.json`
- Modify: `scripts/validate-seed.ts` (add `MAX_RASTER_BYTES = 409_600` check for `.webp/.jpg/.png`)

- [ ] Generate all 19 photorealistic images in parallel batches using `image-generator` (cohesive natural golden-hour documentary travel photography, zero text overlays).
- [ ] Convert and resize generated images to crisp optimized `.webp` files (`1280×720` for 16:9 district heroes, `960×720` for 4:3 foods/crafts) under `apps/web/public/images/photos/`.
- [ ] Update the 10 Flagship seed JSONs (`heroMedia`, key `foods[].media`, key `products[].media`, and UNESCO `places[].media`) to reference `/images/photos/*.webp`.
- [ ] Run `pnpm.cmd validate:seed` and `pnpm.cmd test` (`validate-seed.test.ts`) to confirm 64/64 districts and all `.webp` files pass.

---

### Task 3: Redesign Header (`SiteHeader.astro`) & Footer (`SiteFooter.astro`)

**Files:**

- Modify: `apps/web/src/components/layout/SiteHeader.astro`
- Modify: `apps/web/src/components/layout/SiteFooter.astro`
- Modify: `apps/web/src/layouts/BaseLayout.astro` (pass `overlayHeader` prop on `/[lang]/`)

- [ ] Rebuild `SiteHeader.astro` with clean tourism wordmark `64 Places`, concise nav (`Districts`, `Food`, `Heritage`, `Essentials`, `Plan`), clean utility bar (`Search`, `বাংলা / EN` `a[hreflang]`, Theme toggle), and `overlay` mode over the hero (`transparent` with top gradient scrim at `y = 0`, smoothly transitioning to frosted white glass on scroll via lightweight `IntersectionObserver` or scroll listener).
- [ ] Rebuild `SiteFooter.astro` in deep slate (`#11181C`) with 4 balanced tourism columns (`Brand & Mission`, `Explore`, `Plan & Trust`, `Emergency 999`).
- [ ] Keep `SiteHeader` script hashes clean or sync `_headers` via `check:csp`.

---

### Task 4: Rebuild Full-Bleed Photographic Hero with Integrated Traveler Search (`HeroSection.astro`)

**Files:**

- Modify: `apps/web/src/components/story/HeroSection.astro`

- [ ] Replace mock-magazine typography/grid with a `min-h-[88dvh]` full-bleed photographic hero stage showing real `.webp` scenery (`Sylhet`, `Cox's Bazar`, `Bandarban`, `Khulna`, `Bagerhat`) with smooth bottom/left contrast vignette.
- [ ] Add integrated **Floating Traveler Search Pill Bar** (`<form action={localizedPath(lang, "/search")} method="get">` with `name="q"`) + 4 quick destination chips (`Sylhet`, `Cox's Bazar`, `Sundarbans`, `Kacchi Biryani`).
- [ ] Place 5 tactile rounded photographic thumbnail switchers (`rounded-xl`) on the bottom-right so users can switch the full-bleed hero backdrop and open that district guide directly.

---

### Task 5: Rebuild Warm Tactile Interactive Atlas (`BangladeshMap.astro`) & Photo-First Storytelling (`SpotlightRails.astro`, `[lang]/index.astro`)

**Files:**

- Modify: `apps/web/src/components/map/BangladeshMap.astro`
- Modify: `apps/web/src/components/story/SpotlightRails.astro`
- Modify: `apps/web/src/pages/[lang]/index.astro`

- [ ] Convert `BangladeshMap.astro` from dark radar chrome to a warm sand canvas (`#F1EDE6` light / `#141B20` dark), soft natural division colors, crisp river strokes, photo-rich `rounded-2xl` Destination Preview Card (`rounded-2xl bg-card shadow-lg`) on the right, and clean expandable 64-district directory below. Preserve all 64 `svg a[data-district-slug]` polygons and zoom clamp logic.
- [ ] Rebuild `SpotlightRails.astro`:
  - **Top 10 Flagship Guides:** 2 wide `16:10` feature photo tiles + 8 clean `4:5` portrait/photo-overlay cards (no numbered hairline rows!).
  - **What to Eat:** Clean horizontal `rounded-2xl` culinary cards with `.webp` food photography, price pill, and `[data-food-flip-btn]` `"Where to try"` drawer.
  - **UNESCO & GI Crafts:** Clean photo-first split showcase for Bangladesh's 3 UNESCO sites + refined horizontal GI craft cards.
- [ ] Rebuild `apps/web/src/pages/[lang]/index.astro` bottom section with a clean 4-item traveler confidence strip (icon + 1-line benefit, zero boxed grid) and a rounded photographic departure banner (`Plan Your Bangladesh Route`) linking to `/plan` and `/bangladesh-essentials`.

---

### Task 6: Full Verification, CSP Sync & Live Visual Browser QA

**Files:**

- Modify: `apps/web/public/_headers` (if inline script hashes rotate)

- [ ] Run `pnpm.cmd format`, `pnpm.cmd lint`, `pnpm.cmd typecheck`, `pnpm.cmd test`, `pnpm.cmd validate:seed`, `pnpm.cmd build`.
- [ ] Sync any updated inline script SHA-256 hashes in `apps/web/public/_headers` and verify `pnpm.cmd check:budget` and `pnpm.cmd check:csp` (`0` errors).
- [ ] Run `pnpm.cmd test:e2e` (`14/14` Playwright + `@axe-core/playwright` tests passing).
- [ ] Commit changes, restart `astro preview` on `http://127.0.0.1:4321/`, verify live EN & BN pages in the browser at `1280×800` and `816×770`, and visually inspect screenshots via `read_file`.
