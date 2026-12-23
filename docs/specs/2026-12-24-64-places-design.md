# 64 Places — Design Specification (v1.1)

Status: **v1.1 Ready for Final Approval** (incorporates technical, Bangladesh-domain, monetization, and multi-agent audit improvements).
Owner defaults in §1.3 apply unless overridden before Phase 0 kickoff.

---

## 1. Purpose, Scope & Success Criteria

### 1.1 Vision & Goal
A fast, lightweight, bilingual (**বাংলা / English**), creatively scroll-animated travel and heritage platform covering all **64 districts of Bangladesh** for both **Bangladeshi domestic travelers** and **foreign visitors**.

Each district answers everything a traveler needs in one cohesive, story-driven page:
- Must-visit places, iconic local foods ("what to eat"), traditions & culture, and regional specialties
- Official **GI (Geographical Indication) products**, **UNESCO World Heritage** & archaeological sites, and short histories
- Practical logistics: **distance from Dhaka**, **Dhaka departure hubs**, and **single- or multi-leg routes** (bus, train, plane, launch/ferry) with fares, durations, seasonal availability, and an *"Easiest Way"* recommendation
- Where to stay, **foreign-visitor essentials** (permits, ATMs, network, etiquette, Tourist Police), and offline-ready quick reference
- Architected from Day 1 for **future passive income** via a dual-track (foreign + domestic) monetization model

### 1.2 Success Criteria & Performance Budgets
| Metric | Target | Enforcement |
|---|---|---|
| Lighthouse Mobile Performance | ≥ 90 on every page template | Lighthouse CI gate |
| Largest Contentful Paint (LCP) | ≤ 2.5 s on throttled 4G | Lighthouse CI gate |
| Cumulative Layout Shift (CLS) | ≤ 0.10 (zero image/font shift) | Lighthouse CI gate |
| Interaction to Next Paint (INP) | ≤ 200 ms on mid-tier Android | Playwright + CI |
| Page JavaScript Budget | ≤ 150 KB gz (map island ≤ 250 KB, lazy) | Bundle size CI check |
| Hero Image Budget | ≤ 120 KB AVIF/WebP + blur placeholder | Asset check |
| Accessibility | WCAG 2.2 AA, `prefers-reduced-motion` | axe-core CI gate |
| V1 District Coverage | 10 Flagship full story guides + 54 Interactive Preview Mini-Pages (**zero dead clicks**) | Content validator |
| Operating Cost at Launch | ≤ \$20/month + domain | Capacity model §5.4 |
| Editor Independence | Non-developer adds/updates districts via CMS with zero code | CMS acceptance test |

### 1.3 Working Defaults (Configurable by Owner)
- **Audience:** Equal first-class experience for Bangladeshi travelers and foreign visitors (bilingual `/bn/` + `/en/` from Day 1).
- **Budget:** ≤ \$20/month hosting/services at launch, scaling cleanly on traffic spikes.
- **Content Workflow:** AI-assisted research/drafting + dual-source verification + **mandatory human approval** before publish. Photos are original, explicitly permissioned, or verified CC-licensed with attribution.
- **Brand:** Working title **64 Places** (brand strings centralized in one config file for instant rename if desired).

### 1.4 Explicit Non-Goals (V1)
User accounts/auth, user-generated reviews/comments, direct payment/booking checkout, native mobile apps, live real-time bus/train seat APIs, AI chatbot. *(Deferred to Phase 4.)*

---

## 2. High-Level System Architecture

```mermaid
flowchart LR
  Editor[Editors] --> CMS[(Sanity CMS)]
  CMS -- "debounced webhook" --> CI[GitHub Actions Build + QA]
  Seed[(Local JSON Fixtures)] -. "dev / CI mode" .-> CI
  CI --> Static[Static Site: Astro + React Islands + Pagefind]
  Static --> Pages[Cloudflare Pages + CDN + WAF]
  Media[Sanity Assets] --> ImgCDN[Cloudflare R2 / Image Cache]
  ImgCDN --> User[Visitors + Offline PWA]
  Pages --> User
  User --> LiveWorker[Edge Worker: /api/live weather + FX]
  LiveWorker --> LiveKV[(Cloudflare KV Cache + Fallback)]
  LiveWorker -. "TTL miss" .-> ExtAPI[Open-Meteo + FX API]
  User --> EdgeAPI[Edge Functions: /go/:id + /api/contact + /api/report]
  EdgeAPI --> D1[(Cloudflare D1 / KV: Click Logs & Leads)]
  Cron[Weekly Cron: Stale Check + Link Audit + CMS Backup] --> Backup[(Git / R2 Backup + GitHub Issues)]
```

### 2.1 Key Architecture Decision Records (ADRs)
| ID | Decision | Rationale | Alternatives Rejected |
|---|---|---|---|
| **ADR-1** | **Astro (Static SSG + Islands)** + TypeScript | Ships near-zero JS by default; optimal for lightweight scroll-storytelling on 3G/4G mobile | Next.js (heavier hydration), WordPress (plugin bloat & security risk) |
| **ADR-2** | **React Islands** hydrated on visibility (`client:visible`) | Interactive map, route planner, flip cards load JS only when scrolled into view | Full SPA |
| **ADR-3** | **Adapter-decoupled `ContentSource`** (`LocalJsonContentSource` + `SanityContentSource`) | Eliminates vendor lock-in; enables 100% offline local dev, fast CI, and deterministic Playwright tests without live CMS keys | Direct Sanity GROQ calls inside templates |
| **ADR-4** | **Cloudflare Pages + Workers + KV/D1 + R2** | Global edge CDN, WAF, zero-egress R2 media caching, generous free tier | Self-managed VPS |
| **ADR-5** | **Edge Worker for Weather & FX** (instead of daily full rebuilds) | Protects Cloudflare's 500 builds/month limit; delivers 3h-fresh weather & 12h FX with KV stale-while-error fallback | Daily static site rebuilds |
| **ADR-6** | **Custom SVG 64-District Map** (landing) + lazy **MapLibre GL + OSM** (detail maps) | Instant interactive landing map with tiny bundle; zero Google Maps API billing | Google Maps |
| **ADR-7** | **CSS Scroll-Driven Animations + Lazy GSAP ScrollTrigger** | GPU compositor-only (`transform`, `opacity`), 60 FPS on budget Androids, auto-disabled under `prefers-reduced-motion` | Heavy WebGL/3D engines |
| **ADR-8** | **Pagefind Static Search + `searchAliases[]`** | Zero-server, offline-capable search supporting Bangla, English, AND Romanized **Banglish** queries (*"bogurar doi"*, *"sundorbon"*) | Paid Algolia at V1 |
| **ADR-9** | **Path-based i18n (`/en/...`, `/bn/...`)** + `hreflang` | First-class SEO for both English foreign queries and Bangla domestic queries | Client-side JS translation |
| **ADR-10** | **Self-hosted subsetted WOFF2 fonts** (2 Bangla weights max) + `size-adjust` | Keeps Bangla typography crisp without 400 KB+ font waterfalls or CLS jumps | Unsubsetted CDN web fonts |

### 2.2 Repository Layout
```text
64-places/
├─ apps/
│  ├─ web/                      # Astro static site + React islands
│  │  ├─ src/pages/[lang]/      # /en/* and /bn/* routes + /404 + /offline
│  │  ├─ src/components/        # ui/, story/, map/, route/, promo/, heritage/
│  │  ├─ src/islands/           # React interactive islands (map, route-calc, search)
│  │  ├─ src/styles/            # design tokens, typography, motion primitives
│  │  ├─ src/lib/content/       # ContentSource interface + local & sanity adapters
│  │  ├─ src/lib/               # i18n, seo, schema-org, analytics, routes
│  │  └─ public/                # manifest, service worker, subsetted fonts
│  └─ studio/                   # Sanity Studio schemas & editor roles
├─ packages/
│  ├─ schema/                   # Shared TypeScript types + Zod validators (contract)
│  └─ config/                   # Shared ESLint, TSConfig, Tailwind preset
├─ functions/                   # Cloudflare Workers: /api/live, /go/:id, /api/contact, /api/report
├─ data/seed/                   # Validated JSON fixtures (10 flagships + 54 previews)
├─ scripts/                     # Stale-content checker, link auditor, Sanity backup, distance helper
├─ tests/                       # Vitest unit, Playwright e2e, axe a11y, Lighthouse budgets
├─ docs/                        # specs/, plans/, adrs/, content/ (guide, sources, licenses)
└─ .github/workflows/           # CI, preview deploys, weekly maintenance & backup crons
```

---

## 3. Domain Data Model (`packages/schema`)

All user-facing text fields use `{ en: string, bn: string }`. Every document carries a language-neutral `slug`, `updatedAt`, and `searchAliases: string[]` (Bangla + English + Banglish phonetic terms).

### Core Entities
1. **`District`**: `slug`, `name`, `division` (1 of 8), `tier` (`"flagship" | "preview"`), `tagline`, `knownFor[]`, `distanceFromDhakaKm`, `coordinates`, `heroMedia`, `introStory`, `bestMonths[]`, `climateSummary`, `foreignVisitorInfo`, `nearbyDistrictSlugs[]`, `searchAliases[]`.
2. **`ForeignVisitorInfo`** *(embedded on District & overridable on Place)*:
   - `permitRequired: boolean` (e.g., `true` for Bandarban, Rangamati, Khagrachari, Sundarbans)
   - `permitDetails?: LocalizedText` (step-by-step clearance authority, lead time, required docs)
   - `atmAndCashNote: LocalizedText` (card vs cash/bKash reality)
   - `networkCoverage: LocalizedText` (Grameenphone/Robi/Teletalk signal notes)
   - `etiquetteAndSafety: LocalizedText` (dress code, religious/indigenous community respect, monsoon/cyclone notes)
   - `touristPoliceContact: string`
3. **`Route`** *(supports single-leg & multi-leg Bangladesh journeys)*:
   - `id`, `districtSlug`, `origin` (default `"dhaka"`), `summaryMode` (`"bus" | "train" | "air" | "launch" | "multi"`), `easiestBadge: boolean`, `totalDistanceKm`, `totalDurationMin: { min, max }`, `totalFareBdt: { min, max }`, `seasonalMonths?: number[]` (e.g., Saint Martin's ships Nov–Mar), `tips`, `bookingLinks[]` (e.g., `eticket.railway.gov.bd`, airlines, verified bus portals), **`lastVerified: ISO-Date` (required)**.
   - **`legs[]`**: ordered array of `{ mode, fromHub, toHub, operators[], durationMin, fareBdt, note }` — captures real Dhaka departure hubs (Kamalapur, Sadarghat, Gabtoli, Sayedabad, Mohakhali, HSIA) and transfers (e.g., Dhaka → Chattogram air + Chattogram → Bandarban bus).
4. **`Place`**: `slug`, `districtSlug`, `name`, `category` (`nature | heritage | religious | beach | hill | haor | museum | island`), `coordinates`, `story`, `entryFeeBdt`, `openingHours`, `bestMonths[]`, `unescoFlag`, `safetyNote`, `media[]`, `searchAliases[]`.
5. **`Food`**: `slug`, `districtSlug`, `name`, `description`, `priceRangeBdt`, `seasonality`, `whereToTry[]` (verified eateries), `media`, `searchAliases[]`.
6. **`Product` (GI & Craft)**: `slug`, `districtSlug`, `name`, `giCertified: boolean`, `giRegistrationNote` (verified against Bangladesh DPDT list), `craftStory`, `whereToBuy`, `priceRangeBdt`, `media`, `searchAliases[]`.
7. **`Tradition` / `Story` / `Heritage` / `Itinerary` / `Event`**: structured localized narratives, Bangla/Gregorian festival calendars, and 1/2/3-day linked itineraries.
8. **`Stay`**: `id`, `districtSlug`, `name`, `tier` (`budget | mid | luxury | eco-resort`), `area`, `priceBandBdt`, `bookingUrl`, `isSponsored: boolean`, `lastVerified`.
9. **`Partner` & `Promotion`** *(Monetization-ready from Day 1)*: `partnerId`, `placement` (`stay-slot | food-slot | gi-artisan | banner`), `districtSlugs[]`, `startsAt`, `endsAt`, `targetUrl`, `disclosureLabel` (`"Sponsored"` / `"প্রচারিত"` — mandatory), `active: boolean`.
10. **`MediaAsset`**: `url`, `alt: LocalizedText`, `credit`, `license` (`own | permissioned | cc-by | cc-by-sa | cc0`), `sourceUrl`, `width`, `height`, `blurDataUrl`.

### Publish Validation Rules (Enforced in Sanity + Zod CI)
- Both `en` and `bn` required on every flagship entity.
- Every image requires localized `alt` text and a valid `license` + `credit`.
- Coordinates must fall within Bangladesh geographic bounds (`lat 20.5–26.7`, `lng 88.0–92.7`).
- Every `Route` requires at least 1 leg and a valid `lastVerified` date.

---

## 4. Pages, UX, Motion & Visual System

### 4.1 V1 District Roster (Strictly District-Accurate)
- **10 Flagship Districts (Full Story-Scroll Guides):**
  1. **Dhaka** (Old Dhaka heritage, Sadarghat, Lalbagh, iconic food)
  2. **Cox's Bazar** (World's longest sea beach, Marine Drive, Himchari, Inani, Saint Martin's gateway)
  3. **Sylhet** (Tea valleys, Ratargul, Jaflong, Lalakhal, Satkora & Seven-Layer Tea)
  4. **Bandarban** (Nilgiri, Boga Lake, Nafakhum, indigenous cultures, Foreign Permit Guide)
  5. **Rangamati** (Kaptai Lake, Sajek gateway, Chakma heritage & textiles)
  6. **Khulna** (Sundarbans UNESCO World Heritage gateway, Chui Jhal culinary icon)
  7. **Bagerhat** (Historic Mosque City / Sixty Dome Mosque UNESCO World Heritage, Khan Jahan Ali)
  8. **Bogura** (Mahasthangarh ancient citadel, official GI Bogurar Doi)
  9. **Naogaon** (Somapura Mahavihara / Paharpur UNESCO World Heritage)
  10. **Patuakhali** (Kuakata sunrise-and-sunset sea beach, Rakhine heritage, launch route from Sadarghat)
- **Other 54 Districts (Interactive Preview Mini-Pages in V1):** Every district on the interactive map is clickable and opens a lightweight preview page showing division, distance from Dhaka, 3 signature highlights/GI tags, and a *"Suggest a local gem / Notify when full guide launches"* form — zero dead clicks.

### 4.2 Route Map
| Route (`/en/...` & `/bn/...`) | Purpose |
|---|---|
| `/` | Animated hero, interactive 64-district SVG map (division → district zoom), Flagship spotlight, "What to Eat" carousel, UNESCO & GI rail |
| `/districts` | Filterable 64-district explorer (division, season, terrain, transport mode, flagship/preview) |
| `/districts/[slug]` | Story-scroll guide: Hero → Live Weather/Season Pill → Why Go → Foreign Visitor Permit/Essentials (when applicable) → Must-See → What to Eat → Culture & Traditions → Heritage & GI → Where to Stay → **How to Get There (Multi-Leg Route Cards)** → Itineraries → Nearby Districts |
| `/places/[slug]`, `/food/[slug]`, `/products/[slug]` | Long-tail SEO detail pages |
| `/heritage`, `/gi-products`, `/food` | Cross-district discovery hubs |
| `/bangladesh-essentials` | Foreign & first-time visitor survival guide (Visa, Airport SIM, Cash/bKash, Permits, 999 & Tourist Police) |
| `/plan` | Interactive route & trip builder (localStorage saved trip, shareable URL query state) |
| `/about`, `/contact`, `/advertise`, `/sponsored-policy`, `/privacy`, `/404`, `/offline` | Trust, partner acquisition, and graceful fallback pages |

### 4.3 Motion & Visual System
- **Visual Identity:** "Delta Editorial" palette — river teal, paddy green, terracotta clay, monsoon ink, warm muslin cream, brass/gold accents; full light & dark mode via CSS custom properties (`tokens.css`).
- **Typography:** Bangla (`Hind Siliguri` or `Noto Sans Bengali`, subsetted WOFF2, weights 400 & 700) paired with Latin (`Plus Jakarta Sans` + display serif `Fraunces`/`Newsreader`). Mobile-first fluid scale, ≥ 44×44 px touch targets.
- **GPU Compositor Motion Rules:** Animate exclusively `transform` and `opacity` (and CSS Grid `0fr → 1fr` for accordions). Lazy-load GSAP ScrollTrigger only for desktop/capable story-scroll moments; disable heavy blur on `@media (prefers-reduced-transparency: reduce)`; disable motion under `@media (prefers-reduced-motion: reduce)`.
- **Empty & Error States:** Promotion slots collapse cleanly with zero layout gap when unbooked; live weather pill degrades silently to static `bestMonths` text if Open-Meteo/KV is unavailable; offline service worker caches visited flagship districts + `/offline` fallback.

---

## 5. Cross-Cutting Engineering: Freshness, Security, Scale & Monetization

### 5.1 Realistic Auto-Freshness Engine
| Data Type | Mechanism | Cadence | Fallback |
|---|---|---|---|
| Weather & Current Season Tip | Cloudflare Edge Worker (`/api/live?district=...`) → Open-Meteo | 3-hour edge + KV cache | Last good KV value → static `bestMonths` |
| BDT Exchange Rates (USD/EUR/GBP) | Cloudflare Edge Worker → Free FX API | 12-hour edge + KV cache | Last good KV value |
| Stale Route/Stay Audit | GitHub Actions cron checks `lastVerified > 90 days` | Weekly | Opens labeled GitHub Issue + email digest |
| Broken Link Audit | GitHub Actions link crawler | Weekly | Opens GitHub Issue |
| CMS Content Updates | Sanity webhook → **debounced/batched** CI rebuild (15 min cooldown) | On publish | Previous green Cloudflare deploy stays live |
| Crowdsource Freshness | *"Report outdated info"* button on every route/stay → `/api/report` | Real-time | Logs to D1/GitHub Issue for human review |

*Hard Rule: AI may draft descriptions or translations, but **never** auto-publishes factual fares, schedules, or safety/permit advice without human approval.*

### 5.2 Security & Disaster Recovery
- **Attack Surface:** Static HTML on CDN, no public DB or admin route; Sanity behind SSO + 2FA + RBAC.
- **Edge Protection:** Cloudflare WAF, Bot Fight Mode, sliding-window rate limits on `/api/*` and `/go/*`, Cloudflare Turnstile + honeypot + Zod validation on `/api/contact` and `/api/report`.
- **Headers:** Strict CSP (nonce/hash where needed), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **Safe Redirects:** `/go/:id` resolves partner destinations strictly from a signed/validated allow-list in KV/D1 (`rel="sponsored noopener noreferrer"`), preventing open-redirect abuse.
- **Disaster Recovery & Backups:** Weekly GitHub Action exports the full Sanity dataset (NDJSON) to private R2/encrypted archive; Cloudflare Pages keeps instant 1-click rollback to any previous deployment.

### 5.3 Capacity & Cost Estimation (Back-of-the-Envelope)
| Traffic Stage | Traffic Profile | Cloudflare Pages/Workers/KV | R2 Media Egress | Sanity CMS | Est. Monthly Cost |
|---|---|---|---|---|---|
| **Launch (V1)** | 5K–20K views/mo | Free tier (unlimited bandwidth, 100K Worker req/day) | \$0 (free 10 GB) | Free tier | **\$0 / mo** (+ domain) |
| **Growth (64 Districts)** | 150K views/mo | Free tier + Workers Paid (\$5/mo if >100K/day) | \$0 (zero egress) | Free tier | **\$0–\$10 / mo** |
| **Eid / Viral Spike** | 500K views/week (50K peak DAU, ~20 QPS peak) | Static CDN handles effortlessly; KV caches `/api/live` | \$0 egress | Protected by R2 cache | **\$5–\$20 / mo** |

### 5.4 Dual-Track Passive Income Architecture (Built in V1, Activated in Phase 3)
1. **Foreign Visitor Track:** Booking.com / Agoda hotel affiliates, **eSIM affiliates** (Airalo/Holafly on `/bangladesh-essentials` & district pages), travel insurance (SafetyWing), GetYourGuide/Viator tour links.
2. **Bangladeshi Domestic Track:** Labeled monthly **Featured Stay / Restaurant / Resort** slots (local onboarding via WhatsApp, invoiced via bKash/Nagad/bank transfer), verified local **Chander Gari / Boat / Guide** directory leads, local travel platforms (GoZayaan/ShareTrip/Shohoz), and **GI Artisan referrals** (authentic Bogurar Doi, Jamdani, Tangail Saree, Sylhet tea).
3. **Editorial Independence Rule:** Sponsored items always carry a mandatory `Sponsored / প্রচারিত` badge and occupy dedicated promo slots—never altering editorial "Must-See" or "Easiest Route" rankings.

---

## 6. Definition of Done (Quality Gates)
Every release must pass automated checks with attached terminal evidence:
1. `typecheck` + `eslint` + `prettier`
2. Unit tests (`Vitest`: Zod schemas, multi-leg route sorting, i18n helpers, `/go/:id` allow-list)
3. E2E tests (`Playwright`: 64-district map click, BN↔EN switch, Banglish/BN/EN search, route cards, offline mode, 404/fallback)
4. Accessibility audit (`axe-core`: 0 critical/serious violations)
5. Performance & bundle budgets (`Lighthouse CI`: Perf ≥ 90, LCP ≤ 2.5s, CLS ≤ 0.10, INP ≤ 200ms, JS ≤ 150 KB)
6. Security & link audit (`npm audit`, CSP/header verification, zero broken internal links)
7. Independent Reviewer sign-off against this spec.
