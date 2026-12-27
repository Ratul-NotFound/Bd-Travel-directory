# 64 Places — Corporate Pod Task Board

Live coordination board owned by **Pod 1 (Program Manager / Orchestrator)** per `docs/plans/2026-12-24-64-places-implementation-plan.md` (v1.1).

---

## 1. Pod Ownership Matrix

| Pod       | Role                                   | Exclusive File Ownership                                                                                                        | Gate              |
| --------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| **Pod 1** | Program Manager & Orchestrator         | `docs/plans/board.md`, sequencing, integration, Owner escalations                                                               | Main Orchestrator |
| **Pod 2** | Principal Architect & DevOps           | Root monorepo config, `packages/config`, `packages/schema`, `.github/workflows/`, `scripts/` (CI/budget/backups)                | Pod 7             |
| **Pod 3** | Design & Motion Director               | `apps/web/src/styles/`, `apps/web/src/components/ui/`, SVG map art, motion primitives                                           | Pod 7             |
| **Pod 4** | Frontend & SEO Engineer                | `apps/web/src/pages/`, `apps/web/src/components/{story,map,route,promo,heritage}/`, `apps/web/src/islands/`, Pagefind, PWA, SEO | Pod 7             |
| **Pod 5** | CMS, Data & Edge Engineer              | `apps/studio/`, `apps/web/src/lib/content/`, `functions/`, `scripts/validate-seed.ts`                                           | Pod 7             |
| **Pod 6** | Editorial & Cultural Research          | `data/seed/`, `docs/content/`                                                                                                   | Pod 7 + Owner     |
| **Pod 7** | Independent QA, Security & Review Gate | `tests/` (Playwright, axe-core, Lighthouse CI, security/CSP audits), release gate sign-off                                      | Independent       |

---

## 2. Phase 0 — Foundation & Contracts (Milestone M0 / Wave A)

| Task    | Pod           | Deliverable                                                                                                                   | Status | Commit / Evidence                           |
| ------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------- |
| **0.1** | Pod 1 + Owner | Spec v1.1 & Implementation Plan v1.1 baseline approved                                                                        | `DONE` | `docs/specs/2026-12-24-64-places-design.md` |
| **0.2** | Pod 2         | Monorepo scaffold (`pnpm`, TypeScript, ESLint, Prettier, Vitest, `@64places/config`)                                          | `DONE` | `506cf50`                                   |
| **0.3** | Pod 2         | `@64places/schema` Zod domain contracts + publish validators                                                                  | `DONE` | `d1d6738`                                   |
| **0.4** | Pod 5         | `ContentSource` + `LocalJsonContentSource` + Sylhet flagship & 2 preview seeds + `validate:seed`                              | `DONE` | `a8f875c`                                   |
| **0.5** | Pod 3 + 4     | Astro shell, Delta Editorial `tokens.css` (light/dark), `global.css`, `BaseLayout`, UI kit, `/[lang]/styleguide`              | `DONE` | `6c81631`, `aa0ba8d`                        |
| **0.6** | Pod 2         | `.github/workflows/ci.yml` + `scripts/check-bundle-budget.ts` (`<= 150 KB` gz) + unit tests                                   | `DONE` | `a00f14c`, `a385725`                        |
| **0.7** | Pod 6         | `docs/content/` SOPs (`style-guide.md`, `source-log-template.md`, `foreign-permit-checklist.md`, `image-license-register.md`) | `DONE` | `a00f14c`, `a385725`                        |
| **0.8** | Pod 2 + 3 + 6 | Phase 0 final hardening pass (schema security/contracts, accordion a11y, DisclosureBadge/Bangla duration, SOP & CI alignment) | `DONE` | Final review fix wave                       |

---

## 3. Phase 1 — MVP Launch Queue (Milestone M1)

### Wave B (Parallel Pods in Isolated Worktrees)

| Task    | Pod       | Deliverable                                                                                                                                   | Status | Commit / Evidence    |
| ------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------------------- |
| **1.1** | Pod 5     | Sanity Studio schemas + RBAC + `SanityContentSource`                                                                                          | `DONE` | `52f78e1`, `d686ef7` |
| **1.2** | Pod 5     | Cloudflare Edge Workers (`/api/live`, `/api/contact`, `/api/report`) via TDD                                                                  | `DONE` | `52f78e1`, `d686ef7` |
| **1.3** | Pod 4     | Wire `@astrojs/check` + `eslint-plugin-astro`, then path i18n (`/en/`, `/bn/`), `hreflang`, language switcher, nav/footer, `/404`, `/offline` | `DONE` | `0d544ec`            |
| **1.4** | Pod 3 + 4 | Landing page: hero + interactive 64-district SVG Bangladesh map + spotlight rails                                                             | `DONE` | `4fb4522`, `04952ea` |
| **1.5** | Pod 4     | Flagship story-scroll district page + preview mini-page + permit callout + empty-safe promo slots                                             | `DONE` | `ecb4ee1`, `d2a53fa` |
| **1.6** | Pod 6     | Wave 1 content: 10 Flagships + 54 Previews (`data/seed/`) + `docs/content/sources/` + license audit                                           | `DONE` | `5337e3b`            |

### Wave C & Wave D (Integration, Ops & Release Gate)

| Task     | Pod       | Deliverable                                                                                                                                         | Status            | Commit / Evidence                                                                                                                                     |
| -------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1.7**  | Pod 4     | Multi-Leg Route Engine ("Easiest Way", hubs, seasonal badges, `lastVerified`)                                                                       | `DONE`            | `ecb4ee1`, `d2a53fa`                                                                                                                                  |
| **1.8**  | Pod 4     | Discovery hubs (`/districts`, `/places/[slug]`, `/food/[slug]`, `/products/[slug]`, `/heritage`, `/gi-products`, `/bangladesh-essentials`, `/plan`) | `DONE`            | `a6e2422`, `60960c6`                                                                                                                                  |
| **1.9**  | Pod 4     | Pagefind static search (EN + BN + Banglish) + PWA offline caching                                                                                   | `DONE`            | `f3051b6`, `48b41bc`                                                                                                                                  |
| **1.10** | Pod 4     | JSON-LD Schema.org, localized sitemaps, OpenGraph cards                                                                                             | `DONE`            | `f3051b6`, `48b41bc`, final fix wave (OG/Twitter meta tags; `/styleguide` excluded & `noindex`)                                                       |
| **1.11** | Pod 2 + 5 | Cloudflare R2 media cache, debounced CMS webhook, weekly backup & stale-route/link-audit crons                                                      | `PARTIAL`         | `52f78e1`, `d686ef7` (`weekly-maintenance.yml` & `check-stale-routes.ts` landed; R2 media mirroring & debounced Sanity webhook await Ops credentials) |
| **1.12** | Pod 7     | Security & HTTP headers audit (`apps/web/public/_headers` strict CSP w/ SHA-256 hashes, HSTS, WAF/Turnstile hooks)                                  | `DONE`            | Task 8 (`_headers` + `search.astro` eval removal; Node 22+ blocking audit remains post-MVP)                                                           |
| **1.13** | Pod 7 + 1 | Full Release QA Gate (Playwright matrix, `@axe-core/playwright`, CI integration, Lighthouse CI, independent code review, Owner sign-off)            | `READY_FOR_MERGE` | Task 8 + final fix wave (Playwright + axe-core + CSP/budget/CI gate verified; Lighthouse CI & Owner editorial approval remain deployment gates)       |

> **Phase 1 Toolchain Note (Pod 2 / Pod 4 / Pod 7):** `@astrojs/check` + `eslint-plugin-astro` are wired (Task 1.3), and Playwright + `@axe-core/playwright` run in CI against built `apps/web/dist/` (Task 1.13). Additionally, `astro@7.x` (`>=7.2.8`) and `vitest@5.x` require Node.js 22+ (`>=22.23.4` / `^22.12 || >=24`). CI continues running `pnpm audit --audit-level=high` in a non-blocking `security-audit` job until runtime is upgraded to Node 22+ to unlock patched Astro 7 / Vitest 5 and enforce blocking audits.

---

## 4. Phase 0 Exit Criteria Checklist

- [x] Monorepo tooling (`eslint`, `prettier`, `typescript`, `vitest`, `pnpm` workspaces) operational
- [x] `@64places/schema` Zod contracts & publish validators passing unit tests
- [x] `LocalJsonContentSource` & `pnpm validate:seed` passing for initial fixtures
- [x] Astro static build & Delta Editorial light/dark tokens + UI kit verified
- [x] GitHub Actions CI workflow & `<= 150 KB` gzipped JS bundle budget check passing
- [x] Editorial SOPs (`docs/content/*`) & Pod Task Board (`docs/plans/board.md`) published
- [x] Phase 0 final hardening pass completed (schema hardening, accordion a11y, DisclosureBadge/styleguide fixes, SOP & CI sync)

---

## 5. Phase 2 — 64-Zilla Intelligent Directory Expansion (`Z-01..Z-64`)

| Sprint      | Scope                               | Deliverable                                                                                                                           | Status | Commit / Evidence |
| ----------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------- |
| **Phase A** | Schema v2 + Auditor                 | Expanded District/Place/Food/Restaurant/Stay/Transport/Story/Heritage/Event contracts, Sanity parity, 0-100 `audit:completeness` gate | `DONE` | `51f41a6`         |
| **Phase B** | Intelligence & UI v2                | `apps/web/src/lib/intelligence.ts`, `/[lang]/discover`, `/[lang]/plan`, directory index API, CSP hashes, UI v2 cards & filters        | `DONE` | `0c15c01`         |
| **D1**      | Dhaka Division (`Z-01..Z-13`)       | 13/13 full zilla dossiers, places, foods, restaurants, stays, Dhaka routes, EN+BN copy (`100/100`)                                    | `DONE` | `80449af`         |
| **D2**      | Chattogram Division (`Z-14..Z-24`)  | 11/11 full zilla dossiers (`100/100`)                                                                                                 | `DONE` | `3422fee`         |
| **D3**      | Sylhet Division (`Z-25..Z-28`)      | 4/4 full zilla dossiers (`100/100`)                                                                                                   | `DONE` | `5f73f76`         |
| **D4**      | Rajshahi Division (`Z-29..Z-36`)    | 8/8 full zilla dossiers (`100/100`)                                                                                                   | `DONE` | `1da8b82`         |
| **D5 & D6** | Khulna & Barishal (`Z-37..Z-52`)    | 16/16 full zilla dossiers (`100/100`)                                                                                                 | `DONE` | `1b117df`         |
| **D7 & D8** | Rangpur & Mymensingh (`Z-53..Z-64`) | 12/12 full zilla dossiers; **64/64 districts at 100/100 completeness**                                                                | `DONE` | `e30478d`         |
| **Phase D** | CI & Release Gate                   | CI completeness gate (`--min-score=95`), weekly freshness check, license register sync, 10-gate verification                          | `DONE` | Current commit    |

---

## 6. Phase 3 — Autonomous Monetization & Synced Admin Panel

| Wave / Task   | Scope                       | Deliverable                                                                                                                                                                                             | Status | Commit / Evidence                                     |
| ------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------- |
| **Phase 3.1** | DB, Config & Edge APIs      | `@64places/config` tiers/caps, `@64places/schema` monetization contracts, `@64places/db` Drizzle schema/migrations/repos/seed, dual Vercel/Node adapter, `/api/v1/placements` + `/api/v1/track`         | `DONE` | `b056f2b`, `63ad4cc`, `490d5a9`, `a6cc842`, `9244b0c` |
| **Phase 3.2** | Live Slots & Partner Portal | Zero-CLS `LivePromoSlot` / `LiveDistrictNotice` / `LiveAdSlot`, bilingual `/[lang]/partner/{apply,status}`, manual bKash/Nagad + SSLCommerz APIs & IPN webhook                                          | `DONE` | `01996a3`, `36dac07`, `0847026`                       |
| **Phase 3.3** | Synced Admin Panel          | Scrypt RBAC sessions/CSRF middleware, `AdminLayout`, `/admin` executive KPIs, `/admin/approvals` 1-click TrxID verification, `/admin/campaigns`, `/admin/monetization`, `/admin/districts`              | `DONE` | `252a1b4`, `040940c`, `e63bf02`, `94e9a5d`, `655d5c6` |
| **Phase 3.4** | Guarded Autonomous Engine   | `/api/cron/{lifecycle,freshness,ai-refresh}` with constant-time `CRON_SECRET` auth, `/admin/autonomy` queue & audit log viewer, SSRF & idempotency hardening                                            | `DONE` | `0e4ff31`, `e8c792b`, `22f279f`, `5213eae`            |
| **Phase 3.5** | Deployment & Release QA     | `vercel.json` crons/headers, `.env.example`, `.github/workflows/weekly-maintenance.yml` freshness ping, isolated `PLAYWRIGHT_TEST_STORE`, `tests/e2e/monetization-admin.spec.ts` + 10-gate verification | `DONE` | Current commit                                        |
