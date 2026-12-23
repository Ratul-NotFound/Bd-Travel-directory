# 64 Places — Phase 0: Foundation, Contracts & Design System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Initialize the `64-places` git repository and pnpm monorepo with shared Zod domain schemas (`packages/schema`), a decoupled `LocalJsonContentSource` adapter (`apps/web/src/lib/content/`), initial validated seed fixtures (`data/seed/`), the Delta Editorial design system & UI kit in Astro (`apps/web`), editorial verification templates (`docs/content/`), and automated CI checks.

**Architecture:** Contract-first monorepo where `packages/schema` defines the single source of truth for all 10 domain entities and validation rules, consumed both by `LocalJsonContentSource` (for offline-first dev/CI) and `apps/web` (Astro static SSG + Tailwind + CSS custom properties). No live Sanity CMS or Cloudflare account credentials are required in Phase 0.

**Tech Stack:** Git, Node.js 20, pnpm 12, TypeScript 5, Zod, Vitest, Astro 5, Tailwind CSS, ESLint, Prettier, GitHub Actions.

**Spec:** `docs/specs/2026-12-24-64-places-design.md` (v1.1) and corporate pod map `docs/plans/2026-12-24-64-places-implementation-plan.md` (v1.1).

## Global Constraints

- Bilingual `{ en: string, bn: string }` required on all user-facing text fields; whitespace-only strings are invalid.
- Coordinates must fall within Bangladesh bounds: `lat` in `[20.5, 26.7]` and `lng` in `[88.0, 92.7]`.
- Every `Route` requires at least 1 `RouteLeg`, a valid ISO-8601 `lastVerified` date, and `min <= max` for `durationMin` and `fareBdt`.
- Every `MediaAsset` requires localized `alt` text, `credit`, and an explicit `license` (`own | permissioned | cc-by | cc-by-sa | cc0`).
- Every `Promotion` requires a non-empty `disclosureLabel` (`Sponsored` / `প্রচারিত`) and `startsAt < endsAt`.
- Performance & motion constraints: animate exclusively `transform` and `opacity` (and CSS Grid `0fr -> 1fr` for accordions), honor `@media (prefers-reduced-motion: reduce)`, JS per page `<= 150 KB` gzipped, `CLS <= 0.10`, `>= 44x44px` interactive touch targets.
- Windows dev note: in PowerShell local verification use `pnpm.cmd`; in GitHub Actions Linux workflows use `pnpm`.

## Review Focus

1. **Swapped or out-of-bounds coordinates:** Entering `lat: 91.86, lng: 24.89` (swapped Sylhet coords) or points outside Bangladesh must fail Zod validation with a clear field error (`packages/schema` — Task 2).
2. **Whitespace-only bilingual strings & invalid numeric ranges:** `{ en: "   ", bn: "সিলেট" }` or `totalFareBdt: { min: 1200, max: 800 }` must be rejected by Zod, not silently accepted (`packages/schema` — Task 2).
3. **Missing or stale route verification / empty legs:** A `Route` with `legs: []`, invalid `lastVerified` date, or `lastVerified` older than 12 months in strict publish validation must be flagged accurately (`packages/schema` — Task 2).
4. **Non-existent slug or invalid seed JSON:** `LocalJsonContentSource.getDistrictBySlug("atlantis")` must return `null` cleanly rather than throwing, while malformed seed files must fail loudly in `validateSeedData()` (`LocalJsonContentSource` — Task 3).
5. **Missing dark-mode tokens or reduced-motion override:** Both `:root` (light) and `[data-theme="dark"]` must define the full semantic token set, and `@media (prefers-reduced-motion: reduce)` must neutralize motion classes (`apps/web` Design System — Task 4).

---

### Task 1: Monorepo Scaffold & Tooling (Pod 2 — Principal Architect & DevOps)

**Files:**
- Create: `.gitignore`
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `eslint.config.mjs`
- Create: `.prettierrc.json`
- Create: `vitest.config.ts`
- Create: `packages/config/package.json`
- Create: `packages/config/tsconfig.json`
- Create: `packages/config/src/index.ts`

**Interfaces:**
- Consumes: Approved repository layout in Spec §2.2.
- Produces: Root workspace scripts (`lint`, `typecheck`, `test`, `format:check`), shared `tsconfig.base.json`, ESLint + Prettier configs, and `packages/config` workspace package.

- [ ] **Step 1: Initialize Git repository and create workspace configuration files**

Initialize `git init -b main` in `d:\Projects\64 places`. Create `.gitignore` (ignoring `node_modules`, `dist`, `.astro`, `.superpowers`, `.env*`, `coverage`, `*.log`), `pnpm-workspace.yaml` (`packages/*`, `apps/*`), `package.json` (private monorepo with `pnpm@12.10.1` packageManager field and scripts: `lint`, `typecheck`, `test`, `build`, `validate:seed`, `format:check`), `tsconfig.base.json` (strict TS, ES2022, NodeNext/Bundler compatible), `.prettierrc.json`, `eslint.config.mjs` (flat config with `@typescript-eslint`), `vitest.config.ts`, and `packages/config` exporting shared site constants (`BRAND_NAME = "64 Places"`, `SUPPORTED_LOCALES = ["en", "bn"] as const`).

- [ ] **Step 2: Write smoke test for `packages/config` constants**

Create `packages/config/src/index.test.ts` asserting `SUPPORTED_LOCALES` equals `["en", "bn"]`, `DEFAULT_LOCALE` is `"en"`, and `BANGLADESH_BOUNDS` equals `{ minLat: 20.5, maxLat: 26.7, minLng: 88.0, maxLng: 92.7 }`.

- [ ] **Step 3: Install workspace dev dependencies and run verification**

Run:
`pnpm.cmd install`
`pnpm.cmd test`
`pnpm.cmd lint`
`pnpm.cmd typecheck`
Expected: All commands exit 0 with `packages/config` smoke test passing.

- [ ] **Step 4: Commit specs, plans, and monorepo scaffold**

```powershell
git add .gitignore package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json eslint.config.mjs .prettierrc.json vitest.config.ts packages/config docs/
git commit -m "chore: initialize monorepo scaffold and lock workspace config"
```

---

### Task 2: Shared Domain Schemas & Publish Validators (Pod 2 — Principal Architect)

**Files:**
- Create: `packages/schema/package.json`
- Create: `packages/schema/tsconfig.json`
- Create: `packages/schema/src/common.ts`
- Create: `packages/schema/src/entities.ts`
- Create: `packages/schema/src/validators.ts`
- Create: `packages/schema/src/index.ts`
- Test: `packages/schema/src/schema.test.ts`

**Interfaces:**
- Consumes: `BANGLADESH_BOUNDS` and `SUPPORTED_LOCALES` from `@64places/config`.
- Produces:
  - Zod schemas & inferred TS types: `LocalizedTextSchema`, `CoordinatesSchema`, `MediaAssetSchema`, `ForeignVisitorInfoSchema`, `RouteLegSchema`, `RouteSchema`, `DistrictSchema`, `PlaceSchema`, `FoodSchema`, `ProductSchema`, `StaySchema`, `PromotionSchema`, `DistrictBundleSchema`.
  - Functions: `parseDistrictBundle(input: unknown): DistrictBundle`, `isRouteStale(lastVerifiedIso: string, referenceDate?: Date, maxDays?: number): boolean`, `validatePublishableDistrict(bundle: DistrictBundle, referenceDate?: Date): { valid: boolean; errors: string[] }`.

- [ ] **Step 1: Write the failing unit tests in `packages/schema/src/schema.test.ts`**

Write tests covering:
- `test_rejects_whitespace_only_localized_text`: `{ en: "   ", bn: "সিলেট" }` fails `LocalizedTextSchema`.
- `test_rejects_swapped_or_out_of_bounds_coordinates`: `{ lat: 91.86, lng: 24.89 }` fails `CoordinatesSchema` with coordinate bounds message.
- `test_rejects_invalid_route_fare_range_and_empty_legs`: `RouteSchema` rejects `legs: []` and rejects `totalFareBdt: { min: 1500, max: 900 }`.
- `test_detects_stale_route_over_90_days_and_blocks_publish_over_12_months`: `isRouteStale("2026-01-01", new Date("2026-12-24"), 90)` returns `true`; `validatePublishableDistrict` returns `{ valid: false }` when a route is older than 365 days or a flagship district has zero places/routes.
- `test_validates_promotion_requires_disclosure_and_valid_date_window`: `PromotionSchema` rejects empty `disclosureLabel` or `startsAt >= endsAt`.
- `test_accepts_minimal_preview_district_without_full_routes`: `DistrictSchema` with `tier: "preview"` parses with `knownFor` and `distanceFromDhakaKm`, while `tier: "flagship"` enforces richer content in `validatePublishableDistrict`.

- [ ] **Step 2: Run Vitest to verify tests fail before implementation**

Run: `pnpm.cmd --filter @64places/schema test`
Expected: FAIL because `packages/schema/src/*` modules do not exist yet.

- [ ] **Step 3: Implement Zod schemas and validators in `packages/schema/src/`**

Split cleanly across `common.ts` (primitives, `LocalizedTextSchema`, `CoordinatesSchema`, `MediaAssetSchema`, `NumericRangeSchema`, `DivisionSchema`), `entities.ts` (all domain entities matching Spec §3 + `searchAliases`), `validators.ts` (`isRouteStale`, `validatePublishableDistrict`, `parseDistrictBundle`), and `index.ts` re-exports.

- [ ] **Step 4: Run tests, typecheck, and lint**

Run: `pnpm.cmd --filter @64places/schema test && pnpm.cmd lint && pnpm.cmd typecheck`
Expected: All schema unit tests pass; 0 lint or TS errors.

- [ ] **Step 5: Commit**

```powershell
git add packages/schema pnpm-lock.yaml
git commit -m "feat(schema): add zod domain contracts and publish validators"
```

---

### Task 3: ContentSource Adapter & Seed Fixtures (Pod 5 — CMS, Data & Edge Engineer)

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/src/lib/content/types.ts`
- Create: `apps/web/src/lib/content/local-source.ts`
- Create: `apps/web/src/lib/content/index.ts`
- Create: `data/seed/districts/sylhet.json`
- Create: `data/seed/districts/coxs-bazar.preview.json`
- Create: `data/seed/districts/bogura.preview.json`
- Create: `scripts/validate-seed.ts`
- Test: `apps/web/src/lib/content/local-source.test.ts`

**Interfaces:**
- Consumes: `District`, `DistrictBundle`, `parseDistrictBundle`, `validatePublishableDistrict` from `@64places/schema`.
- Produces:
  - `ContentSource` interface (`listDistricts(filter?: { division?: Division; tier?: "flagship" | "preview" }): Promise<District[]>`, `getDistrictBundle(slug: string): Promise<DistrictBundle | null>`, `listAllPlaces(): Promise<Place[]>`, `listAllFoods(): Promise<Food[]>`, `listAllProducts(): Promise<Product[]>`).
  - `LocalJsonContentSource` class reading & validating JSON files in `data/seed/districts/`.
  - `getContentSource(): ContentSource` factory in `apps/web/src/lib/content/index.ts`.
  - Root `pnpm.cmd validate:seed` script verifying every JSON file in `data/seed/districts/`.

- [ ] **Step 1: Write the failing tests in `apps/web/src/lib/content/local-source.test.ts`**

Write tests asserting:
- `test_lists_seeded_districts_and_filters_by_division_and_tier`: returns Sylhet (`flagship`), Cox's Bazar (`preview`), and Bogura (`preview`), and filtering `{ division: "sylhet", tier: "flagship" }` returns only Sylhet.
- `test_returns_full_bundle_for_sylhet_and_null_for_unknown_slug`: `getDistrictBundle("sylhet")` returns validated places, foods, products, multi-leg/direct routes, and stays; `getDistrictBundle("atlantis")` returns `null`.
- `test_throws_explicit_error_on_malformed_seed_file`: passing an invalid directory or malformed JSON object throws a descriptive Zod/validation error rather than failing silently.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm.cmd --filter @64places/web test`
Expected: FAIL because `local-source.ts` does not exist yet.

- [ ] **Step 3: Create realistic initial seed fixtures & implement `LocalJsonContentSource`**

Author `data/seed/districts/sylhet.json` (1 complete flagship fixture with bilingual BN/EN copy, multi-leg/bus/train/air routes with Dhaka hubs Kamalapur/Gabtoli/HSIA, foods like Satkora & 7-Layer Tea, places like Ratargul & Jaflong, `ForeignVisitorInfo`, `searchAliases`), plus `coxs-bazar.preview.json` and `bogura.preview.json`. Implement `ContentSource` interface, `LocalJsonContentSource`, `getContentSource()`, and `scripts/validate-seed.ts`.

- [ ] **Step 4: Run tests and seed validation**

Run: `pnpm.cmd --filter @64places/web test && pnpm.cmd validate:seed && pnpm.cmd lint && pnpm.cmd typecheck`
Expected: All tests pass and `validate:seed` reports 3/3 seed files valid.

- [ ] **Step 5: Commit**

```powershell
git add apps/web/package.json apps/web/tsconfig.json apps/web/src/lib/content data/seed scripts/validate-seed.ts package.json pnpm-lock.yaml
git commit -m "feat(content): add ContentSource adapter, LocalJsonContentSource, and seed validator"
```

---

### Task 4: Astro Site Shell, Design Tokens & UI Kit (Pod 3 + Pod 4 — Design & Frontend)

**Files:**
- Create: `apps/web/astro.config.mjs`
- Create: `apps/web/tailwind.config.mjs`
- Create: `apps/web/src/styles/tokens.css`
- Create: `apps/web/src/styles/global.css`
- Create: `apps/web/src/layouts/BaseLayout.astro`
- Create: `apps/web/src/components/ui/Badge.astro`
- Create: `apps/web/src/components/ui/DisclosureBadge.astro`
- Create: `apps/web/src/components/ui/Button.astro`
- Create: `apps/web/src/components/ui/Card.astro`
- Create: `apps/web/src/pages/[lang]/styleguide.astro`
- Create: `apps/web/src/pages/index.astro`
- Test: `apps/web/src/styles/tokens.test.ts`

**Interfaces:**
- Consumes: `SUPPORTED_LOCALES` from `@64places/config`, `getContentSource` from `apps/web/src/lib/content`.
- Produces: Delta Editorial CSS tokens (light + dark HSL variables, spacing, typography, GPU motion classes + `prefers-reduced-motion`), Tailwind config bound to CSS tokens, `BaseLayout.astro` (with `lang` attribute, theme toggle hook, skip-to-content link, `hreflang`), reusable UI kit components (`Badge`, `DisclosureBadge`, `Button`, `Card`), and live `/en/styleguide` + `/bn/styleguide` verification pages.

- [ ] **Step 1: Write failing tests for token completeness & Astro static build output**

Create `apps/web/src/styles/tokens.test.ts` reading `tokens.css` and `global.css` to assert:
- Light (`:root`) and Dark (`[data-theme="dark"]`) blocks both define `--bg-app`, `--bg-card`, `--text-primary`, `--text-secondary`, `--accent-river`, `--accent-paddy`, `--accent-terracotta`, `--accent-brass`, `--border-subtle`.
- `global.css` includes `@media (prefers-reduced-motion: reduce)` and enforces `>= 44px` minimum touch target utility.

- [ ] **Step 2: Run unit test to verify it fails**

Run: `pnpm.cmd --filter @64places/web test`
Expected: FAIL because `tokens.css` and `global.css` do not exist yet.

- [ ] **Step 3: Configure Astro + Tailwind and implement Design Tokens, UI Kit, BaseLayout, and Styleguide**

Set up `astro.config.mjs` (static output), `tailwind.config.mjs`, `tokens.css` (Delta Editorial HSL palette), `global.css` (fluid typography for Bangla + Latin, compositor-only reveal transitions, `prefers-reduced-motion`, `prefers-reduced-transparency` fallback), `BaseLayout.astro`, UI kit components (`Badge`, `DisclosureBadge`, `Button`, `Card`), and `/[lang]/styleguide.astro` rendering sample Bangla & English cards from `LocalJsonContentSource`.

- [ ] **Step 4: Run tests and production Astro build**

Run: `pnpm.cmd --filter @64places/web test && pnpm.cmd --filter @64places/web build && pnpm.cmd lint && pnpm.cmd typecheck`
Expected: Tests pass and Astro builds static HTML for `/en/styleguide`, `/bn/styleguide`, and `/`.

- [ ] **Step 5: Commit**

```powershell
git add apps/web pnpm-lock.yaml
git commit -m "feat(ui): scaffold Astro site, Delta Editorial design tokens, and UI kit"
```

---

### Task 5: CI Pipeline & Editorial Verification Docs (Pod 2 + Pod 6 — DevOps & Editorial)

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `scripts/check-bundle-budget.ts`
- Create: `docs/content/style-guide.md`
- Create: `docs/content/source-log-template.md`
- Create: `docs/content/foreign-permit-checklist.md`
- Create: `docs/content/image-license-register.md`
- Create: `docs/plans/board.md`
- Test: `scripts/check-bundle-budget.test.ts`

**Interfaces:**
- Consumes: Monorepo scripts (`lint`, `typecheck`, `test`, `validate:seed`, `build`) and Spec §1.2 JS bundle budget (`<= 150 KB` gzipped per non-map route).
- Produces: Automated GitHub Actions CI workflow, bundle-size budget checker with unit tests, editorial SOP documents for Wave 1 (10 Flagships + 54 Previews), and live corporate Pod Task Board (`docs/plans/board.md`).

- [ ] **Step 1: Write failing unit test for `check-bundle-budget.ts`**

Create `scripts/check-bundle-budget.test.ts` testing `evaluatePageJsBudget(files: { path: string; gzipBytes: number }[], maxBytes: number)` passes when under `150 * 1024` bytes and fails with offending file paths when exceeded.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm.cmd test`
Expected: FAIL because `scripts/check-bundle-budget.ts` does not exist yet.

- [ ] **Step 3: Implement `check-bundle-budget.ts`, `.github/workflows/ci.yml`, `docs/content/*`, and `docs/plans/board.md`**

Implement `check-bundle-budget.ts` (walks `apps/web/dist/_astro/*.js`, computes gzipped byte size, checks against `150 * 1024` limit) and add `"check:budget"` script in root `package.json`. Create `.github/workflows/ci.yml` running `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm validate:seed`, `pnpm --filter @64places/web build`, `pnpm check:budget`, and `pnpm audit --audit-level=high`. Create editorial docs (`style-guide.md`, `source-log-template.md`, `foreign-permit-checklist.md`, `image-license-register.md`) and `docs/plans/board.md`.

- [ ] **Step 4: Run full local Phase 0 verification suite**

Run: `pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd test && pnpm.cmd validate:seed && pnpm.cmd --filter @64places/web build && pnpm.cmd check:budget`
Expected: Every check passes cleanly with 0 errors and JS bundle size well under 150 KB gz.

- [ ] **Step 5: Commit**

```powershell
git add .github scripts docs package.json
git commit -m "chore(ci): add CI workflow, bundle budget check, editorial SOPs, and task board"
```
