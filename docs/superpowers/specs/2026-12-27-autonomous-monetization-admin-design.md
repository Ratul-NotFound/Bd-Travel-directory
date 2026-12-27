# 64 Places — Autonomous Monetization, Live Local Boosts & Dynamic Admin Panel Design Specification

**Date:** 2026-12-27
**Status:** Draft for Owner Review
**Branch / Worktree:** `feat/phase-1-mvp` (`d:\Projects\64 places\.worktrees\phase-1`)
**Target Stack:** Astro 5 (`@astrojs/vercel`, hybrid static-by-default + opt-in SSR) · Neon Serverless PostgreSQL (`@neondatabase/serverless` + Drizzle ORM) · Vercel Anycast CDN & Cron Jobs · Hybrid Bangladesh Payments (`bKash` / `Nagad` Manual TrxID + `SSLCommerz` Gateway) · Google AdSense & Contextual Affiliates

---

## 1. Purpose, Business Model & Success Criteria

### 1.1 Strategic Objective

Transform **64 Places** from a static 64-zilla travel directory into a **self-sustaining, guarded-autonomous, multi-stream passive-income platform** that:

- Operates at **`$0/month` on Neon Free + Vercel Hobby** during early growth while automatically load-balancing viral traffic spikes across Vercel's global Edge CDN.
- Preserves `< 4 KB` gzipped JS on public pages, zero layout shift (`CLS < 0.05`), and full Pagefind static search across all `1,256` bilingual (`en` + `bn`) pages.
- Remains **vendor-portable** (standard PostgreSQL + Drizzle ORM + Web Request/Response APIs) so the owner can migrate database or host at any future scale without rewriting business logic.

### 1.2 Six-Stream Bangladesh Travel Monetization Model

| #     | Revenue Stream                            | Placement & Mechanism                                                                                                                                                                                                                    | Pricing / Yield Model                                                                                               | Autonomy                                                            |
| ----- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **1** | **Programmatic Display Ads**              | Google AdSense (later Ezoic/Mediavine) inside reserved-height (`min-height`) ad slots on district, food, place, and route pages, toggled live from `/admin/monetization`.                                                                | RPM / CPC per 1,000 sessions                                                                                        | 100% Autonomous                                                     |
| **2** | **Featured Local Business Boosts**        | Hotels, eco-resorts, restaurants, sweet shops, tour operators, and GI craft shops pay to pin their verified card at the top of their district's `stay-slot`, `food-slot`, or `shop-slot` with WhatsApp/Call/Maps CTA and live analytics. | Tiered BDT packages (`30 / 90 / 180` days) across Tier A (Flagship), Tier B (Regional), Tier C (Emerging) districts | 95% Autonomous (self-serve apply, pay, auto-expire, renewal alerts) |
| **3** | **Contextual Travel & Ticket Affiliates** | Dynamic affiliate links embedded cleanly in Stays & Routes cards (Booking.com, Agoda, GoZayaan, ShareTrip, Shohoz, Viator) managed centrally in `monetization_settings`.                                                                 | 3%–8% booking commission                                                                                            | 100% Autonomous                                                     |
| **4** | **High-Ticket Tour & Cruise Lead-Gen**    | Contextual "Request Verified Quote" lead capture for Sundarbans vessels, Tanguar Haor houseboats, Sajek Jeeps, and Bandarban guides routed to vetted partners.                                                                           | Pay-per-lead / referral fee                                                                                         | 90% Autonomous                                                      |
| **5** | **GI Craft & Origin Commerce Referrals**  | Curated origin merchant links on GI product pages (Jamdani, Bogurar Doi, Cumilla Rasmalai, Nakshi Kantha, Rajshahi Silk, Khirsapat Mango).                                                                                               | Featured merchant fee + referral %                                                                                  | 90% Autonomous                                                      |
| **6** | **Seasonal & Brand Takeovers**            | District `hero-banner` or festival takeovers (Eid, Winter Travel, Pohela Boishakh, Mango Season) scheduled in `/admin`.                                                                                                                  | Flat campaign sponsorship                                                                                           | Scheduled auto-start/stop                                           |

### 1.3 Editorial Firewall & Non-Negotiable Guarantees

- Every paid card renders a bilingual `Featured Partner` / `প্রচারিত অংশীদার` disclosure badge and uses `rel="sponsored noopener noreferrer"`.
- Maximum active boosted cards per slot per district is strictly capped in the database (`2` for `stay-slot`, `2` for `food-slot`, `2` for `shop-slot`, `1` for `hero-banner`) so editorial content and SEO trust are never diluted.
- Payments never alter Dhaka route sorting ("Easiest Way"), safety warnings, or CHT/Sundarbans permit requirements.

### 1.4 Success Criteria

1. Local business owners can apply and submit bKash/Nagad payment (or SSLCommerz checkout when enabled) in English or Bangla at `/[lang]/partner/apply` and track live status/metrics at `/[lang]/partner/status`.
2. Admin approves a pending campaign in `/admin/approvals` in 1 click, and the `Featured Partner` card appears live at the top of the target district page within `<= 60` seconds without a static rebuild.
3. Autonomous lifecycle cron automatically expires campaigns at `ends_at`, activates scheduled campaigns at `starts_at`, and dispatches 7-day / 1-day renewal notices.
4. All public pages continue serving 100% editorial content cleanly (`HTTP 200`, zero UI errors) even when Neon PostgreSQL is unreachable or `DATABASE_URL` is unset (graceful fail-open).
5. All existing 10 verification gates remain green (`format:check`, `lint`, `typecheck`, `test`, `validate:seed`, `audit:completeness`, `build`, `check:budget`, `check:csp`, `test:e2e`) alongside new unit and E2E suites.

---

## 2. High-Level Architecture & Load-Balancing Strategy

### 2.1 Unified Hybrid Astro 5 + Neon Live-Overlay Topology

```mermaid
flowchart TB
    Users["Travelers & Merchants<br>(Bangladesh & Global)"] --> Edge["Vercel Global Anycast CDN<br>(Auto Load Balancing · TLS · DDoS)"]

    Edge --> Static["1,256 Pre-Rendered Static HTML Pages<br>(0 DB Queries · Pagefind Search · <= 4 KB JS)"]
    Edge --> PlacementsAPI["GET /api/v1/placements?district=&lang=<br>(Cache-Control: s-maxage=60, SWR=300)"]
    Edge --> DynamicRoutes["Opt-In Serverless Routes (prerender = false)<br>/admin/* | /[lang]/partner/* | /api/v1/*"]

    PlacementsAPI --> DB[("Neon Serverless PostgreSQL<br>packages/db · Drizzle ORM · HTTP Pool")]
    DynamicRoutes --> DB

    Cron["Autonomous Workers<br>/api/cron/lifecycle | /freshness | /ai-refresh<br>(Vercel Cron + GitHub Actions Backup)"] --> DB
    Pay["Payments<br>Manual bKash/Nagad TrxID<br>+ SSLCommerz IPN Webhook"] --> DynamicRoutes
    AdSense["Google AdSense & Affiliates<br>(Config-Gated, Zero CLS)"] -.-> Static
```

### 2.2 Free-Tier Survivability & Read/Write Isolation

- **Read-Heavy Path (99.9% of traffic):**
  - Static HTML pages incur **zero Neon compute** and serve directly from edge PoPs near Bangladesh (Singapore/Mumbai).
  - A `< 1.8 KB` gzipped progressive-enhancement module (`apps/web/src/scripts/live-placements.ts`) hydrates live partner slots, breaking district notices, and AdSense/affiliate toggles via a single cached request: `GET /api/v1/placements?district=<slug>&lang=<lang>`.
  - Vercel Edge caches that JSON response for `60s` with `stale-while-revalidate=300`. Even at `50,000` visitors/minute to Cox's Bazar, Neon receives **at most 1 query/minute** for that district.
  - Hard client/server timeout (`3,000 ms`) guarantees graceful degradation: if Neon cold-starts slowly or is offline, the container stays collapsed and static editorial content displays undisturbed.
- **Write Path (`< 0.1%` of traffic):**
  - Partner submissions, click beacons (`POST /api/v1/track`), Admin mutations, SSLCommerz IPN webhooks, and daily cron jobs write directly to Neon using parameterized Drizzle queries with HTTP pooling (`@neondatabase/serverless`).
- **Portability & Local/CI Parity Guarantee:**
  - All SQL schemas, migrations, and repository functions live in a standalone monorepo workspace `packages/db`. Swapping Neon for Supabase, AWS RDS, or self-hosted PostgreSQL requires only updating `DATABASE_URL`.
  - `apps/web/astro.config.mjs` selects `@astrojs/vercel()` automatically when `process.env.VERCEL === "1"` (or `ASTRO_ADAPTER=vercel`) and defaults to `@astrojs/node({ mode: "standalone" })` for local production preview, Docker/VPS self-hosting, and Playwright CI E2E testing. This ensures full SSR verification locally (`dist/server/entry.mjs` + static `dist/client/` indexed by Pagefind) while shipping zero-config serverless/CDN deployments on Vercel.

---

## 3. Monorepo Workspace & Package Boundaries

```text
packages/
  config/           # Existing brand/locale constants + new monetization slot/tier enums
  schema/           # Existing Zod entity contracts + new partner/campaign/payment/override Zod schemas
  db/               # NEW: Drizzle ORM PostgreSQL schema, Neon client, migrations, repository services
    src/
      client.ts     # Singleton @neondatabase/serverless + drizzle() factory (null-safe when DATABASE_URL unset)
      schema.ts     # 10 relational PostgreSQL tables + indexes
      seed.ts       # Idempotent pricing_packages, monetization_settings, and super-admin bootstrapper
      repos/
        auth.ts         # Admin users, scrypt password hashing, sessions, lockout
        partners.ts     # Partner CRUD, public status lookup by tracking code
        campaigns.ts    # Slot capacity checks, campaign lifecycle transitions, active placements query
        payments.ts     # Hybrid manual TrxID + SSLCommerz ledger with atomic verification
        analytics.ts    # Daily atomic impression/click rollups & dashboard KPIs
        settings.ts     # Monetization & AdSense live settings + pricing packages
        overrides.ts    # District live notices & fare/advisory overrides
        autonomy.ts     # Autonomous proposals queue, cron run history, audit logs
    drizzle/        # Generated SQL migration files
apps/web/
  astro.config.mjs  # output: "static" + Vercel/Node dual adapter (static default; SSR only on prerender = false)
  src/
    middleware.ts   # /admin/* session + RBAC guard, X-Robots-Tag: noindex, CSRF origin check
    pages/
      [lang]/partner/
        apply.astro       # prerender = false — Bilingual merchant self-serve application & payment wizard
        status.astro      # prerender = false — Live tracking code status & impression/click viewer
      admin/
        login.astro       # prerender = false — Rate-limited admin login
        index.astro       # prerender = false — Executive revenue & ops KPI dashboard
        approvals.astro   # prerender = false — 1-click TrxID & partner verification queue
        campaigns.astro   # prerender = false — All 64-zilla campaigns & manual brand promo manager
        monetization.astro# prerender = false — AdSense, affiliates, bKash/Nagad, SSLCommerz & package pricing
        districts.astro   # prerender = false — 64-zilla live overrides & /api/report ticket queue
        autonomy.astro    # prerender = false — Guarded autonomous proposals, manual cron trigger & audit logs
      api/
        live.ts | contact.ts | report.ts # Vercel/Node Astro API parity with existing functions/api/* (persists reports to Neon when DATABASE_URL is set)
        v1/
          placements.ts           # Edge-cached active boosts + overrides + ad/affiliate config
          track.ts                # Cookie-free impression/click beacon rollup
          partner/apply.ts        # Validated merchant submission + TrxID or SSLCommerz session init
          partner/status.ts       # Tracking code status + daily metrics lookup
          webhooks/sslcommerz.ts  # Server-to-server SSLCommerz IPN validator
          admin/
            login.ts | logout.ts
            approvals/[id].ts     # Atomic approve/reject payment + campaign
            campaigns/index.ts | [id].ts
            monetization.ts
            overrides/index.ts | [id].ts
            proposals/[id].ts     # Apply or dismiss autonomous proposal
            cron-trigger.ts       # Authenticated manual run of lifecycle/freshness workers
        cron/
          lifecycle.ts            # Auto-expire, auto-activate, 7d/1d renewal notices, session prune
          freshness.ts            # Stale routes (>90d), broken partner link checks, seasonal spotlight sync
          ai-refresh.ts           # Optional Gemini-powered bilingual draft proposals (skips if key unset)
```

---

## 4. Neon PostgreSQL Data Model (`packages/db/src/schema.ts`)

### 4.1 Core Tables & Constraints

1. **`admin_users`**
   - `id` (`uuid`, PK), `email` (`text`, unique), `name` (`text`), `password_hash` (`text`, Node `crypto.scryptSync` salted hash), `role` (`enum: 'super_admin' | 'moderator' | 'finance'`), `failed_attempts` (`integer`, default `0`), `locked_until` (`timestamptz`, nullable), `is_active` (`boolean`, default `true`), `created_at`, `updated_at`.
2. **`admin_sessions`**
   - `id` (`uuid`, PK), `admin_user_id` (`uuid`, FK → `admin_users.id` ON DELETE CASCADE), `token_hash` (`text`, unique — SHA-256 of opaque 32-byte random cookie token), `ip_hash` (`text`), `user_agent` (`text`), `expires_at` (`timestamptz`), `created_at`.
   - Index: `(token_hash)`, `(expires_at)`.
3. **`pricing_packages`**
   - `id` (`uuid`, PK), `slug` (`text`, unique), `name_en` (`text`), `name_bn` (`text`), `district_tier` (`enum: 'tier_a' | 'tier_b' | 'tier_c'`), `slot` (`enum: 'stay-slot' | 'food-slot' | 'shop-slot' | 'hero-banner'`), `duration_days` (`integer`), `price_bdt` (`integer`), `max_slots_per_district` (`integer`, default `2`), `features_json` (`jsonb`), `is_active` (`boolean`, default `true`), `updated_at`.
   - Default seeded tiers:
     - **Tier A (10 Flagship + Chattogram/Rajshahi/Cumilla high-traffic zillas):** Stay/Food/Shop 30d = `৳4,500`, 90d = `৳11,500`, 180d = `৳20,000`; Hero 30d = `৳12,000`.
     - **Tier B (22 Major regional hubs):** Stay/Food/Shop 30d = `৳2,500`, 90d = `৳6,500`, 180d = `৳11,500`; Hero 30d = `৳6,500`.
     - **Tier C (Remaining 32 districts):** Stay/Food/Shop 30d = `৳1,500`, 90d = `৳3,900`, 180d = `৳7,000`; Hero 30d = `৳4,000`.
4. **`partners`**
   - `id` (`uuid`, PK), `district_slug` (`text`, validated against the 64 official slugs), `category` (`enum: 'hotel' | 'restaurant' | 'shop' | 'tour_operator'`), `name_en` (`text`), `name_bn` (`text`), `tagline_en` (`text`), `tagline_bn` (`text`), `address_en` (`text`), `address_bn` (`text`), `price_range_bdt` (`text`), `phone` (`text`), `whatsapp` (`text`, nullable), `maps_url` (`text`, nullable), `website_url` (`text`, nullable), `image_url` (`text`, nullable), `owner_name` (`text`), `owner_email` (`text`, nullable), `owner_phone` (`text`), `verified` (`boolean`, default `false`), `created_at`, `updated_at`.
   - Index: `(district_slug, category)`.
5. **`boost_campaigns`**
   - `id` (`uuid`, PK), `tracking_code` (`text`, unique, e.g., `64P-2026-8419`), `partner_id` (`uuid`, FK → `partners.id` ON DELETE CASCADE), `package_id` (`uuid`, FK → `pricing_packages.id`), `district_slug` (`text`), `slot` (`enum: 'stay-slot' | 'food-slot' | 'shop-slot' | 'hero-banner'`), `priority_weight` (`integer`, default `100`), `status` (`enum: 'pending_payment' | 'pending_review' | 'scheduled' | 'active' | 'paused' | 'expired' | 'rejected'`), `rejection_reason` (`text`, nullable), `starts_at` (`timestamptz`, nullable), `ends_at` (`timestamptz`, nullable), `reminder_7d_sent_at` (`timestamptz`, nullable), `reminder_1d_sent_at` (`timestamptz`, nullable), `created_at`, `updated_at`.
   - Hot read compound index: `(district_slug, slot, status, ends_at)` + unique `(tracking_code)`.
6. **`payments`**
   - `id` (`uuid`, PK), `campaign_id` (`uuid`, FK → `boost_campaigns.id` ON DELETE CASCADE), `provider` (`enum: 'manual_bkash' | 'manual_nagad' | 'sslcommerz' | 'stripe' | 'complimentary'`), `amount_bdt` (`integer`), `currency` (`text`, default `'BDT'`), `sender_number` (`text`, nullable), `trx_id` (`text`, nullable), `gateway_tran_id` (`text`, nullable, unique), `gateway_val_id` (`text`, nullable), `gateway_raw_json` (`jsonb`, nullable), `status` (`enum: 'pending' | 'verified' | 'failed' | 'refunded'`), `verified_by` (`uuid`, nullable, FK → `admin_users.id`), `verified_at` (`timestamptz`, nullable), `notes` (`text`, nullable), `created_at`.
   - **Anti-fraud constraint:** Unique partial index on `UPPER(TRIM(trx_id)) WHERE trx_id IS NOT NULL AND status IN ('pending', 'verified')` — prevents any reused bKash/Nagad transaction ID across applications.
7. **`placement_events_daily`**
   - `campaign_id` (`uuid`, FK → `boost_campaigns.id` ON DELETE CASCADE), `event_date` (`date`), `impressions` (`integer`, default `0`), `clicks` (`integer`, default `0`).
   - Composite PK `(campaign_id, event_date)` — updated atomically via `INSERT ... ON CONFLICT DO UPDATE SET impressions = impressions + 1` to guarantee minimal Neon row count and storage.
8. **`monetization_settings`**
   - `key` (`text`, PK), `value_json` (`jsonb`), `updated_by` (`uuid`, nullable, FK → `admin_users.id`), `updated_at` (`timestamptz`).
   - Structured keys: `adsense` (`{ enabled, publisherId, density, slotIds }`), `affiliates` (`{ enabled, bookingAid, agodaCid, gozayaanRef, sharetripRef, shohozRef }`), `payments` (`{ bkashNumber, bkashType, nagadNumber, nagadType, sslcommerzEnabled, sslcommerzSandbox }`), `seasonal_spotlight` (`{ month, featuredDistrictSlugs, autoRotate }`).
9. **`district_live_overrides`**
   - `id` (`uuid`, PK), `district_slug` (`text`), `override_type` (`enum: 'advisory' | 'fare_update' | 'seasonal_notice' | 'permit_alert'`), `title_en` (`text`), `title_bn` (`text`), `body_en` (`text`), `body_bn` (`text`), `severity` (`enum: 'info' | 'warning' | 'critical'`), `active` (`boolean`, default `true`), `expires_at` (`timestamptz`, nullable), `created_by` (`uuid`, nullable, FK → `admin_users.id`), `created_at`, `updated_at`.
   - Index: `(district_slug, active, expires_at)`.
10. **`autonomous_proposals`, `cron_runs` & `audit_logs`**
    - `autonomous_proposals`: `id` (`uuid`, PK), `source` (`enum: 'user_report' | 'freshness_cron' | 'link_checker' | 'ai_drafter'`), `district_slug` (`text`, nullable), `entity_ref` (`text`, nullable), `severity` (`enum: 'low' | 'medium' | 'high'`), `title` (`text`), `summary` (`text`), `proposed_payload_json` (`jsonb`), `status` (`enum: 'open' | 'approved' | 'dismissed'`), `reviewed_by` (`uuid`, nullable), `reviewed_at` (`timestamptz`, nullable), `created_at`.
    - `cron_runs`: `id` (`uuid`, PK), `job_name` (`text`), `trigger_source` (`enum: 'vercel_cron' | 'github_actions' | 'admin_manual'`), `status` (`enum: 'success' | 'partial' | 'failed'`), `metrics_json` (`jsonb`), `error_message` (`text`, nullable), `started_at`, `finished_at`.
    - `audit_logs`: `id` (`uuid`, PK), `admin_user_id` (`uuid`, nullable), `action` (`text`), `target_type` (`text`), `target_id` (`text`), `diff_json` (`jsonb`), `ip_hash` (`text`), `created_at`.

---

## 5. End-to-End Workflows & Data Flows

### 5.1 Live Placement & AdSense Injection Flow (Public Pages)

1. Visitor opens `/en/districts/comilla/` (served instantly as static HTML from Vercel Edge CDN).
2. Each district page embeds lightweight slot anchor containers (`data-live-slot="stay-slot"`, `data-live-slot="food-slot"`, `data-live-slot="shop-slot"`, `data-live-slot="hero-banner"`, `data-live-overrides`, and reserved-height `data-ad-slot="mid-content"`).
3. On `DOMContentLoaded` (or `requestIdleCallback`), `live-placements.ts` calls `GET /api/v1/placements?district=comilla&lang=en`.
4. `/api/v1/placements` queries Neon for:
   - Active `boost_campaigns` joined with `partners` where `district_slug = 'comilla'`, `status = 'active'`, `starts_at <= NOW()`, `ends_at > NOW()`, ordered by `priority_weight DESC, created_at ASC`, bounded by each slot's `max_slots_per_district`.
   - Active `district_live_overrides` where `district_slug = 'comilla'` and `(expires_at IS NULL OR expires_at > NOW())`.
   - Public-safe subset of `monetization_settings` (`adsense.enabled`, `adsense.publisherId`, `affiliates` public params — never secrets or payment keys!).
5. Response ships with `Cache-Control: public, s-maxage=60, stale-while-revalidate=300`.
6. Client renders verified bilingual `Featured Partner` cards using safe DOM element creation (`textContent` — zero `innerHTML` XSS!), attaches click beacons (`navigator.sendBeacon("/api/v1/track", ...)`), and injects AdSense script ONLY if `adsense.enabled === true && adsense.publisherId`.

### 5.2 Hybrid Bangladesh Merchant Onboarding & Payment Flow

1. Merchant visits `/[lang]/partner/apply` (linked from header/footer `Advertise` page and district "List Your Business Here" CTA).
2. Merchant selects District (`1..64`), Category, and Package (`30/90/180` days). API checks live remaining slot capacity (`active + pending_review < max_slots_per_district`); if full, displays next opening date cleanly.
3. Merchant fills bilingual details (auto-fallback if only one language is provided, flagged for Moderator polish) and chooses payment:
   - **Path A — Manual bKash / Nagad (`TrxID`):** Form displays exact BDT amount and merchant/personal number from `monetization_settings`. Submitting validates `TrxID` uniqueness, creates `partner` + `boost_campaign (status = 'pending_review')` + `payment (status = 'pending')`, and returns `tracking_code`.
   - **Path B — SSLCommerz Gateway (when enabled in `/admin/monetization`):** Server creates `boost_campaign (status = 'pending_payment')` + `payment (gateway_tran_id)` and calls SSLCommerz Session API to redirect the merchant to hosted bKash/Nagad/Card checkout.
   - **SSLCommerz IPN Webhook (`POST /api/v1/webhooks/sslcommerz`):** Never trusts redirect query parameters. Server calls SSLCommerz Order Validation API with `val_id` + `store_id` + `store_passwd`, verifies exact `amount_bdt` and `currency === 'BDT'`, marks `payment = 'verified'`, and advances campaign to `pending_review` (or `active` directly if the partner is already `verified = true`).
4. **1-Click Admin Approval (`/admin/approvals`):**
   - Admin checks bKash/Nagad SMS against `sender_number`, `amount_bdt`, and `trx_id`.
   - Clicking **Approve & Publish** runs a single Neon SQL transaction:
     1. Re-verifies slot capacity (`active < max_slots_per_district`).
     2. Marks `payment.status = 'verified'`, `verified_by`, `verified_at`.
     3. Marks `partner.verified = true`, `boost_campaign.status = 'active'`, `starts_at = NOW()`, `ends_at = NOW() + duration_days`.
     4. Writes an immutable `audit_logs` record.
   - Within `<= 60` seconds (edge cache TTL), the business card appears at the top of its district page.

### 5.3 Guarded Autonomous Workers (`/api/cron/*`)

- **`POST/GET /api/cron/lifecycle`** (Vercel Cron: daily `05 18 * * *` UTC = `00:05` Asia/Dhaka):
  1. `UPDATE boost_campaigns SET status = 'expired' WHERE status = 'active' AND ends_at <= NOW()`.
  2. `UPDATE boost_campaigns SET status = 'active' WHERE status = 'scheduled' AND starts_at <= NOW() AND ends_at > NOW()`.
  3. Find active campaigns expiring in `<= 7 days` (`reminder_7d_sent_at IS NULL`) and `<= 1 day` (`reminder_1d_sent_at IS NULL`); send optional email/webhook renewal notice (`RESEND_API_KEY` or `RENEWAL_WEBHOOK_URL`) and stamp reminder timestamps.
  4. Prune expired `admin_sessions` and deactivate expired `district_live_overrides`.
  5. Log metrics into `cron_runs`.
- **`POST/GET /api/cron/freshness`** (Vercel Cron: weekly Mondays `03:00` UTC + GitHub Actions/manual trigger):
  1. Scan all 64 district seed bundles for `lastVerified > 90 days` -> upsert deduplicated `autonomous_proposals` (`source = 'freshness_cron'`).
  2. Run timeout-guarded (`4s`) `HEAD` checks on active partner `website_url`s -> flag unreachable URLs in `autonomous_proposals` (`source = 'link_checker'`).
  3. If `monetization_settings.seasonal_spotlight.autoRotate === true`, compute the top 8 seasonal districts whose `bestMonths` include the current Bangladesh month and update `seasonal_spotlight`.
  4. Log metrics into `cron_runs`.
- **`POST/GET /api/cron/ai-refresh`** (Optional weekly/manual; skips gracefully when `GEMINI_API_KEY` is absent):
  1. Reads up to `5` highest-priority open `user_report` or `freshness_cron` tickets.
  2. Generates bilingual (`en` + `bn`) structured override drafts conforming to `district_live_overrides` schema and inserts them into `autonomous_proposals` (`source = 'ai_drafter'`, `status = 'open'`) for Admin 1-click approval. Never writes directly to live overrides without human sign-off.
- **User Outdated Reports Integration (`/api/report`):**
  - Existing user report submissions write directly into `autonomous_proposals` (`source = 'user_report'`) when `DATABASE_URL` is configured (falling back cleanly to existing edge response when DB is absent), surfacing immediately in `/admin/districts` and `/admin/autonomy`.

---

## 6. Security, Privacy & Operational Controls

| Control                         | Implementation                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin Authentication**        | Salted Node `crypto.scryptSync` password hashing (`N=16384, r=8, p=1`), `crypto.timingSafeEqual` verification, 32-byte cryptographically random session tokens stored hashed (`SHA-256`) in `admin_sessions`, `HttpOnly; Secure; SameSite=Lax; Path=/` cookies (`7d` idle / `30d` max).                                                                                                                   |
| **Brute-Force & Rate Limiting** | Account lockout (`15 min` after `5` failed logins on `admin_users.locked_until`) + sliding-window IP-hash rate limiter on `/api/v1/admin/login`, `/api/v1/partner/apply`, and `/api/v1/track`.                                                                                                                                                                                                            |
| **RBAC Enforcement**            | Central `apps/web/src/middleware.ts` enforces valid session for all `/admin/**` and `/api/v1/admin/**` (except `/admin/login`), plus role checks: `finance` (approvals/monetization), `moderator` (campaigns/districts/autonomy), `super_admin` (all + admin user management).                                                                                                                            |
| **CSRF Protection**             | Strict `Origin` / `Referer` same-origin validation + signed CSRF token verified on every state-changing `POST`/`PATCH`/`DELETE` Admin request.                                                                                                                                                                                                                                                            |
| **Search & Crawler Isolation**  | `/admin/*` and `/api/*` return `X-Robots-Tag: noindex, nofollow, noarchive` and are excluded from `sitemap-index.xml` and Pagefind.                                                                                                                                                                                                                                                                       |
| **CSP & XSS Hygiene**           | Dynamic client slot renderer builds DOM nodes strictly via `document.createElement` + `textContent` (zero `innerHTML`) and validates URLs (`https:` / `tel:` only — rejects `javascript:` / `data:`). `vercel.json` & `_headers` enforce strict CSP; AdSense hosts (`pagead2.googlesyndication.com`, `googleads.g.doubleclick.net`) are allowed cleanly without breaking inline script hash verification. |
| **Cron & Webhook Security**     | `/api/cron/*` checks `Authorization: Bearer ${process.env.CRON_SECRET}` via constant-time comparison. `/api/v1/webhooks/sslcommerz` always validates via server-to-server SSLCommerz Validation API before trusting payment status.                                                                                                                                                                       |
| **Privacy-First Analytics**     | Zero third-party tracking cookies on `/api/v1/track`; IP addresses are never stored raw (only salted daily SHA-256 hashes for rate-limiting).                                                                                                                                                                                                                                                             |

---

## 7. Environment Variables & Vercel Configuration

Required/optional environment variables documented in `.env.example` (zero secrets committed to git):

- **Core DB & Auth:** `DATABASE_URL` (Neon pooled Postgres URL), `SESSION_SECRET` (32+ byte hex), `CRON_SECRET` (32+ byte hex), `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` (used only by one-time CLI `pnpm db:seed-admin`).
- **Optional Integrations (Zero-Error Graceful Fallback When Unset):** `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_SANDBOX` (`true`/`false`), `RESEND_API_KEY`, `RENEWAL_WEBHOOK_URL`, `GEMINI_API_KEY`.
- **`vercel.json`:** Defines Vercel Cron schedules (`/api/cron/lifecycle` daily, `/api/cron/freshness` weekly) and security/cache headers matching `apps/web/public/_headers`.

---

## 8. Error Handling & Testing Strategy

### 8.1 Error Handling & Fail-Open Rules

- **Missing or Sleeping Neon DB:** `getDb()` returns `null` when `DATABASE_URL` is unset (e.g., local static build, CI without DB, or offline tests); `/api/v1/placements` returns `{ ok: true, degraded: true, placements: {}, overrides: [], monetization: defaultSafeConfig }` (`HTTP 200`, short cache `s-maxage=15`) so public pages never error or fail Playwright/CI.
- **Database Write Errors:** Return clean JSON `{ ok: false, code, message }` (`400`/`409`/`429`/`503`) with explicit handling of PostgreSQL unique violation `23505` on duplicate `trx_id` ("This Transaction ID has already been submitted").
- **Invalid Partner URLs / Image URLs:** Validated with Zod (`https://` allowlist) on both client and server; broken partner images fall back cleanly to category placeholder icons.

### 8.2 Verification Matrix (Preserving All 10 Existing Gates + New Dynamic Suites)

1. **Unit & Repository Tests (`Vitest`):**
   - `packages/db`: Schema/migration sanity, password hash/verify + lockout state machine, slot capacity enforcement, duplicate `trx_id` rejection, atomic approval state transitions, lifecycle auto-expiry & 7d/1d renewal selection, fail-open `null` DB behavior.
   - `apps/web`: Middleware RBAC/CSRF/noindex tests, `/api/v1/placements` filtering & cache headers, `/api/v1/track` sanitization, `/api/v1/webhooks/sslcommerz` server-validation mock, `/api/cron/*` secret guard & execution metrics.
2. **Static & Security Gates (Existing 10 Gates Maintained):**
   - `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm validate:seed` (`64/64`), `pnpm audit:completeness -- --min-score=95` (`64/64` at `100/100`), `pnpm build` (`1,256+` static pages + serverless adapter output + Pagefind), `pnpm check:budget` (public district pages `< 4 KB` gz), `pnpm check:csp`.
3. **End-to-End & Accessibility Gate (`Playwright` + `@axe-core/playwright`):**
   - Existing `18` MVP E2E & axe-core checks continue passing untouched.
   - New E2E journeys (using a clean local test mode / seeded test DB or mockable test store in preview):
     - Merchant submits application on `/en/partner/apply` with bKash TrxID → receives Tracking Code → checks `/en/partner/status`.
     - Unauthenticated visit to `/admin` redirects cleanly to `/admin/login` with `X-Robots-Tag: noindex`.
     - Admin logs in → approves campaign on `/admin/approvals` → navigates to `/en/districts/comilla/` → verifies live `Featured Partner` card renders at the top of the target slot with `rel="sponsored noopener noreferrer"` and zero axe-core critical/serious violations.
     - Admin toggles AdSense/live district override → verifies live overlay updates on district page without rebuilding.
