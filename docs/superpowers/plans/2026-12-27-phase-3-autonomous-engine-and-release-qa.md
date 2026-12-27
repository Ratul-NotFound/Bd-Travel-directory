# 64 Places Phase 3 — Guarded Autonomous Engine, Deployment Config & Release QA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the guarded-autonomous background workers (`/api/cron/lifecycle`, `/api/cron/freshness`, `/api/cron/ai-refresh`), the Admin Autonomy & Audit Console (`/admin/autonomy`), production `vercel.json` cron/header configuration + GitHub Actions fallback + `.env.example`, and end-to-end Playwright + axe-core verification across the entire monetization, admin, and 64-district platform.

**Architecture:** Protected cron endpoints (`Authorization: Bearer <CRON_SECRET>`, constant-time verified) run hands-free mechanical operations (auto-expiring/activating boosts, 7d/1d renewal reminders, session/override pruning, seasonal spotlight rotation) while routing content/link/AI recommendations safely into `autonomous_proposals` for 1-click Admin approval in `/admin/autonomy`.

**Tech Stack:** Astro 5.18 SSR, `@64places/db` (Neon Postgres + Drizzle ORM), Vercel Cron (`vercel.json`), GitHub Actions Cron, Optional Resend/Webhook notifications & Gemini REST API, Playwright 1.66 + `@axe-core/playwright`.

**Spec:** [2026-12-27-autonomous-monetization-admin-design.md](file:///d:/Projects/64%20places/.worktrees/phase-1/docs/superpowers/specs/2026-12-27-autonomous-monetization-admin-design.md)
**Depends On:** [Phase 1 Plan](file:///d:/Projects/64%20places/.worktrees/phase-1/docs/superpowers/plans/2026-12-27-phase-1-db-and-monetization-engine.md) & [Phase 2 Plan](file:///d:/Projects/64%20places/.worktrees/phase-1/docs/superpowers/plans/2026-12-27-phase-2-dynamic-admin-panel.md)

## Global Constraints

- Every `/api/cron/*` endpoint enforces constant-time `Authorization: Bearer <CRON_SECRET>` validation and rejects missing/wrong secrets with `401 Unauthorized`.
- Autonomous AI drafts (`ai-refresh`) NEVER auto-publish to live district pages; they insert `status = 'open'` rows into `autonomous_proposals` requiring explicit Admin approval.
- Every optional integration (`RESEND_API_KEY`, `RENEWAL_WEBHOOK_URL`, `GEMINI_API_KEY`) skips gracefully with zero errors when unset (`$0/mo` default).
- Every cron execution writes structured telemetry (`status`, `metrics_json`, `started_at`, `finished_at`, `error_message`) into `cron_runs`.
- Final verification must pass all 10 existing gates plus new Playwright E2E + axe-core tests covering merchant onboarding -> admin approval -> live featured card display -> override display.

## Review Focus

1. **Unauthenticated or timing-attack probe on `/api/cron/*`**: missing `CRON_SECRET` env or wrong bearer token must fail closed with `401` using `crypto.timingSafeEqual` (pinned in Task 1).
2. **Duplicate renewal reminders on repeated daily cron runs**: running `/api/cron/lifecycle` twice on the same day must NOT re-send 7-day or 1-day renewal notices because `reminder_7d_sent_at` / `reminder_1d_sent_at` are stamped idempotently (pinned in Task 1).
3. **Slow/hung partner website stalling `/api/cron/freshness`**: partner URL `HEAD` checks must enforce a `4,000 ms` `AbortController` timeout and concurrency cap (`5`) so one dead hotel site never times out the Vercel Serverless Function (pinned in Task 2).
4. **Malformed JSON from Gemini API during `/api/cron/ai-refresh`**: AI response must be validated strictly against `DistrictLiveOverrideInputSchema` before insertion; invalid LLM output is logged as `partial` in `cron_runs` without crashing or polluting `autonomous_proposals` (pinned in Task 2).
5. **1-click Apply on an already-approved/dismissed proposal in `/admin/autonomy`**: idempotent state check must return `409 ALREADY_RESOLVED` instead of creating duplicate live district overrides (pinned in Task 3).

---

## File Structure

- `packages/db/src/repos/autonomy.ts` — Lifecycle batch transitions (`runLifecycleSweep`), freshness/proposal deduplicated upserts, `applyAutonomousProposalTransaction`, `dismissAutonomousProposal`, `listCronRuns`, `listAuditLogs`.
- `apps/web/src/lib/cron-auth.ts` — Constant-time `verifyCronAuthorization(request)` + `sendRenewalNotification()` optional Resend/webhook dispatcher.
- `apps/web/src/pages/api/cron/{lifecycle,freshness,ai-refresh}.ts` — 3 guarded autonomous worker endpoints (`export const prerender = false`).
- `apps/web/src/pages/api/v1/admin/proposals/[id].ts` & `apps/web/src/pages/api/v1/admin/cron-trigger.ts` — Admin 1-click Apply/Dismiss & manual worker trigger.
- `apps/web/src/pages/admin/autonomy.astro` — Guarded Autonomy Queue, manual cron trigger buttons, `cron_runs` history, and immutable `audit_logs` viewer.
- `vercel.json` — Production Vercel Cron schedules (`lifecycle` daily, `freshness` weekly) + security/caching/noindex headers.
- `.github/workflows/weekly-maintenance.yml` — Add optional curl trigger hook for `/api/cron/freshness` when `PRODUCTION_SITE_URL` + `CRON_SECRET` secrets are configured.
- `.env.example` — Complete documented env template for Neon, Vercel, Auth, Cron, SSLCommerz, Resend, and Gemini.
- `tests/e2e/monetization-admin.spec.ts` — End-to-end Playwright + axe-core verification suite.

---

### Task 1: Lifecycle & Revenue Autonomous Worker (`/api/cron/lifecycle`)

**Files:**

- Create: `packages/db/src/repos/autonomy.ts`
- Modify: `packages/db/src/index.ts`
- Create: `apps/web/src/lib/cron-auth.ts`
- Create: `apps/web/src/pages/api/cron/lifecycle.ts`
- Test: `apps/web/src/pages/api/cron/lifecycle.test.ts`

**Interfaces:**

- Consumes: `@64places/db` (`boostCampaigns`, `adminSessions`, `districtLiveOverrides`, `cronRuns`).
- Produces:
  - `verifyCronAuthorization(request: Request, expectedSecret?: string): boolean` (constant-time `timingSafeEqual`; returns `false` if `expectedSecret` is empty — Review Focus #1).
  - `runLifecycleSweep(db, now, notifier): Promise<{ expiredCampaigns, activatedCampaigns, reminders7d, reminders1d, prunedSessions, deactivatedOverrides }>`
  - `GET/POST /api/cron/lifecycle` -> `200 OK` JSON metrics + inserts `cron_runs` row; `401` on invalid bearer token.

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/api/cron/lifecycle.test.ts`**
      Assert:
  - Missing or wrong `Authorization` header (or unset `CRON_SECRET`) returns `401` (Review Focus #1).
  - Active campaign with `ends_at < now` transitions to `expired`; scheduled campaign with `starts_at <= now < ends_at` transitions to `active`.
  - Campaign expiring in 5 days triggers `reminders7d = 1` on first run and `reminders7d = 0` on immediate second run (idempotency — Review Focus #2).
  - Expired `admin_sessions` and `district_live_overrides` are cleaned up and logged to `cron_runs`.

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/cron/lifecycle.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `cron-auth.ts`, `autonomy.ts` lifecycle sweep, and `/api/cron/lifecycle.ts`**
      Include optional `RESEND_API_KEY` and `RENEWAL_WEBHOOK_URL` notification dispatchers that silently no-op when unconfigured.

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm --filter @64places/db build && pnpm test apps/web/src/pages/api/cron/lifecycle.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db apps/web/src && git commit -m "feat(cron): add guarded daily lifecycle auto-expiry and renewal worker"`

---

### Task 2: Freshness Sentinel (`/api/cron/freshness`) & Optional AI Drafter (`/api/cron/ai-refresh`)

**Files:**

- Modify: `packages/db/src/repos/autonomy.ts` (add `upsertProposal`, `listOpenProposals`, `getSeasonalDistrictsForMonth`)
- Create: `apps/web/src/pages/api/cron/freshness.ts`
- Create: `apps/web/src/pages/api/cron/ai-refresh.ts`
- Test: `apps/web/src/pages/api/cron/freshness-ai.test.ts`

**Interfaces:**

- Consumes: `verifyCronAuthorization`, `LocalJsonContentSource`, `@64places/schema` (`isRouteStale`, `DistrictLiveOverrideInputSchema`), `@64places/db`.
- Produces:
  - `checkUrlHealth(url: string, timeoutMs = 4000, fetchImpl?): Promise<{ ok: boolean; status?: number; error?: string }>` (enforces `AbortController` timeout — Review Focus #3).
  - `GET/POST /api/cron/freshness`: flags routes `> 90` days old, checks active partner websites (concurrency `5`, timeout `4s`), auto-rotates `seasonal_spotlight` when `autoRotate === true`, writes deduplicated `autonomous_proposals` and `cron_runs`.
  - `GET/POST /api/cron/ai-refresh`: returns `{ ok: true, skipped: true, reason: "GEMINI_API_KEY_NOT_SET" }` when unset; otherwise calls Gemini REST API for up to `5` open tickets, validates output strictly with `DistrictLiveOverrideInputSchema`, and queues drafts in `autonomous_proposals` (Review Focus #4).

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/api/cron/freshness-ai.test.ts`**
      Assert:
  - Hung URL in `checkUrlHealth` aborts cleanly at timeout without throwing unhandled rejections (Review Focus #3).
  - `/api/cron/freshness` computes accurate seasonal spotlight slugs for month `12` (winter) and month `8` (haor monsoon) and upserts stale-route proposals without duplicating already-open proposals.
  - `/api/cron/ai-refresh` skips cleanly when `GEMINI_API_KEY` is unset, and rejects malformed Gemini JSON cleanly with `status = "partial"` in `cron_runs` without inserting invalid proposals (Review Focus #4).

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/cron/freshness-ai.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `/api/cron/freshness.ts` and `/api/cron/ai-refresh.ts`**

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm test apps/web/src/pages/api/cron/freshness-ai.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db apps/web/src && git commit -m "feat(cron): add freshness/link sentinel, seasonal auto-rotation, and guarded AI drafter"`

---

### Task 3: Admin Autonomy & Audit Console (`/admin/autonomy`) + Manual Worker Triggers

**Files:**

- Modify: `packages/db/src/repos/autonomy.ts` (add `applyAutonomousProposalTransaction`, `dismissAutonomousProposal`, `listCronRuns`, `listAuditLogs`)
- Create: `apps/web/src/pages/api/v1/admin/proposals/[id].ts`
- Create: `apps/web/src/pages/api/v1/admin/cron-trigger.ts`
- Create: `apps/web/src/pages/admin/autonomy.astro`
- Test: `apps/web/src/pages/api/v1/admin/autonomy.test.ts`

**Interfaces:**

- Consumes: `hasAdminRole`, `writeAuditLog`, `runLifecycleSweep`, freshness/AI handlers.
- Produces:
  - `POST /api/v1/admin/proposals/:id` (`{ action: "apply" | "dismiss" }`, requires `super_admin` or `moderator`): when `apply` on an override proposal, atomically creates `district_live_overrides` row, marks proposal `approved`, logs `audit_logs`; rejects already-resolved proposal with `409 ALREADY_RESOLVED` (Review Focus #5).
  - `POST /api/v1/admin/cron-trigger` (`{ job: "lifecycle" | "freshness" | "ai-refresh" }`, requires `super_admin`): runs worker with `trigger_source = "admin_manual"` and returns metrics JSON.

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/api/v1/admin/autonomy.test.ts`**
      Assert:
  - Applying an `open` override proposal creates a live override and marks proposal `approved`; calling `apply` a second time returns `409 ALREADY_RESOLVED` (Review Focus #5).
  - Non-`super_admin` calling `POST /api/v1/admin/cron-trigger` receives `403`.

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/v1/admin/autonomy.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement proposal action API, cron-trigger API, and `/admin/autonomy.astro`**

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm test apps/web/src/pages/api/v1/admin/autonomy.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db apps/web/src && git commit -m "feat(admin): add guarded autonomy approval queue, manual cron triggers, and audit log viewer"`

---

### Task 4: Production `vercel.json`, `.env.example`, CI Freshness Hook & Full E2E Release QA

**Files:**

- Create: `vercel.json`
- Create: `.env.example`
- Modify: `.github/workflows/weekly-maintenance.yml` (add optional live `/api/cron/freshness` ping when `PRODUCTION_SITE_URL` & `CRON_SECRET` secrets are set)
- Create: `apps/web/src/lib/test-store.ts` (optional isolated in-memory test driver enabled ONLY when `NODE_ENV=test` / `PLAYWRIGHT_TEST_STORE=1` so Playwright CI tests the complete Apply -> Admin Login -> 1-Click Approve -> Live District Overlay flow without requiring live Neon credentials in CI!)
- Create: `tests/e2e/monetization-admin.spec.ts`
- Modify: `docs/plans/board.md`

**Interfaces:**

- Produces:
  - `vercel.json` with crons (`/api/cron/lifecycle` at `5 18 * * *`, `/api/cron/freshness` at `0 3 * * 1`), strict security headers, `X-Robots-Tag: noindex, nofollow` on `/admin/(.*)` and `/api/(.*)`, immutable caching on `/_astro/(.*)` and `/images/(.*)`.
  - Complete Playwright E2E + `@axe-core/playwright` suite verifying:
    1. Public `/en/partner/apply` renders cleanly (`0` critical/serious axe violations), submits a manual bKash application for `comilla`, and displays Tracking Code + status lookup at `/en/partner/status`.
    2. Unauthenticated `/admin` redirects to `/admin/login` with `X-Robots-Tag: noindex, nofollow, noarchive`.
    3. Admin logs in, clicks **Approve & Publish** on `/admin/approvals`, toggles a live advisory on `/admin/districts`, and opens `/en/districts/comilla/` — verifying the live `Featured Partner` card (`rel="sponsored noopener noreferrer"`) and live district notice banner both render dynamically with `0` console errors and `0` axe-core violations.

- [ ] **Step 1: Write failing Playwright E2E test `tests/e2e/monetization-admin.spec.ts`**

- [ ] **Step 2: Run E2E to verify new spec fails before wiring `vercel.json` and test store**
      Run: `pnpm test:e2e tests/e2e/monetization-admin.spec.ts`
      Expected: FAIL.

- [ ] **Step 3: Create `vercel.json`, `.env.example`, update `.github/workflows/weekly-maintenance.yml`, wire `PLAYWRIGHT_TEST_STORE=1` isolated E2E fixture, and update `docs/plans/board.md`**

- [ ] **Step 4: Run ALL 10+ verification gates sequentially**
      Run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm validate:seed && pnpm audit:completeness -- --min-score=95 && pnpm build && pnpm check:budget && pnpm check:csp && pnpm test:e2e`
      Expected: `0` failures across every single gate (all unit tests, `64/64` seed + `100/100` completeness, `1,256+` pages + Pagefind, JS budgets `< 4 KB` on public routes, strict CSP, and all `22+` Playwright + axe-core tests).

- [ ] **Step 5: Commit**
      `git add vercel.json .env.example .github/workflows/weekly-maintenance.yml apps/web/src tests/e2e docs/plans/board.md && git commit -m "feat(deploy): add Vercel crons/headers, env template, and full monetization+admin E2E suite"`
