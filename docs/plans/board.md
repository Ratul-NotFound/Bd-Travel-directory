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

| Task    | Pod       | Deliverable                                                                                                                                   | Status  | Depends On |
| ------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------- |
| **1.1** | Pod 5     | Sanity Studio schemas + RBAC + `SanityContentSource`                                                                                          | `READY` | 0.3, 0.4   |
| **1.2** | Pod 5     | Cloudflare Edge Workers (`/api/live`, `/api/contact`, `/api/report`) via TDD                                                                  | `READY` | 0.3        |
| **1.3** | Pod 4     | Wire `@astrojs/check` + `eslint-plugin-astro`, then path i18n (`/en/`, `/bn/`), `hreflang`, language switcher, nav/footer, `/404`, `/offline` | `READY` | 0.5        |
| **1.4** | Pod 3 + 4 | Landing page: hero + interactive 64-district SVG Bangladesh map + spotlight rails                                                             | `READY` | 0.5, 1.3   |
| **1.5** | Pod 4     | Flagship story-scroll district page + preview mini-page + permit callout + empty-safe promo slots                                             | `READY` | 0.4, 0.5   |
| **1.6** | Pod 6     | Wave 1 content: 10 Flagships + 54 Previews (`data/seed/`) + `docs/content/sources/` + license audit                                           | `READY` | 0.3, 0.7   |

### Wave C & Wave D (Integration, Ops & Release Gate)

| Task     | Pod       | Deliverable                                                                                                                                         | Status    | Depends On |
| -------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| **1.7**  | Pod 4     | Multi-Leg Route Engine ("Easiest Way", hubs, seasonal badges, `lastVerified`)                                                                       | `BACKLOG` | 1.5        |
| **1.8**  | Pod 4     | Discovery hubs (`/districts`, `/places/[slug]`, `/food/[slug]`, `/products/[slug]`, `/heritage`, `/gi-products`, `/bangladesh-essentials`, `/plan`) | `BACKLOG` | 1.5        |
| **1.9**  | Pod 4     | Pagefind static search (EN + BN + Banglish) + PWA offline caching                                                                                   | `BACKLOG` | 1.8        |
| **1.10** | Pod 4     | JSON-LD Schema.org, localized sitemaps, OpenGraph cards                                                                                             | `BACKLOG` | 1.8        |
| **1.11** | Pod 2 + 5 | Cloudflare R2 media cache, debounced CMS webhook, weekly backup & stale-route/link-audit crons                                                      | `BACKLOG` | 1.1, 0.6   |
| **1.12** | Pod 7     | Security & HTTP headers audit (CSP, HSTS, WAF, Turnstile, dependency audit)                                                                         | `BACKLOG` | Wave B & C |
| **1.13** | Pod 7 + 1 | Full Release QA Gate (Playwright matrix, axe-core, Lighthouse CI, independent code review, Owner sign-off)                                          | `BACKLOG` | 1.11, 1.12 |

> **Phase 1 Toolchain Note (Pod 2 / Pod 4 / Pod 7):** Phase 1 Task 1.3 begins by wiring `@astrojs/check` + `eslint-plugin-astro` so `.astro` templates participate in typechecking and linting. Additionally, `astro@7.x` (`>=7.2.8`) and `vitest@5.x` require Node.js 22+ (`>=22.23.4` / `^22.12 || >=24`). While Phase 0 runs on Node 20, CI runs `pnpm audit --audit-level=high` in a non-blocking `security-audit` job; upgrade runtime to Node 22+ in Phase 1 (Task 1.11/1.12) to unlock patched Astro 7 / Vitest 5 and enforce blocking audits.

---

## 4. Phase 0 Exit Criteria Checklist

- [x] Monorepo tooling (`eslint`, `prettier`, `typescript`, `vitest`, `pnpm` workspaces) operational
- [x] `@64places/schema` Zod contracts & publish validators passing unit tests
- [x] `LocalJsonContentSource` & `pnpm validate:seed` passing for initial fixtures
- [x] Astro static build & Delta Editorial light/dark tokens + UI kit verified
- [x] GitHub Actions CI workflow & `<= 150 KB` gzipped JS bundle budget check passing
- [x] Editorial SOPs (`docs/content/*`) & Pod Task Board (`docs/plans/board.md`) published
- [x] Phase 0 final hardening pass completed (schema hardening, accordion a11y, DisclosureBadge/styleguide fixes, SOP & CI sync)
