# 64 Places Phase 2 — Dynamic Synced Admin Panel (`/admin`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the secure, role-based, responsive `/admin` control center backed directly by Neon PostgreSQL so the owner can verify bKash/Nagad payments and publish paid local business boosts in 1 click, control Google AdSense/affiliates/pricing live, manage all 64 districts' dynamic notices and user reports, and audit every action.

**Architecture:** All `/admin/*` pages and `/api/v1/admin/*` endpoints opt into SSR (`export const prerender = false`) behind a central Astro `middleware.ts` that enforces signed HTTP-only session cookies, RBAC (`super_admin`, `moderator`, `finance`), CSRF same-origin + token checks, login brute-force lockouts, and `X-Robots-Tag: noindex, nofollow, noarchive`. Every admin mutation executes atomically in Neon PostgreSQL and records an immutable row in `audit_logs`.

**Tech Stack:** Astro 5.18 SSR, `@64places/db` (Neon Postgres + Drizzle ORM), Node `crypto` (`scryptSync`, `timingSafeEqual`, `randomBytes`), Zod 3.24, Tailwind CSS 3.4, Vitest 3.0.

**Spec:** [2026-12-27-autonomous-monetization-admin-design.md](file:///d:/Projects/64%20places/.worktrees/phase-1/docs/superpowers/specs/2026-12-27-autonomous-monetization-admin-design.md)
**Depends On:** [Phase 1 Plan](file:///d:/Projects/64%20places/.worktrees/phase-1/docs/superpowers/plans/2026-12-27-phase-1-db-and-monetization-engine.md)

## Global Constraints

- Zero hardcoded admin credentials; initial super-admin is created exclusively via CLI `pnpm db:seed-admin` reading `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD`.
- Every `/admin/*` and `/api/v1/admin/*` response sets `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: no-store`.
- Passwords hashed with salted `crypto.scryptSync` and compared with `crypto.timingSafeEqual`; `5` consecutive failed logins lock the account for `15` minutes.
- Every state-changing Admin request (`POST`, `PATCH`, `DELETE`) requires valid session, role permission, matching `Origin`, and signed CSRF token.
- Every approval, rejection, pricing change, monetization toggle, or district override writes an immutable `audit_logs` entry.
- All public routes keep existing `< 4 KB` gz JS and `100%` CSP compliance (admin UI styles/scripts stay scoped strictly to `/admin/*`).

## Review Focus

1. **Privilege escalation (`moderator` calling `/api/v1/admin/monetization` or approving payments)**: RBAC guard must return `403 Forbidden` when role lacks permission (`finance` / `super_admin` required for payment approval & monetization settings) (pinned in Task 1 & Task 4).
2. **Cross-Site Request Forgery (forged `POST` from external origin or missing CSRF token)**: middleware must reject with `403 CSRF_INVALID` before reaching route handler (pinned in Task 1).
3. **Brute-force password spray on `/api/v1/admin/login`**: 5 failed attempts must set `locked_until = NOW() + 15 min` and return `429 Account temporarily locked` even if the 6th attempt supplies the right password during lockout (pinned in Task 1).
4. **Approving a campaign into an already-full district slot**: `approveCampaignTransaction` must re-check `active < max_slots_per_district` inside the SQL transaction and return `409 SLOT_FULL` without mutating payment or campaign status (pinned in Task 3).
5. **Invalid AdSense Publisher ID or malicious script string saved in `/admin/monetization`**: Zod validation must enforce exact `/^ca-pub-\d{16}$/` format when AdSense is enabled, preventing broken CSP or script injection (pinned in Task 4).

---

## File Structure

- `packages/db/src/repos/auth.ts` — Password hashing/verification (`scryptSync`), session creation/lookup/revocation, 5-attempt lockout, RBAC permission matrix.
- `packages/db/src/repos/admin-ops.ts` — Executive KPI aggregation, atomic `approveCampaignTransaction`, `rejectCampaignTransaction`, campaign pause/resume/extend/manual-create, `writeAuditLog`.
- `apps/web/src/lib/admin-auth.ts` — Cookie parser/serializer (`__Host-64p_admin` in prod / `64p_admin` on localhost), CSRF HMAC token generator/verifier, role guard helper.
- `apps/web/src/middleware.ts` — Intercepts `/admin/**` and `/api/v1/admin/**`, injects `Astro.locals.adminUser` and `Astro.locals.csrfToken`, sets `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: no-store`.
- `apps/web/src/components/admin/AdminLayout.astro` — Responsive collapsible sidebar shell (Executive Overview, Approvals badge count, Campaigns, Monetization, 64 Districts, Autonomy & Audit, Logout).
- `apps/web/src/pages/admin/{login,index,approvals,campaigns,monetization,districts}.astro` — All 6 core dynamic admin screens (`export const prerender = false`).
- `apps/web/src/pages/api/v1/admin/{login,logout}.ts`, `approvals/[id].ts`, `campaigns/{index,[id]}.ts`, `monetization.ts`, `overrides/{index,[id]}.ts`.

---

### Task 1: Admin Auth Repository, Session Security, RBAC & Astro Middleware

**Files:**

- Create: `packages/db/src/repos/auth.ts`
- Modify: `packages/db/src/index.ts`
- Create: `apps/web/src/lib/admin-auth.ts`
- Create: `apps/web/src/middleware.ts`
- Create: `apps/web/src/env.d.ts` (type `App.Locals` with `adminUser`, `csrfToken`)
- Create: `apps/web/src/pages/api/v1/admin/login.ts`
- Create: `apps/web/src/pages/api/v1/admin/logout.ts`
- Test: `packages/db/src/auth.test.ts`, `apps/web/src/lib/admin-auth.test.ts`

**Interfaces:**

- Produces (`@64places/db`):
  - `hashPassword(plain: string): string` & `verifyPassword(plain: string, stored: string): boolean`
  - `authenticateAdmin(db, email, password, meta): Promise<{ ok: true; token: string; user: SafeAdminUser } | { ok: false; code: "INVALID_CREDENTIALS" | "LOCKED"; lockedUntil?: Date }>`
  - `getSessionAdmin(db, rawToken): Promise<SafeAdminUser | null>`
  - `revokeSession(db, rawToken): Promise<void>`
  - `hasAdminRole(role: AdminRole, allowed: readonly AdminRole[]): boolean`
- Produces (`apps/web`):
  - `verifyCsrfRequest(request: Request, sessionTokenHash: string, providedToken: string | null): boolean`
  - `middleware.ts`: unauthenticated `/admin/**` -> `302 /admin/login`; unauthenticated `/api/v1/admin/**` -> `401`; invalid CSRF on mutating `/api/v1/admin/**` -> `403`.

- [ ] **Step 1: Write failing tests in `packages/db/src/auth.test.ts` and `apps/web/src/lib/admin-auth.test.ts`**
      Assert:
  - `hashPassword` uses random salt (two hashes of same password differ) and `verifyPassword` succeeds for exact match and fails for wrong password.
  - 5 failed logins lock user for `15 min` and reject even the correct password while locked (Review Focus #3).
  - `verifyCsrfRequest` rejects mismatched `Origin` header (`https://evil.example`) and missing/tampered token (Review Focus #2).
  - `hasAdminRole("moderator", ["super_admin", "finance"]) === false` (Review Focus #1).

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test packages/db/src/auth.test.ts apps/web/src/lib/admin-auth.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `auth.ts`, `admin-auth.ts`, `middleware.ts`, and `/api/v1/admin/{login,logout}.ts`**
      Set `HttpOnly; SameSite=Lax; Path=/` (plus `Secure` when request protocol is `https:`), hash raw session token with SHA-256 before storing in `admin_sessions.token_hash`, and update `packages/db/src/seed.ts` to use `hashPassword` for `pnpm db:seed-admin`.

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm --filter @64places/db build && pnpm test packages/db/src/auth.test.ts apps/web/src/lib/admin-auth.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db apps/web/src && git commit -m "feat(admin): add scrypt auth, RBAC sessions, lockout, CSRF protection, and middleware"`

---

### Task 2: Admin Shell Layout, Login Page & Executive KPI Dashboard (`/admin`)

**Files:**

- Create: `packages/db/src/repos/admin-ops.ts` (`getExecutiveKpis`, `writeAuditLog`)
- Create: `apps/web/src/components/admin/AdminLayout.astro`
- Create: `apps/web/src/pages/admin/login.astro`
- Create: `apps/web/src/pages/admin/index.astro`
- Test: `packages/db/src/admin-ops.test.ts`

**Interfaces:**

- Consumes: `Astro.locals.adminUser`, `Astro.locals.csrfToken`, `@64places/db` (`getDb`, `getExecutiveKpis`).
- Produces:
  - `getExecutiveKpis(db, now?): Promise<{ activeCampaigns, pendingApprovals, monthlyRevenueBdt, impressions30d, clicks30d, ctrPct, expiringSoonCount, openProposalsCount, topDistricts }>`
  - Responsive `/admin` dashboard rendering all live KPIs, quick action links, and recent audit activity.

- [ ] **Step 1: Write failing unit tests in `packages/db/src/admin-ops.test.ts`**
      Assert `computeExecutiveMetrics` accurately calculates CTR (`clicks / impressions * 100`, `0` when impressions = `0`), monthly verified BDT sum (ignoring `pending`/`failed`/`refunded` payments), and expiring-soon count (`ends_at` within 7 days).

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test packages/db/src/admin-ops.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement `getExecutiveKpis`, `writeAuditLog`, `AdminLayout.astro`, `/admin/login.astro`, and `/admin/index.astro`**
      Ensure clean empty-state banner when `DATABASE_URL` is unset (explaining env setup without crashing) and accessible high-contrast Delta Editorial styling.

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm test packages/db/src/admin-ops.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db apps/web/src && git commit -m "feat(admin): add AdminLayout, login view, and live executive revenue dashboard"`

---

### Task 3: 1-Click Payment Verification & Campaign Lifecycle Management (`/admin/approvals`, `/admin/campaigns`)

**Files:**

- Modify: `packages/db/src/repos/admin-ops.ts` (add `approveCampaignTransaction`, `rejectCampaignTransaction`, `listPendingApprovals`, `listCampaigns`, `updateCampaignState`, `createManualCampaign`)
- Create: `apps/web/src/pages/api/v1/admin/approvals/[id].ts`
- Create: `apps/web/src/pages/api/v1/admin/campaigns/index.ts`
- Create: `apps/web/src/pages/api/v1/admin/campaigns/[id].ts`
- Create: `apps/web/src/pages/admin/approvals.astro`
- Create: `apps/web/src/pages/admin/campaigns.astro`
- Test: `apps/web/src/pages/api/v1/admin/approvals.test.ts`

**Interfaces:**

- Consumes: `hasAdminRole`, `writeAuditLog`, `checkSlotAvailability`.
- Produces:
  - `POST /api/v1/admin/approvals/:id` (`{ action: "approve" | "reject", reason?, notes? }`, requires `super_admin` or `finance`): atomically checks active slot capacity, marks payment `verified`, activates campaign (`starts_at = now`, `ends_at = now + durationDays`), verifies partner, writes `audit_logs`. Returns `409 SLOT_FULL` if slot filled concurrently (Review Focus #4).
  - `PATCH /api/v1/admin/campaigns/:id` (`{ status?: "active" | "paused" | "expired", priorityWeight?: number, extendDays?: number }`, requires `super_admin` or `moderator`).
  - `POST /api/v1/admin/campaigns` (create manual/complimentary brand or seasonal takeover campaign).

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/api/v1/admin/approvals.test.ts`**
      Assert:
  - Role `moderator` receives `403` on `POST /api/v1/admin/approvals/:id` (Review Focus #1).
  - Role `finance` approves pending campaign -> sets `payment.status = "verified"`, `campaign.status = "active"`, `ends_at = starts_at + duration_days`, and writes `audit_logs`.
  - Approving into a full slot returns `409 SLOT_FULL` without mutating payment/campaign state (Review Focus #4).
  - Rejecting without `reason` returns `400`; rejecting with `reason` sets `campaign.status = "rejected"` and `payment.status = "failed"`.

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/v1/admin/approvals.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement transactional repo functions, API handlers, `/admin/approvals.astro`, and `/admin/campaigns.astro`**
      Display sender number, exact BDT amount, `TrxID`, district slot occupancy (`1/2`), and live business card preview right inside `/admin/approvals`.

- [ ] **Step 4: Run tests and typecheck**
      Run: `pnpm test apps/web/src/pages/api/v1/admin/approvals.test.ts && pnpm typecheck`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add packages/db apps/web/src && git commit -m "feat(admin): add 1-click TrxID payment approval queue and 64-zilla campaign manager"`

---

### Task 4: Live Monetization Control (`/admin/monetization`) & 64-Zilla Overrides / Reports (`/admin/districts`)

**Files:**

- Create: `apps/web/src/pages/api/v1/admin/monetization.ts`
- Create: `apps/web/src/pages/api/v1/admin/overrides/index.ts`
- Create: `apps/web/src/pages/api/v1/admin/overrides/[id].ts`
- Create: `apps/web/src/pages/admin/monetization.astro`
- Create: `apps/web/src/pages/admin/districts.astro`
- Test: `apps/web/src/pages/api/v1/admin/monetization.test.ts`

**Interfaces:**

- Consumes: `@64places/db` (`settings`, `overrides`, `autonomy`, `writeAuditLog`), `@64places/schema` (`MonetizationSettingsSchema`, `DistrictLiveOverrideInputSchema`).
- Produces:
  - `PUT /api/v1/admin/monetization` (requires `super_admin` or `finance`): updates `adsense`, `affiliates`, `payments` (bKash/Nagad numbers, SSLCommerz toggle), or `pricing_packages` BDT rates, and writes `audit_logs`.
  - `POST /api/v1/admin/overrides` & `PATCH/DELETE /api/v1/admin/overrides/:id` (requires `super_admin` or `moderator`): publishes, updates, or expires instant live advisories/fare updates on any of the 64 districts without a site rebuild.

- [ ] **Step 1: Write failing tests in `apps/web/src/pages/api/v1/admin/monetization.test.ts`**
      Assert:
  - Enabling AdSense with invalid `publisherId` (`"<script>"` or `"pub-123"`) fails with `400` (must match `/^ca-pub-\d{16}$/` — Review Focus #5).
  - Role `moderator` gets `403` on `PUT /api/v1/admin/monetization` (Review Focus #1).
  - Valid `POST /api/v1/admin/overrides` for `coxs-bazar` creates live advisory and logs audit trail; unknown `districtSlug` returns `400`.

- [ ] **Step 2: Run tests to verify failure**
      Run: `pnpm test apps/web/src/pages/api/v1/admin/monetization.test.ts`
      Expected: FAIL.

- [ ] **Step 3: Implement monetization and override API routes plus `/admin/monetization.astro` and `/admin/districts.astro`**
      `/admin/districts.astro` includes all 64 districts selector, active live override list, quick publish form, and user-submitted `/api/report` tickets table.

- [ ] **Step 4: Run full verification checks**
      Run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm check:budget && pnpm check:csp`
      Expected: PASS.

- [ ] **Step 5: Commit**
      `git add apps/web/src && git commit -m "feat(admin): add live AdSense/affiliate/pricing controls and 64-zilla override console"`
