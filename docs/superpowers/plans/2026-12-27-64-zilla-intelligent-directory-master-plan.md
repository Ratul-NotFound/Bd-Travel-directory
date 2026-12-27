# 64 Places — Intelligent Bangladesh Directory & Point-by-Point 64-Zilla Data Collection Master Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `run_workflow` + `executing-plans` to implement this plan task-by-task and zilla-by-zilla. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform **64 Places** from a baseline seeded showcase into a complete, end-to-end, production-grade **Intelligent Bangladesh Travel & Local Directory** covering every one of the 64 zillas (`Z-01` to `Z-64`) with verified places, foods, named restaurants/sweet shops, multi-tier hotels/resorts, class-wise multi-modal Dhaka routes, intra-district local transport, fairs/festivals, history, GI crafts, and intelligent discovery, cost-calculation, and automated freshness engines.

**Architecture:** Astro 5 static edge delivery on Cloudflare Pages (`<= 150 KB` standard / `<= 250 KB` interactive gzipped JS) backed by a backward-compatible Zod v2 district bundle schema (`packages/schema`), Sanity CMS studio parity (`apps/studio`), a compact build-time directory index (`directory-index.json`) powering client-side intelligent discovery and route/budget calculators, Cloudflare Pages Functions (`/api/live` weather/FX, `/api/report` correction queue), and a deterministic zilla-by-zilla (`Z-01` → `Z-64`) multi-agent data verification pipeline gated by an automated `0–100` completeness auditor (`scripts/audit-completeness.ts`).

**Tech Stack:** Astro 5, TypeScript 5, Tailwind CSS, Zod, Vitest, Playwright + `@axe-core/playwright`, Pagefind, Cloudflare Pages Functions + KV, Sanity Studio, Sharp (`.webp` media optimization).

**Spec / Baseline:** Builds directly on `docs/specs/2026-12-24-64-places-design.md`, `apps/web/`, `packages/schema/`, and live commit `f74079a` (`feat/phase-1-mvp`).

---

## 1. Honest Baseline Audit vs. Production Directory Target

Live audit executed against all 64 JSON seed files in `data/seed/districts/` on `2026-12-27`:

| Quality Dimension                  |   Current Live Baseline (`f74079a`)   | Root Gap Identified                                                               |                                 Production Directory Target (64/64 Zillas)                                 |
| :--------------------------------- | :-----------------------------------: | :-------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------: |
| **Must-See Places (`places[]`)**   |          `138` (~2.1/zilla)           | 54 zillas have only 2 places; many share hero photo & offset GPS coords           |     **384–512+** (`6–8` flagship/major, `5+` every zilla) with real Upazila, real GPS, unique `.webp`      |
| **Signature Foods (`foods[]`)**    |            `128` (2/zilla)            | 40 zillas use a generic regional template for the 2nd food                        |            **256–384+** (`4–6` authentic local dishes/sweets per zilla, zero generic templates)            |
| **Named Restaurants & Eateries**   |            `130` (~1/food)            | Many use placeholder `"<District> Heritage Kitchen"`                              |   **384–640+** (`6–10` real named restaurants, sweet shops, tea cabins, bazaars w/ address & must-order)   |
| **Hotels & Resorts (`stays[]`)**   |           `78` (~1.2/zilla)           | 50+ zillas have only 1 stay; no multi-tier choice or amenities/addresses          |    **256–320+** (`4–5` per zilla spanning `budget`, `mid`, `luxury`/`eco-resort`, Parjatan/Rest House)     |
| **Dhaka Routes (`routes[]`)**      |            `131` (2/zilla)            | **54/64 zillas have `operators: []`**, missing seat-class fares & local last-mile | **192–256+** (All valid modes: Bus, Train, Launch, Air; real operators, class fares, schedules, last-mile) |
| **Local Intra-Zilla Transport**    |                `0/64`                 | Missing CNG, Easy-bike, Chander Gari, Boat/Trawler fare guidance                  |                **64/64** structured `localTransportGuide` + per-place `howToReachFromSadar`                |
| **Foreign & Safety Essentials**    |        `12/64` (`52` missing)         | Only 12 zillas have ATM, SIM, etiquette, permit, Tourist Police data              |            **64/64** complete `foreignVisitorInfo` + district hospital/police emergency numbers            |
| **Narrative Intro & History**      | `10/64` `introStory`, `5` `heritages` | 54 zillas lack rich `introStory`, `climateSummary`, & archaeological `heritages`  |    **64/64** `introStory`, `climateSummary`, `2+` `stories[]`, `2+` `traditions[]`, `1–3` `heritages[]`    |
| **Fairs, Festivals & Itineraries** |     `64` events, `64` itineraries     | 46 zillas use generic fair titles; itineraries cover only 2 stops                 |           **128+** specific local melas/festivals + **128+** realistic 1-day & 2-day itineraries           |
| **Intelligent System Layer**       |     Static cards + basic `/plan`      | No budget calculator, no smart zilla recommender, no directory quality gate       |        **Smart Discovery Engine + Route/Budget Calculator + Banglish Facet Search + Auto-Audit CI**        |

---

## 2. Global Constraints

- **Zero Schema Regression:** Preserve all existing `DistrictBundleSchema` required fields and keep `FLAGSHIP_SLUGS` (`10` districts) with `tier: "flagship"` and `54` districts with `tier: "preview"` so `scripts/validate-seed.test.ts` remains 100% green while all 64 districts render the upgraded full directory view.
- **Strict Performance Budget:** Every generated page must pass `pnpm.cmd check:budget` (`<= 150 KB` gzipped JS on standard routes, `<= 250 KB` on interactive `/plan` and `/discover` routes) and `pnpm.cmd check:csp` (zero `unsafe-inline`, all inline scripts SHA-256 hashed in `apps/web/public/_headers`).
- **Media Size & Licensing Discipline:** Every `.webp` file in `apps/web/public/images/photos/` MUST stay `< 380 KB` (hard gate `MAX_RASTER_BYTES = 409_600`), use verified CC-BY / CC-BY-SA / CC0 Wikimedia Commons (with valid `sourceUrl` and `credit`) or `own` license, and be logged in `docs/content/image-license-register.md`.
- **100% Bilingual Parity (`en` + `bn`):** Every user-visible string (place names, stories, restaurant addresses, fare notes, itineraries, UI controls) MUST have authentic English and natural Bangla—never machine-garbled transliterations or untranslated fallbacks.
- **Anti-Hallucination & Real-Entity Rule:** Never invent hotel names, restaurant names, bus/train operators, phone numbers, or GPS coordinates. Every entity collected during Zilla-by-Zilla sprints MUST be verified via `search_web` and recorded in `docs/content/sources/<slug>.md` (or `.json`) before merging into `data/seed/districts/`.
- **Monetization-Ready Separation:** Sponsored slots (`PromoSlot`, `isSponsored: true`, `PromotionSchema`) remain strictly disclosed and cleanly decoupled from editorial rankings so hotels, restaurants, and GI artisans can be onboarded for passive revenue without compromising traveler trust.

---

## 3. Review Focus (Critical Edge Cases Pinned by Tests)

1. **Placeholder / Templated Data Leakage:** No district may pass CI containing strings like `"Heritage Kitchen"`, `"Central Bazaar & Heritage Hotels"`, `"Editorial vector vista"`, or synthetic GPS offsets (`lat + 0.014`). Pinned by `scripts/audit-completeness.test.ts`.
2. **Duplicate / Broken Media Reuse:** Places inside the same district must not all point to the same `<slug>-hero.webp` once that zilla is marked `production-complete`, and every referenced image path must exist on disk `< 400 KB`. Pinned by `scripts/validate-seed.test.ts` and `scripts/audit-completeness.test.ts`.
3. **Impossible Transport Modes or Stale Fares:** Districts without an airport or active railway station must NEVER list fake direct `air` or `train` legs to their Sadar; multi-leg routes (`Train/Air to nearest hub -> Bus/CNG to Zilla`) must accurately show the transfer hub and `lastVerified <= 90 days` warning threshold. Pinned by `scripts/audit-completeness.test.ts` and `packages/schema/src/schema.test.ts`.
4. **Banglish, Spelling Variants & District Renames:** Queries like `"chittagong"`, `"comilla"`, `"jessore"`, `"bogra"`, `"barisal"`, `"koks bazar"`, `"kacchi"`, `"ilish"`, `"cox"` must resolve cleanly in both Pagefind and the Smart Discovery Engine. Pinned by `apps/web/src/lib/intelligence.test.ts`.
5. **Client JS Bundle Bloat from 64-Zilla Directory Payload:** Embedding full raw JSON of all 64 districts into HTML would blow past the 150 KB JS budget. The Smart Discovery & Cost Calculator MUST load a compact pre-aggregated static JSON asset (`/data/directory-index.json`, target `< 45 KB` gzipped) on demand with zero framework hydration bloat. Pinned by `scripts/check-bundle-budget.test.ts`.

---

## 4. Intelligent System Architecture Blueprint

```mermaid
flowchart TD
    subgraph Sources["1. Verified Knowledge & Live Feeds"]
        Web["Verified Sources\n(Railway, BIWTA, BTB, Wikimedia, Maps)"]
        Sanity["Sanity Studio CMS\n(Editorial & Partner Updates)"]
        Reports["Traveler Reports\n(/api/report Queue)"]
        OpenMeteo["Open-Meteo Weather\n& Open-ER FX APIs"]
    end

    subgraph Pipeline["2. Automated Data Quality & Build Pipeline"]
        Seed["64 Zilla JSON Bundles\n(data/seed/districts/*.json)"]
        Audit["Completeness Auditor\n(audit-completeness.ts >= 95/100)"]
        Build["Astro 5 SSG Build\n+ directory-index.json\n+ Pagefind EN/BN Index"]
        Gates["9-Gate CI + Weekly Freshness Cron\n(validate, lint, test, budget, CSP, e2e)"]
    end

    subgraph Edge["3. Cloudflare Pages Edge + Intelligent UI"]
        CDN["Static Edge Pages\n(1,200+ EN/BN District/Place/Food/Product URLs)"]
        LiveFn["Pages Function: /api/live\n(KV-Cached 3h Weather + 12h FX)"]
        Discover["Smart Discovery Engine\n(Where to Go by Season, Hours, Budget, Style)"]
        Calc["Smart Route & Cost Calculator\n(Multi-Modal Fares + BDT/USD/EUR/GBP)"]
        DirUI["District Directory View v2\n(Places, Restaurants, Hotels, Fares, Local Transport)"]
    end

    Web --> Seed
    Sanity --> Seed
    Reports --> Seed
    Seed --> Audit --> Build --> Gates --> CDN
    OpenMeteo --> LiveFn
    CDN --> Discover
    CDN --> Calc
    CDN --> DirUI
    LiveFn --> Discover
    LiveFn --> Calc
    LiveFn --> DirUI
```

### Scale & Capacity Profile (Target Production State)

- **Total Content Entities:** `64` districts, `~420` places, `~300` foods, `~450` restaurants/eateries, `~260` hotels/resorts, `~200` Dhaka routes, `~150` traditions, `~140` histories, `~128` festivals, `~80` heritage sites, `~128` itineraries, `~64` GI/local crafts (`~2,380+` structured bilingual records).
- **Generated Static Pages (EN + BN):** `~1,300+` pre-rendered HTML pages served from Cloudflare global edge (`< 50ms` TTFB, `99.9%+` availability, `$0` origin compute bottleneck up to millions of monthly views).
- **Compact Intelligence Payload:** `/data/directory-index.json` stores only indexed recommendation & fare-matrix fields (`slug`, `division`, `coords`, `distanceKm`, `bestMonths`, `tags`, `dailyBudgetBdt`, `routesSummary`, `topPlacesCount`, `permitRequired`, `qualityScore`) — `< 45 KB` gzipped.
- **Live Edge Caching:** `/api/live` uses Cloudflare KV (`3h` weather TTL, `12h` FX TTL, `7d` stale-while-error backup) with per-IP rate limiting and graceful offline fallback.

---

## 5. Schema v2 & Directory Data Model Extensions

All extensions in `packages/schema/src/entities.ts` and `apps/studio/schemas/` are **strictly optional/additive** during migration so `64/64` existing JSON files remain valid on Day 1, while `scripts/audit-completeness.ts` enforces strict v2 completeness per zilla as each zilla completes its collection sprint.

### 5.1 Additive Schema Contracts

| Schema                                                               | New Fields Added (All Bilingual Where User-Facing)                                                                                                                                                                                                                                                                                                                                                           | Purpose                                                                                                                         |
| :------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------ |
| **`DistrictSchema`**                                                 | `upazilas?: LocalizedText[]`, `localTransportGuide?: LocalizedText`, `dailyBudgetBdt?: { budget: NumericRange, mid: NumericRange, luxury: NumericRange }`, `emergencyContacts?: { touristPolice: string, districtHospital?: string, fireService?: string }`, `directoryTags?: Array<"nature" \| "heritage" \| "beach" \| "hill" \| "haor" \| "island" \| "food" \| "craft" \| "day-trip" \| "river-cruise">` | Powers Smart Discovery filters, intra-zilla transport fares, daily cost estimates, and emergency readiness                      |
| **`PlaceSchema`**                                                    | `upazila?: LocalizedText`, `address?: LocalizedText`, `howToReachFromSadar?: LocalizedText`, `recommendedDurationMin?: NumericRange`, `foreignEntryFeeBdt?: NumericRange`, `tags?: string[]`                                                                                                                                                                                                                 | Gives exact point-to-point directions from district Sadar, realistic visit time, and local vs. foreign entry fees               |
| **`RestaurantSchema`** _(new in `DistrictBundleSchema.restaurants`)_ | `id`, `districtSlug`, `name: LocalizedText`, `type: "restaurant" \| "sweet-shop" \| "street-food" \| "tea-cabin" \| "local-bazaar"`, `area: LocalizedText`, `address?: LocalizedText`, `coordinates?: Coordinates`, `signatureDishes: LocalizedText[]`, `pricePerPersonBdt: NumericRange`, `openingHours?: LocalizedText`, `isSponsored: boolean`, `lastVerified: IsoDate`, `searchAliases`                  | True end-to-end **Where to Eat Directory** with real named restaurants/sweet shops & future restaurant promo monetization slots |
| **`StaySchema`**                                                     | `address?: LocalizedText`, `coordinates?: Coordinates`, `amenities?: string[]`, `contactNote?: LocalizedText`, `distanceToCenterKm?: number`                                                                                                                                                                                                                                                                 | Upgrades Stays into a complete hotel & resort directory across Budget, Mid, Luxury, and Eco-Resort tiers                        |
| **`RouteSchema` & `RouteLegSchema`**                                 | `fareClasses?: Array<{ className: LocalizedText, fareBdt: NumericRange }>`, `departureWindow?: LocalizedText`, `localLastMile?: LocalizedText`                                                                                                                                                                                                                                                               | Displays exact seat-class fare tables (Non-AC, AC, Shovon Chair, Snigdha, Cabin) & last-mile CNG/Auto/Boat steps                |

### 5.2 The 12-Point Zilla Production Dossier Standard (`Quality Score >= 95/100`)

`scripts/audit-completeness.ts` grades every zilla out of **100 points**:

|  #  | Pillar                               | Points | Strict Pass Requirement (Production Grade)                                                                                                                                              |
| :-: | :----------------------------------- | :----: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | **District Overview & Essentials**   |   10   | `tagline`, `introStory`, `climateSummary`, `upazilas` (>=3), `foreignVisitorInfo`, `emergencyContacts`, `dailyBudgetBdt`                                                                |
|  2  | **Must-See Places Depth**            |   15   | `>= 5` verified places (`>= 6` for Flagship/Division HQ), each with real `upazila`, distinct non-synthetic `coordinates`, `howToReachFromSadar`, `openingHours`                         |
|  3  | **Unique Place Photography**         |   10   | At least `3+` distinct verified `.webp` images per district (no blind hero copy-paste across all places), all `< 380 KB`, valid CC/own license                                          |
|  4  | **Signature Foods Depth**            |   10   | `>= 3`–`4` authentic district-specific dishes/sweets (zero generic regional template text), each with BDT price range and verified food photo                                           |
|  5  | **Named Restaurants & Eateries**     |   12   | `>= 5` real named restaurants/sweet shops/tea cabins in `restaurants[]` with real road/bazaar `address`, `signatureDishes`, `pricePerPersonBdt`, zero `"Heritage Kitchen"` placeholders |
|  6  | **Multi-Tier Hotels & Stays**        |   10   | `>= 3` real named stays covering at least 2 distinct tiers (`budget` + `mid` or `luxury`/`eco-resort`), with `area`, `address`, `amenities`, and verified BDT band                      |
|  7  | **Multi-Modal Dhaka Routes & Fares** |   12   | `>= 2` verified Dhaka routes (all physically valid modes: Bus/Train/Launch/Air), non-empty `operators[]`, `fareClasses[]`, `departureWindow`, `lastVerified` <= 90 days                 |
|  8  | **Intra-Zilla Local Transport**      |   5    | Non-empty bilingual `localTransportGuide` covering CNG, Easy-bike, Rickshaw, Boat/Chander Gari fares inside the district                                                                |
|  9  | **History, Traditions & Heritages**  |   8    | `>= 2` `stories[]`, `>= 2` `traditions[]`, `>= 1` `heritages[]` (architectural, cultural, or archaeological)                                                                            |
| 10  | **Fairs, Festivals & Itineraries**   |   8    | `>= 1` specific non-generic local festival in `events[]` (with Bangla calendar & location) + `>= 1` multi-day `itineraries[]` referencing `>= 4` district `placeSlugs`                  |

---

## 6. Corporate Multi-Agent Task Distribution & Autonomous Pipeline

To achieve enterprise-grade accuracy without overwhelming a single context window or allowing hallucinated data, execution is split into **3 Specialized Pods** operating under strict pre/post-condition gates (`autonomous-task-planner`):

```mermaid
flowchart LR
    Coord["Coordinator / Tech Lead\n(Architecture, Merge, Release Gates)"]

    subgraph PodA["Pod A: Platform & Intelligence Engineering"]
        A1["Schema & Audit Engineer\n(Zod v2 + audit-completeness.ts)"]
        A2["UI & Directory Engineer\n(Restaurants, Fare Matrix, Local Transport UI)"]
        A3["Intelligence Engineer\n(Smart Recommender + Cost Calculator + Banglish Search)"]
    end

    subgraph PodB["Pod B: 8 Division Data Collection Squads (Z-01..Z-64)"]
        B1["Researcher Agent\n(search_web verified facts, GPS, operators, eateries, hotels)"]
        B2["Bilingual Author Agent\n(EN + BN JSON authoring per style-guide)"]
        B3["Media Sourcing Worker\n(Wikimedia CC .webp <= 350 KB + license register)"]
        B4["Fact-Check Reviewer Agent\n(Blocks placeholders, fake hubs, score < 95)"]
    end

    subgraph PodC["Pod C: QA & Release Gate"]
        C1["CI & E2E Verifier\n(9-gate suite + Live Browser Visual QA)"]
    end

    Coord --> PodA
    PodA --> PodB
    B1 --> B2 --> B3 --> B4
    PodB --> PodC
```

### Autonomous Zilla-by-Zilla Verification Loop (Executed for Each Zilla `Z-01` → `Z-64`)

1. **Pre-condition:** Current zilla JSON exists and passes baseline `validate:seed`; Division Research Brief loaded.
2. **Action (Atomic 1-Zilla or 2–4 Zilla Micro-Batch via `run_workflow` / `invoke_subagent`):**
   - Research real landmarks, GPS coordinates, real restaurants/sweet shops, real hotels, real Bangladesh Railway / Bus / BIWTA Launch / Airline operators & fares via `search_web`.
   - Save citations & verified facts to `docs/content/sources/<slug>.md`.
   - Fetch & compress unique Wikimedia Commons CC `.webp` photos (`<= 350 KB`) for new landmarks/foods; append attributions to `docs/content/image-license-register.md`.
   - Write enriched bilingual (`en`/`bn`) bundle into `data/seed/districts/<slug>.*.json`.
3. **Post-condition Verification:**
   - Run `pnpm.cmd validate:seed` → `0` schema/asset errors.
   - Run `pnpm.cmd audit:completeness -- --district=<slug>` → score **>= 95/100** (`0` placeholders, `0` synthetic coords, `0` empty operators).
   - Commit verified zilla/batch cleanly (`feat(data): complete Z-XX <slug> production directory dossier`).
4. **Failure / Rollback Heuristic:**
   - If `audit:completeness` `< 95` or `validate:seed` fails or a Wikimedia download fails/exceeds 400 KB: **halt that zilla**, log exact failing pillar, repair only the failing pillar (re-research or re-compress image), and re-verify before advancing to `Z-(n+1)`.

---

## 7. Complete Point-by-Point Zilla-by-Zilla Collection Ledger (`Z-01` to `Z-64`)

Every single district in Bangladesh is assigned a unique Zilla ID (`Z-01` → `Z-64`), grouped cleanly across **8 Division Sprints (`Sprint D1` → `Sprint D8`)**, with exact anchor landmarks, foods, transport modes, and current-to-target gaps to collect one by one.

### Sprint D1 — Dhaka Division (`13` Zillas: `Z-01` to `Z-13`)

|    ID    | Slug          | Zilla (EN / BN)         | Km  | Modes to Verify            | Priority Data Points to Collect (Places, Foods, Restaurants, Hotels, Fairs, History)                                                                                                                                                                                                        |
| :------: | :------------ | :---------------------- | :-: | :------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Z-01** | `dhaka`       | Dhaka / ঢাকা            |  0  | Metro/Urban + Hub          | Upgrade 3→8 places (Lalbagh, Ahsan Manzil, Parliament, Curzon Hall, Tara Masjid, Armenian Church, Sadarghat, Liberation War Museum); 6 foods + 10 iconic eateries (Haji Biriyani, Star Kabab, Beauty Boarding, Royal, Nanna, Fakruddin); 5 stays; full intra-city MRT/CNG guide             |
| **Z-02** | `narayanganj` | Narayanganj / নারায়ণগঞ্জ | 22  | Bus, Local Train           | 6 places (Panam Nagar, Folk Arts Museum, Goaldi Mosque, Hajiganj Fort, Sonakanda Fort, Zinda Park); Jamdani villages (Rupganj), Bosir Sweets; 5 restaurants; 3 stays; exact Gulistan/Jatrabari buses                                                                                        |
| **Z-03** | `munshiganj`  | Munshiganj / মুন্সীগঞ্জ    | 32  | Bus (Expressway)           | 5 places (Idrakpur Fort, Baba Adam Mosque, Arial Beel, Padma Bridge Mawa Point, Jagadish Chandra Bose Complex, Rampal Dighi); Mawa Padma Ilish, Bhagyakul Sweets; 5 Mawa/Sadar eateries; Padma Resort + 3 stays                                                                             |
| **Z-04** | `gazipur`     | Gazipur / গাজীপুর        | 36  | Train, Bus (BRT)           | 6 places (Bhawal National Park, Nuhash Polli, Bhawal Rajbari, Bangabandhu Safari Park, Turag Waterfront, Kaliganj); Jackfruit, Duck Bhuna; 5 eateries; 4 eco-resorts/stays (Bhawal, Sarah, Chuti, BRAC CDM)                                                                                 |
| **Z-05** | `narsingdi`   | Narsingdi / নরসিংদী     | 54  | Train, Bus                 | 5 places (Wari-Bateshwar, Parulia Shahi Mosque, Girish Chandra Sen Home, Dream Holiday Park, Baburhat Loom Market); Shibpur Lotkon, Chhana; 5 eateries; 3 stays; commuter & intercity trains + PPL/Chalanbil buses                                                                          |
| **Z-06** | `manikganj`   | Manikganj / মানিকগঞ্জ    | 62  | Bus (Gabtoli)              | 5 places (Baliati Palace, Teota Zamindar Bari, Aricha-Paturia Jamuna Ghat, Betila Palace, Matta Math); Jhitka Hazari Gur, River fish; 5 eateries; 3 stays; Selfi/Shubho Jatra/Paturia coaches                                                                                               |
| **Z-07** | `tangail`     | Tangail / টাঙ্গাইল       | 96  | Bus, Train                 | 6 places (Atia Mosque, 201 Dome Mosque, Madhupur National Park, Mohera Zamindar Bari, Karatia Zamindar Bari, Pathrail Tant Village); GI Porabari Chomchom, Madhupur Pineapple; 6 sweet shops/eateries (Gour Ghosh, Joykali); 4 stays; Nirala/Sokal Sondha buses + Bangabandhu Bridge trains |
| **Z-08** | `kishoreganj` | Kishoreganj / কিশোরগঞ্জ  | 118 | Train, Bus                 | 6 places (Nikli Haor, Itna-Mithamain-Austagram All-Weather Road, Jangal Bari Fort, Chandrabati Temple, Solakia Eidgah, Egarasindur Mosques); Austagram Cheese, Haor Boal/Pabda, Balish sweets; 5 eateries; 4 stays + haor boat rates                                                        |
| **Z-09** | `shariatpur`  | Shariatpur / শরীয়তপুর    | 128 | Bus (Padma Bridge), Launch | 5 places (Kartikpur Zamindar Bari, Rudrakar Math, Sureswar Darbar, Jajira Padma Shore, Burir Hat Mosque); Naria Padma Ilish, Bibikhana Pitha; 5 eateries; 3 stays; Padma Bridge express coaches + Sadarghat launches                                                                        |
| **Z-10** | `faridpur`    | Faridpur / ফরিদপুর       | 130 | Train (Padma Rail), Bus    | 5 places (Polli Kobi Jasimuddin Homestead, Tepakhola Lake, Pathrail Mosque, Kanaipur Shikder Bari, Padma River Research area); Khejur Gur, Patali, River Ilish; 5 eateries; 4 stays; Sundarban/Benapole/Nakshi Kantha Express + Golden Line                                                 |
| **Z-11** | `rajbari`     | Rajbari / রাজবাড়ী       | 136 | Train, Bus                 | 5 places (Godar Bazar Padma Bank, Goalanda Historic Ghat, Mir Mosharraf Hossain Complex, Kalyanpur Mosque, Baliakandi); Goalanda Steamer Chicken Curry, Rajbari Chomchom; 5 eateries; 3 stays; Madhumati/Sundarban Express + Souhardya buses                                                |
| **Z-12** | `madaripur`   | Madaripur / মাদারীপুর    | 138 | Bus (Padma Bridge), Launch | 5 places (Shokuni Lake, Mithapur Zamindar Bari, Auliapur Nilkuthi, Char-Muguria Eco-Zone, Senapati Dighi); Khejur Gur, Rasmalai, Chotpoti; 5 eateries; 3 stays; Sarbik/Chandradwip buses                                                                                                    |
| **Z-13** | `gopalganj`   | Gopalganj / গোপালগঞ্জ    | 165 | Bus (Padma Bridge), Train  | 5 places (Tungipara Complex & Baigar River, Orakandi Sri Dham, Barni Baor, Ulpur Zamindar Bari, Kotalipara Chandravarman Fort); Chital Kofta, Date Jaggery sweets; 5 eateries; 4 stays; Tungipara Express/Imad coaches + Padma rail link                                                    |

### Sprint D2 — Chattogram Division (`11` Zillas: `Z-14` to `Z-24`)

|    ID    | Slug           | Zilla (EN / BN)             | Km  | Modes to Verify                   | Priority Data Points to Collect                                                                                                                                                                                                                                                                                                                  |
| :------: | :------------- | :-------------------------- | :-: | :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Z-14** | `comilla`      | Cumilla / কুমিল্লা            | 97  | Bus, Train                        | 6 places (Shalban Vihara, Mainamati War Cemetery, Rupban Mura, Dharmasagar Dighi, Lalmai Hills, BARD Campus); GI Matri Bhandar Rasmalai, Khadi Cloth; 6 real eateries (Matri Bhandar, Bhagabati Pera, Diana); 4 stays; Tisha/Asia Line/Royal + Mahanagar trains                                                                                  |
| **Z-15** | `brahmanbaria` | Brahmanbaria / ব্রাহ্মণবাড়িয়া | 108 | Train, Bus                        | 5 places (Arifil Shahi Mosque, Ustad Alauddin Khan Sangeetangan, Kolla Shaheed Mazar, Titas Riverfront, Haripur Boro Bari); GI Chanamukhi (Adarsha Matri Bhandar), Titas Fish; 5 eateries; 3 stays; Mahanagar/Chattala/Titas Commuter                                                                                                            |
| **Z-16** | `chandpur`     | Chandpur / চাঁদপুর            | 112 | Launch (Sadarghat), Bus, Train    | 5 places (Boro Station Mohona — Padma/Meghna/Dakatia Confluence, Mini Cox's Bazar Char, Rupasha Zamindar Bari, Hajiganj Boro Mosque, Lohagorh Math); GI Chandpur Ilish, Aolad/One-Minute Ice Cream; 6 ghat eateries; 4 stays; MV Bogdadia/Sonar Tori/Imam Hasan launches                                                                         |
| **Z-17** | `lakshmipur`   | Lakshmipur / লক্ষ্মীপুর        | 138 | Bus, Launch                       | 5 places (Dalal Bazar Zamindar Bari, Khoashagar Dighi, Maju Chowdhury's Hat, Alexander Meghna Embankment, Kamalnagar); Ramgati Ilish, Buffalo Curd, Coconut-Betel sweets; 5 eateries; 3 stays; Jonaki/Econo/Dhaka Express                                                                                                                        |
| **Z-18** | `feni`         | Feni / ফেনী                 | 152 | Train, Bus                        | 5 places (Bijoy Singh Dighi, Muhuri Project Estuary, Shamsher Gazi Tunnel & Kella, Shiloa Stone Relics, Chand Gazi Mosque); Sonagazi Buffalo Curd, Khondol Sweets; 5 eateries; 4 stays; Star Line/Ena + Chattogram trains                                                                                                                        |
| **Z-19** | `noakhali`     | Noakhali / নোয়াখালী         | 158 | Train, Bus, Launch (Hatiya)       | 6 places (Nijhum Dwip National Park, Bajra Shahi Mosque, Gandhi Ashram, Musapur Closure, Maijdee Boro Dighi, Hatiya Island); Coconut Duck Curry, Kholapitha, Hatiya Buffalo Curd; 5 eateries; 4 stays; Upakul Express, Ekushey Bus, MV Tashrif/Farhan launches                                                                                   |
| **Z-20** | `chattogram`   | Chattogram / চট্টগ্রাম        | 248 | Air, Train, Bus                   | 8 places (Patenga Beach, Foy's Lake, Ethnological Museum, War Cemetery, Sitakunda Chandranath Hill, Khoiyachora/Napaiyachora Falls, Guliakhali Beach, Parki Beach); Mezban Beef, Kala Bhuna, Durus Kura, Bella Biscuit; 8 famous eateries (Mezban Haile Aiyun, Zaman, Barcode, Sadia's); 6 stays; Subarna/Sonar Bangla/Cox's Bazar Express + Air |
| **Z-21** | `khagrachari`  | Khagrachari / খাগড়াছড়ি      | 272 | Bus (Direct) + Sajek Gateway      | 6 places (Alutila Mysterious Cave, Risang Waterfall, Tareng Viewpoint, Horticulture Park Hanging Bridge, Debota Pukur, Sajek Gateway via Dighinala); Bamboo Chicken, Mundi, Hebang; 5 eateries (System Restaurant, Peda Ting Ting); 4 stays + Chander Gari rates                                                                                 |
| **Z-22** | `rangamati`    | Rangamati / রাঙামাটি        | 305 | Bus (Direct)                      | Upgrade 3→7 places (Kaptai Lake, Hanging Bridge, Shuvolong Waterfall, Rajban Vihara, Polwel Park, Kaptai Kayak Club, Sajek Valley); Bamboo Chicken, Kaptai Chapila Fry, Chakma Pazon; 6 eateries (Peda Ting Ting, Mejang, Sabarang); 5 stays + lake engine-boat fare matrix                                                                      |
| **Z-23** | `bandarban`    | Bandarban / বান্দরবান        | 316 | Bus (Direct/Chattogram)           | Upgrade 3→7 places (Nilgiri, Nilachal, Boga Lake, Nafakhum, Golden Temple, Meghla, Chimbuk/Debotakhum); Marma Mundi, Bamboo Shoot Curry, Nappi; 6 eateries; 5 stays (Sairu, Hillview, Parjatan) + Chander Gari union fare card + foreign DC permit guide                                                                                         |
| **Z-24** | `coxs-bazar`   | Cox's Bazar / কক্সবাজার      | 390 | Air, Train (Cox's Bazar Exp), Bus | Upgrade 3→8 places (Inani, Himchari, Marine Drive, Saint Martin's Island, Maheshkhali Adinath, Ramu Buddhist Temples, Sonadia, Radiant Fish World); Loitta Fry, Rupchanda Grill, Shutki Bhorta, Coral Fish; 8 named eateries (Poushee, Jhaubon, Mermaid, EFC); 6 stays; Biman/US-Bangla + Cox's Bazar/Parjotak Express + Green Line/Saint Martin |

### Sprint D3 — Sylhet Division (`4` Zillas: `Z-25` to `Z-28`)

|    ID    | Slug          | Zilla (EN / BN)          | Km  | Modes to Verify                    | Priority Data Points to Collect                                                                                                                                                                                                                                                                                                                   |
| :------: | :------------ | :----------------------- | :-: | :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Z-25** | `habiganj`    | Habiganj / হবিগঞ্জ        | 148 | Train (Shaistaganj), Bus           | 5 places (Satchari National Park, Rema-Kalenga Sanctuary, Shankarpasha Shahi Mosque, Bithangal Akhra, Green Land Park); Satkora Beef, Estate Tea, Chunarughat Fish; 5 eateries; 4 stays (The Palace Luxury Resort + town hotels)                                                                                                                  |
| **Z-26** | `moulvibazar` | Moulvibazar / মৌলভীবাজার | 205 | Train (Sreemangal), Bus            | 7 places (Lawachara National Park, Madhabkunda Waterfall, Madhabpur Lake, Baikka Beel Bird Sanctuary, Ham Ham Waterfall, Manipuri Para, Tea Research Institute); Seven-Layer Tea (Nilkantha), Satkora Beef, Manipuri Thali, Joldungi Pineapple; 6 eateries (Panshi, Kutumbari, Nilkantha); 5 stays (Grand Sultan, Balishira, DuSai, Lemon Garden) |
| **Z-27** | `sylhet`      | Sylhet / সিলেট           | 245 | Air, Train, Bus                    | Upgrade 3→7 places (Ratargul Swamp Forest, Jaflong, Lalakhal, Bisnakandi, Sada Pathor Bholaganj, Hazrat Shah Jalal & Shah Paran Shrines, Malnicherra Tea Garden); Satkora Beef, Akhni, Shidal, Handesh Pitha; 7 eateries (Panshi, Pach Bhai, Woondal, Palki); 5 stays; Parabat/Jayantika/Upaban/Kalni + Air + Ena/Green Line                      |
| **Z-28** | `sunamganj`   | Sunamganj / সুনামগঞ্জ      | 312 | Bus (Direct) / Train to Sylhet+Bus | 6 places (Tanguar Haor, Niladri/Shaheed Siraj Lake, Jadukata River, Barikka Tila, Shimul Bagan, Hason Raja Museum); Haor Duck Bhuna, Pabda/Boal/Kalibaush, Dry Fish; 5 eateries + Houseboat meal packages; 4 stays + Tahirpur houseboat/wooden-boat fare table                                                                                    |

### Sprint D4 — Rajshahi Division (`8` Zillas: `Z-29` to `Z-36`)

|    ID    | Slug              | Zilla (EN / BN)                | Km  | Modes to Verify                      | Priority Data Points to Collect                                                                                                                                                                                                                                                                                           |
| :------: | :---------------- | :----------------------------- | :-: | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Z-29** | `sirajganj`       | Sirajganj / সিরাজগঞ্জ           | 135 | Bus, Train (Jamuna Bridge)           | 5 places (Rabindra Kachari Bari Shahjadpur, Hatikumrul Navaratna Temple, Jamuna Bridge Eco Park, China Badh / Crossbar-3, Eliot Bridge); Baghabari Ghee & Curd, Chhana Sweets; 5 eateries; 4 stays (Jamuna Resort + town); SI Enterprise/Abhi + Sirajganj Express                                                         |
| **Z-30** | `pabna`           | Pabna / পাবনা                  | 158 | Bus, Train (Ishwardi/Pabna)          | 5 places (Hardinge Bridge, Lalon Shah Bridge, Jor Bangla Temple, Tarash Rajbari, Suchitra Sen Memorial, Pabna Mental Hospital Heritage Gate); Pabna Shahi Ghee, Paradise Sweets, Kheer; 5 eateries; 4 stays (Ratnadweep Resort + town)                                                                                    |
| **Z-31** | `bogura`          | Bogura / বগুড়া                  | 197 | Bus, Train (Santahar/Bogura)         | Upgrade 3→6 places (Mahasthangarh Citadel, Behula's Gokul Medh, Vasu Vihara, Kherua Mosque, Nawab Bari Palace, Sariakandi Prem Jamuna Ghat); GI Bogurar Doi (Asia, Akbaria, Ruchita), Kotkoti, Aloo Ghati; 6 eateries (Akbaria Grand, Asia Sweet, Sherpur); 5 stays (Momo Inn, Naz Garden, Parjatan)                      |
| **Z-32** | `natore`          | Natore / নাটোর                 | 206 | Train, Bus                           | 5 places (Uttara Ganabhaban, Rani Bhabani Rajbari, Chalan Beel Halti Beel, Dayarampur, Patul Mini Cox's Bazar); GI Natore Kachagolla (Madhusudan Paul/Lal Bazar), Chalan Beel Fish; 5 eateries; 4 stays                                                                                                                   |
| **Z-33** | `joypurhat`       | Joypurhat / জয়পুরহাট            | 242 | Train, Bus                           | 5 places (Nandail Dighi, Barashivalaya Temple, Hinda-Kasba Shahi Mosque, Lakhma Rajbari, Pagla Dewan Memorial); Barind Curd, Duck Curry, Panchbibi Sweets; 5 eateries; 3 stays; Drutajan/Ekota/Chilahati Express                                                                                                          |
| **Z-34** | `rajshahi`        | Rajshahi / রাজশাহী             | 256 | Air, Train (Silk City/Banalata), Bus | 7 places (Puthia Temple Complex, Varendra Research Museum, Bagha Shahi Mosque, Padma Garden & T-Badh, Rajshahi University Campus, Silk Factories, Chhoto Kuthi); Kalai Ruti, GI Fazli/Himsagar Mango, Rajshahi Silk; 7 eateries (Rahmaniya, Master Chef, T-Badh Kalai Ruti); 5 stays (Grand Riverview, Parjatan, Warisan) |
| **Z-35** | `naogaon`         | Naogaon / নওগাঁ                 | 260 | Train (Santahar), Bus                | Upgrade 3→6 places (UNESCO Somapura Mahavihara Paharpur, Kusumba Shahi Mosque, Patisar Rabindra Kachari Bari, Dibor Dighi Pillar, Jagaddala Vihara, Dubalhati Rajbari); GI Katari Rice, Pera Sondesh (Mahendra/Kalitala); 5 eateries; 4 stays                                                                             |
| **Z-36** | `chapainawabganj` | Chapainawabganj / চাঁপাইনবাবগঞ্জ | 302 | Train (Banalata Exp), Bus            | 6 places (Choto Sona Mosque, Darasbari Mosque, Tahkhana Complex, Shah Niamatullah Mosque, Kansat Mango Market, Mahananda Riverfront); GI Khirsapat/Fazli Mango, Kalai Ruti, Shibganj Chomchom; 6 eateries; 4 stays                                                                                                        |

### Sprint D5 — Khulna Division (`10` Zillas: `Z-37` to `Z-46`)

|    ID    | Slug        | Zilla (EN / BN)      | Km  | Modes to Verify                           | Priority Data Points to Collect                                                                                                                                                                                                                                                                                                                                 |
| :------: | :---------- | :------------------- | :-: | :---------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Z-37** | `magura`    | Magura / মাগুরা       | 156 | Bus (Padma Bridge)                        | 5 places (Raja Sitaram Roy Palace Muhammadpur, Siddheshwari Math, Nabaganga Riverfront, Sreepur Zamindar Bari, Ichhamati Beel); Magura Rosmalai, Chhana, Nabaganga Fish; 5 eateries; 3 stays                                                                                                                                                                    |
| **Z-38** | `narail`    | Narail / নড়াইল       | 165 | Bus (Padma+Madhumati Bridge)              | 5 places (SM Sultan Complex & Shishushargo Boat, Arunima Resort Golf Club, Chitra Riverfront, Niribili Picnic Spot, Kalia Ancestral Heritage); Narail Pera Sandesh, Chitra River Fish; 5 eateries; 3 stays                                                                                                                                                      |
| **Z-39** | `jhenaidah` | Jhenaidah / ঝিনাইদহ  | 178 | Bus (Padma Bridge)                        | 5 places (Barobazar 15th-Century Mosques — Satgachhia/Golakata/Pathagar, Mallikpur Ancient Banyan Tree, Dholsamudra Dighi, Johon Dream Valley, Shailkupa Shahi Mosque); Kaliganj Sweets, Chui Beef; 5 eateries; 3 stays                                                                                                                                         |
| **Z-40** | `kushtia`   | Kushtia / কুষ্টিয়া     | 186 | Train, Bus                                | 6 places (Shilaidaha Rabindra Kuthibari, Lalon Shah Akhra Chheuria, Mir Mosharraf Hossain Homestead, Jhaudia Shahi Mosque, Renwick Dam, Hardinge Bridge South); GI Tiler Khaja, Kulfi Malai, Gorai Fish; 6 eateries (Jahu/Desh Tiler Khaja, Ashoka); 4 stays                                                                                                    |
| **Z-41** | `jashore`   | Jashore / যশোর       | 192 | Air, Train (Benapole Exp), Bus            | 6 places (Sagardari Michael Madhusudan Home, Gadkhali Flower Gardens, Eleven-Shiva Temple Abhaynagar, Chachra Shiv Mandir, Bharat Bhayna Mound, Benapole Land Port); Jamtola Sadek Golla, Khejur Nolen Gur, Chui Jhal; 6 eateries; 5 stays (Zabeer International, Parjatan)                                                                                     |
| **Z-42** | `khulna`    | Khulna / খুলনা        | 212 | Train (Sundarban/Chitra), Bus             | Upgrade 3→7 places (Sundarbans Karamjal/Harbaria Gateway, Dakshinadihi Rabindra Complex, Rupsha Bridge, Khulna Divisional Museum, Shaheed Hadis Park, 1971 Genocide Museum, Chuknagar); Abbas Hotel Chui Jhal Beef, Golda Chingri Malai, Sundarbans Honey; 7 named eateries (Abbas Hotel, Kamrul, Castle Salam); 5 stays (City Inn, Tiger Garden, Castle Salam) |
| **Z-43** | `chuadanga` | Chuadanga / চুয়াডাঙ্গা | 215 | Train, Bus                                | 5 places (Carew & Co. Darshana 1938 Heritage, Ghuldari Shahi Mosque, Mathabhanga Riverfront, Police Park, Alamdanga Railway Heritage); Black Bengal Goat Roast, Khejur Gur, Darshana Sweets; 5 eateries; 3 stays                                                                                                                                                |
| **Z-44** | `bagerhat`  | Bagerhat / বাগেরহাট  | 224 | Bus (Padma Bridge), Train (Khulna/Mongla) | Upgrade 3→6 places (UNESCO Sixty Dome Mosque, Khan Jahan Ali Shrine & Thakur Dighi, Nine Dome Mosque, Kodla Math, Mongla Port & Sundarbans Karamjal, Chunakhola Mosque); GI Bagda Chingri, Coconut Pitha, Duck with Coconut; 5 eateries; 4 stays                                                                                                                |
| **Z-45** | `meherpur`  | Meherpur / মেহেরপুর   | 258 | Bus                                       | 5 places (Mujibnagar Liberation Memorial & Mango Grove, Amjhupi Nilkuthi, Bhatpara Nilkuthi, Ballavpur Church, Bhairab River); Sabitri & Rasakadam Sweets, Himsagar Mango; 5 eateries (Basudeb/Boro Bazar); 3 stays                                                                                                                                             |
| **Z-46** | `satkhira`  | Satkhira / সাতক্ষীরা  | 262 | Bus (Padma Bridge)                        | 6 places (Kalagachia West Sundarbans, Tetulia Shahi Mosque Tala, Prabajpur Mosque, Jessoreswari Kali Temple, Mozaffar Garden, Shyamnagar Hammam Khana); Famous Satkhira Ghosh Sandesh, Wild Mangrove Honey, Bagda Chingri; 6 eateries; 4 stays (Barsa, Mozaffar Garden)                                                                                         |

### Sprint D6 — Barishal Division (`6` Zillas: `Z-47` to `Z-52`)

|    ID    | Slug         | Zilla (EN / BN)       | Km  | Modes to Verify                      | Priority Data Points to Collect                                                                                                                                                                                                                                                                                                                                          |
| :------: | :----------- | :-------------------- | :-: | :----------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Z-47** | `barishal`   | Barishal / বরিশাল     | 178 | Launch (Sadarghat), Bus (Padma), Air | 7 places (Guthia Baitul Aman Mosque, Durga Sagar Dighi, Oxford Mission Epiphany Church, Lakutia Zamindar Bari, Kirtankhola Riverfront, Miah Bari Mosque, Bibipukur); Barishal Ilish, Amra/Guava, Shashi/Gouranadi Curd; 6 eateries (Handi, Garden Inn, Gouranadi Dadhi); 5 stays (Grand Park, Arena, Sedona) + Luxury Launch fleet (Sundarban/Suravi/Parabat/Green Line) |
| **Z-48** | `bhola`      | Bhola / ভোলা          | 195 | Launch (Sadarghat/Ilisha), Ferry     | 6 places (Monpura Island, Char Kukri Mukri Sanctuary, Jacob Watchtower Charfasson, Dhal Char, Tarua Sea Beach, Bir Shreshtha Mostafa Kamal Museum); Iconic Raw Buffalo Curd (Mahish Dahi), Meghna Ilish; 5 eateries; 4 stays                                                                                                                                             |
| **Z-49** | `jhalokathi` | Jhalokathi / ঝালকাঠি  | 196 | Launch, Bus (Padma)                  | 5 places (Bhimruli Floating Guava Market, Kirtipasha Zamindar Bari, Galua Paka Mosque, Sujabad Fort, Dhanshiri River & Gabkhan Channel); Bhimruli Guava, Hog-Plum, Shital Pati craft; 5 eateries + canal boat hire fares; 3 stays                                                                                                                                        |
| **Z-50** | `pirojpur`   | Pirojpur / পিরোজপুর    | 205 | Launch (Hularhat), Bus (Padma)       | 5 places (Atghar-Kuriana Floating Market, Nail-Free All-Wood Momin Mosque, Rayerkathi Rajbari, Baleshwar Riverfront, Swarupkathi Timber/Boat Yards); Guava, Sandhya River Ilish, Coconut Pitha; 5 eateries; 3 stays                                                                                                                                                      |
| **Z-51** | `patuakhali` | Patuakhali / পটুয়াখালী | 215 | Bus (Padma+Payra Bridge), Launch     | Upgrade 3→7 places (Kuakata Sunrise-Sunset Beach, Fatrar Char Mangrove, Gangamati Reserved Forest, Misripara Rakhaine Buddhist Temple, Red Crab Island, Sonar Char, Lebur Char); Grilled Rupchanda/Coral, Crab Fry, Rakhaine Mundi; 6 eateries; 5 stays (Sikder Resort, Graver Inn, Parjatan)                                                                            |
| **Z-52** | `barguna`    | Barguna / বরগুনা       | 248 | Launch, Bus (Padma)                  | 5 places (Subhoshondha Sea Beach, Tengragiri Eco-Park, Bibichini Shahi Mosque, Taltali Rakhaine Para, Haringhata Forest); Payra Ilish, Rakhaine cuisine, Chui fish; 5 eateries; 3 stays                                                                                                                                                                                  |

### Sprint D7 — Rangpur Division (`8` Zillas: `Z-53` to `Z-60`)

|    ID    | Slug          | Zilla (EN / BN)          | Km  | Modes to Verify                        | Priority Data Points to Collect                                                                                                                                                                                                                                                    |
| :------: | :------------ | :----------------------- | :-: | :------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Z-53** | `gaibandha`   | Gaibandha / গাইবান্ধা     | 262 | Train (Lalmoni/Rangpur), Bus           | 5 places (Friendship Centre Terracotta Campus, Balashi Ghat, Bardhan Kuthi, SKS Inn, Mirer Bagan Shahi Mosque); Iconic Gaibandha Rasamanjari (Ramesh/Station Rd), River Fish; 5 eateries; 4 stays (SKS Inn + town)                                                                 |
| **Z-54** | `rangpur`     | Rangpur / রংপুর           | 305 | Train, Bus, Air (via Saidpur)          | 6 places (Tajhat Palace Museum, Begum Rokeya Memorial Pairaband, Carmichael College Heritage, Vinnya Jagat, Teesta Bridge Kaunia, Nisbetganj Shataranji Village); GI Haribhanga Mango, GI Shataranji Craft, Shidal Bhorta; 6 eateries; 5 stays (Grand Palace, Parjatan, Tilottoma) |
| **Z-55** | `kurigram`    | Kurigram / কুড়িগ্রাম       | 325 | Train (Kurigram Exp), Bus              | 5 places (Chilmari Brahmaputra Port, Chandamari Mosque, Dharla Bridge Riverfront, Pangeswari Temple, Ulipur Munshibari); Brahmaputra Fish, Kheer Mohan, Bhawaiya heritage; 5 eateries; 3 stays                                                                                     |
| **Z-56** | `dinajpur`    | Dinajpur / দিনাজপুর       | 336 | Train (Ekota/Drutajan/Panchagarh), Bus | 7 places (Kantajew Terracotta Temple, Ramsagar National Park, Nayabad Mosque, Dinajpur Rajbari, Swapnapuri, Singra Sal Forest, Sura Mosque); GI Kataribhog Polao, Bedana/Madraj Lichu, Papad; 6 eateries (Rustom, Bhojon Bilash); 4 stays (Parjatan, Mrigoya, Unique)              |
| **Z-57** | `lalmonirhat` | Lalmonirhat / লালমনিরহাট | 342 | Train (Lalmoni/Burimari Exp), Bus      | 5 places (Teesta Barrage Dalia, Tin Bigha Corridor, 69 AH Lost Mosque Panchagram, Kakina Rajbari, Tushbhandar Zamindar Bari); Teesta Bairali Fish, Shidal, Pelka; 5 eateries; 3 stays                                                                                              |
| **Z-58** | `nilphamari`  | Nilphamari / নীলফামারী   | 355 | Air (Saidpur Airport), Train, Bus      | 5 places (Nilsagar Bird Sanctuary, Chini Mosque Saidpur, 1870 Railway Workshop, Teesta Irrigation Canal, Dimla); Saidpur Charcoal Kabab & Paratha, Pelka; 6 eateries; 4 stays (Equilibrium, Saidpur Plaza)                                                                         |
| **Z-59** | `thakurgaon`  | Thakurgaon / ঠাকুরগাঁও     | 405 | Train, Bus                             | 5 places (200-Year Baliadangi Suryapuri Mango Tree, Jamalpur Zamindar Mosque, Raja Tanknath Palace Ranisankail, Fun City, Tangon Riverfront); Suryapuri Mango, Barind Duck, Shidal; 5 eateries; 3 stays                                                                            |
| **Z-60** | `panchagarh`  | Panchagarh / পঞ্চগড়       | 435 | Train (Panchagarh/Ekota/Drutajan), Bus | 6 places (Tetulia Dak Bungalow Kanchenjunga View, Banglabandha Zero Point, Flatland Tea Gardens, Bhitargarh 6th-C Citadel, Rocks Museum, Mirzapur Shahi Mosque); Tetulia Organic Tea, Shidal, Duck Curry; 5 eateries; 4 stays (Kazi & Kazi, Tetulia Dak Bungalow)                  |

### Sprint D8 — Mymensingh Division (`4` Zillas: `Z-61` to `Z-64`)

|    ID    | Slug         | Zilla (EN / BN)       | Km  | Modes to Verify                          | Priority Data Points to Collect                                                                                                                                                                                                                                                                                                  |
| :------: | :----------- | :-------------------- | :-: | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Z-61** | `mymensingh` | Mymensingh / ময়মনসিংহ | 120 | Train, Bus (Ena)                         | 6 places (Shashi Lodge, Zainul Abedin Sangrahashala, Bangladesh Agricultural University Botanical Garden, Muktagachha Rajbari, Gouripur Lodge, Old Brahmaputra Riverfront); GI Muktagachha Gopal Pal Monda, Mymensingh Chhana & Duck; 6 eateries (Gopal Pal Monda, Sarinda, Avanti); 5 stays (Silver Castle, Amir International) |
| **Z-62** | `netrokona`  | Netrokona / নেত্রকোনা  | 160 | Train (Haor/Mohanganj), Bus (Birisiri)   | 6 places (Birisiri China Clay Hills & Blue Lake, Someshwari River, Ranikhong Hilltop Church, Susang Durgapur Rajbari, Birisiri Tribal Academy, Vijaypur Zero Point); Giant Balish Misti (Gayanath Ghosh), Garo Cuisine, Haor Fish; 5 eateries; 4 stays (YWCA, Swarnakamal)                                                       |
| **Z-63** | `jamalpur`   | Jamalpur / জামালপুর    | 178 | Train (Teesta/Brahmaputra/Jamalpur), Bus | 5 places (Lauchapra Hill Border Spot, Gandhi Ashram Melandaha, Dayamoyee Temple, Jamuna Jetty Sarishabari, Hazrat Shah Jamal Shrine); GI Nakshi Kantha Craft, Jamalpur Millee (Pithali), Chhana Payesh; 5 eateries; 3 stays                                                                                                      |
| **Z-64** | `sherpur`    | Sherpur / শেরপুর       | 195 | Bus (Mohakhali)                          | 5 places (Gajni Obokash Garo Hills, Madhutila Eco Park, Ghaghra Laskar Mosque, Mai Shaheba Mosque, Ponaighor Zamindar Bari); GI Tulshimala Aromatic Rice, Sherpur Chhana Payesh; 5 eateries (Charu/Raghunath Bazar); 3 stays                                                                                                     |

---

## 8. Bite-Sized Implementation Roadmap (TDD Tasks 1–16)

### Phase A: Foundation, Schema v2 & Automated Completeness Gate (Tasks 1–3)

#### Task 1: Schema v2 Extensions (`packages/schema`) & Sanity Studio Parity (`apps/studio`)

**Files:**

- Modify: `packages/schema/src/entities.ts` (add `RestaurantSchema`, `FareClassSchema`, `EmergencyContactsSchema`, `DailyBudgetSchema`; extend `DistrictSchema`, `PlaceSchema`, `StaySchema`, `RouteSchema`, `DistrictBundleSchema`)
- Modify: `packages/schema/src/schema.test.ts`
- Create: `apps/studio/schemas/restaurant.ts`
- Modify: `apps/studio/schemas/index.ts`, `apps/studio/schemas/district.ts`, `apps/studio/schemas/place.ts`, `apps/studio/schemas/route.ts`, `apps/studio/schemas/stay.ts`

**Interfaces:**

- Produces: `Restaurant`, `RestaurantSchema`, `FareClass`, `FareClassSchema`, `DailyBudget`, `EmergencyContacts`, updated `DistrictBundleSchema` (backward-compatible with all 64 existing JSONs).

- [ ] **Step 1:** Write failing Zod unit tests in `packages/schema/src/schema.test.ts` validating `RestaurantSchema`, `FareClassSchema`, `localTransportGuide`, `dailyBudgetBdt`, `howToReachFromSadar`, and rejecting negative fares or missing bilingual fields.
- [ ] **Step 2:** Run `pnpm.cmd test packages/schema/src/schema.test.ts` → expected FAIL.
- [ ] **Step 3:** Implement additive Zod schemas in `packages/schema/src/entities.ts` and mirror them in `apps/studio/schemas/`.
- [ ] **Step 4:** Run `pnpm.cmd test` + `pnpm.cmd validate:seed` + `pnpm.cmd typecheck` → expected PASS (`64/64` existing files still pass).
- [ ] **Step 5:** Commit `feat(schema): add v2 directory fields for restaurants, fare classes, local transport, and budgets`.

#### Task 2: Automated 0–100 Completeness & Anti-Placeholder Auditor (`scripts/audit-completeness.ts`)

**Files:**

- Create: `scripts/audit-completeness.ts`
- Create: `scripts/audit-completeness.test.ts`
- Modify: `package.json` (add `"audit:completeness": "tsx scripts/audit-completeness.ts"`)

**Interfaces:**

- Consumes: `DistrictBundle` from `@64places/schema`, seed JSONs in `data/seed/districts/`.
- Produces: `scoreDistrictBundle(bundle, publicDir) -> { slug, score, maxScore: 100, passedProduction: boolean, gaps: string[], pillarScores: Record<string, number> }` and CLI flags `--district=<slug>`, `--division=<divName>`, `--min-score=<n>`.

- [ ] **Step 1:** Write failing tests in `scripts/audit-completeness.test.ts` verifying placeholder detection (`"Heritage Kitchen"`, `"Central Bazaar & Heritage Hotels"`, `"Editorial vector vista"`), synthetic coordinate offset detection, empty `operators[]` detection, image uniqueness check, and `>= 95` production pass scoring.
- [ ] **Step 2:** Run `pnpm.cmd test scripts/audit-completeness.test.ts` → expected FAIL.
- [ ] **Step 3:** Implement `scripts/audit-completeness.ts` implementing the exact 10-pillar / 100-point rubric from Section 5.2 and summary matrix output.
- [ ] **Step 4:** Run `pnpm.cmd test scripts/audit-completeness.test.ts` + `pnpm.cmd audit:completeness` (baseline report) → expected PASS.
- [ ] **Step 5:** Commit `feat(scripts): add 64-zilla 0-100 directory completeness and anti-placeholder auditor`.

#### Task 3: Compact Build-Time Directory Index Generator (`apps/web/src/lib/intelligence.ts`)

**Files:**

- Create: `apps/web/src/lib/intelligence.ts`
- Create: `apps/web/src/lib/intelligence.test.ts`
- Create: `apps/web/src/pages/data/directory-index.json.ts` (Astro static JSON endpoint generating `/data/directory-index.json` at build time)

**Interfaces:**

- Consumes: `getContentSource().listDistrictBundles()`.
- Produces:
  - `normalizeBanglishQuery(query: string): string` (handles `chittagong`↔`chattogram`, `comilla`↔`cumilla`, `jessore`↔`jashore`, `bogra`↔`bogura`, `barisal`↔`barishal`, `kacchi`↔`kachchi`, `ilish`↔`hilsa`, `cox`↔`coxs-bazar`).
  - `recommendDistricts(index, criteria: { month?: number, maxHours?: number, maxDailyBudgetBdt?: number, tags?: string[], permitFreeOnly?: boolean, query?: string }): RankedDistrictResult[]`.
  - `estimateTripBudget(districtIndexEntry, opts: { days: number, travelers: number, stayTier: "budget"|"mid"|"luxury", routeMode: string, fxRates?: { USD: number, EUR: number, GBP: number } }): TripCostBreakdown`.

- [ ] **Step 1:** Write failing Vitest unit tests in `apps/web/src/lib/intelligence.test.ts` covering Banglish normalization, season/time/budget/permit-free recommendation ranking, and multi-traveler BDT + USD/EUR/GBP budget estimation.
- [ ] **Step 2:** Run `pnpm.cmd test apps/web/src/lib/intelligence.test.ts` → expected FAIL.
- [ ] **Step 3:** Implement `intelligence.ts` and the static endpoint `apps/web/src/pages/data/directory-index.json.ts`.
- [ ] **Step 4:** Run `pnpm.cmd test` + `pnpm.cmd build` + verify `dist/data/directory-index.json` is `< 45 KB` gzipped → expected PASS.
- [ ] **Step 5:** Commit `feat(web): add intelligent directory index, Banglish recommender, and trip cost engine`.

---

### Phase B: Upgraded Directory UI & Intelligent Tools (Tasks 4–6)

#### Task 4: District Directory View v2 (`Restaurants`, `Class-Wise Fare Matrix`, `Local Transport`, `Interactive Tabs`)

**Files:**

- Create: `apps/web/src/components/directory/RestaurantsSection.astro` (filterable by type: Restaurant / Sweet Shop / Street Food / Tea Cabin)
- Create: `apps/web/src/components/directory/LocalTransportCard.astro` (intra-district CNG, Easy-bike, Boat/Chander Gari fares + Emergency Contacts)
- Modify: `apps/web/src/components/route/RouteSection.astro` (render `fareClasses[]` table, `departureWindow`, and `localLastMile` step + Cheapest/Fastest/Easiest toggle)
- Modify: `apps/web/src/components/story/DistrictFlagshipView.astro` (integrate `RestaurantsSection`, `LocalTransportCard`, Upazila pills, `howToReachFromSadar`, and interactive Place category filter chips)

- [ ] **Step 1:** Add component & rendering assertions in `tests/e2e/mvp.spec.ts` checking Restaurants section, Class-Wise Fare badges, Local Transport card, and zero axe-core violations.
- [ ] **Step 2:** Implement `RestaurantsSection.astro`, `LocalTransportCard.astro`, and upgrade `RouteSection.astro` + `DistrictFlagshipView.astro`.
- [ ] **Step 3:** Build, sync any rotated CSP inline hashes in `apps/web/public/_headers` via `pnpm.cmd check:csp`, and run `pnpm.cmd check:budget` + `pnpm.cmd test:e2e`.
- [ ] **Step 4:** Commit `feat(ui): add district restaurants directory, class-wise fare tables, and local transport guide`.

#### Task 5: Intelligent "Where Should I Go?" Smart Discovery Page (`/[lang]/discover/`)

**Files:**

- Create: `apps/web/src/pages/[lang]/discover.astro`
- Modify: `apps/web/src/components/layout/SiteHeader.astro` (add `Discover` / `খুঁজুন` link in navigation)
- Modify: `apps/web/public/_headers` (sync CSP hash if needed)

**Behavior:** Fetches `/data/directory-index.json` + optional `/api/live` weather/FX on demand; lets travelers pick **Month**, **Max Hours from Dhaka** (`<= 3h Day Trip`, `<= 6h Weekend`, `Any`), **Daily Budget (BDT)**, **Travel Style** (`Nature`, `Heritage`, `Beach`, `Hills`, `Haor`, `Food`, `GI Craft`), **Permit-Free Only**, and Banglish search — instantly ranking matching zillas with live fit score, cheapest/easiest transport badge, and direct links!

- [ ] **Step 1:** Write Playwright E2E test verifying `/en/discover/` and `/bn/discover/` filter & rank districts accurately with `0` console errors and `0` axe-core violations.
- [ ] **Step 2:** Implement `apps/web/src/pages/[lang]/discover.astro` using shared `intelligence.ts` logic (zero heavy dependencies).
- [ ] **Step 3:** Run `pnpm.cmd build`, `pnpm.cmd check:budget` (confirm `<= 250 KB` interactive budget), `pnpm.cmd check:csp`, and `pnpm.cmd test:e2e`.
- [ ] **Step 4:** Commit `feat(web): launch intelligent Where Should I Go discovery engine`.

#### Task 6: Smart Route & Trip Budget Calculator Upgrade (`/[lang]/plan/`)

**Files:**

- Modify: `apps/web/src/pages/[lang]/plan.astro` (upgrade saved trip builder with interactive **Travelers count**, **Days per zilla**, **Stay Tier** (`Budget`/`Mid`/`Luxury`), **Transport Mode selector**, itemized **BDT + live USD/EUR/GBP cost estimate** via `/api/live`, and shareable URL state).
- Modify: `apps/web/src/lib/trip-plan.ts` + `apps/web/src/lib/trip-plan.test.ts`

- [ ] **Step 1:** Add unit tests in `trip-plan.test.ts` for budget serialization/calculation across multi-zilla plans.
- [ ] **Step 2:** Implement upgraded calculator UI in `plan.astro` backed by `/data/directory-index.json` and `/api/live`.
- [ ] **Step 3:** Run `pnpm.cmd test`, `pnpm.cmd build`, `pnpm.cmd check:budget`, `pnpm.cmd check:csp`, `pnpm.cmd test:e2e`.
- [ ] **Step 4:** Commit `feat(plan): add live BDT/FX trip budget calculator and transport mode planner`.

---

### Phase C: Point-by-Point Zilla-by-Zilla Data Collection Sprints (Tasks 7–14)

Each Division Sprint executes **zilla-by-zilla** following the 4-stage Autonomous Verification Loop (Research via `search_web` → Source Log → Unique Wikimedia `.webp` Media → Bilingual JSON → `audit:completeness >= 95/100` → Atomic Commit):

- [ ] **Task 7 — Sprint D1: Dhaka Division (`Z-01` to `Z-13`, 13 Zillas)**
  - Execute in 4 verified micro-batches: `[Z-01..Z-03]`, `[Z-04..Z-06]`, `[Z-07..Z-09]`, `[Z-10..Z-13]`.
  - Gate: `pnpm.cmd audit:completeness -- --division=dhaka --min-score=95` exits `0`.
- [ ] **Task 8 — Sprint D2: Chattogram Division (`Z-14` to `Z-24`, 11 Zillas)**
  - Execute in 3 verified micro-batches: `[Z-14..Z-17]`, `[Z-18..Z-20]`, `[Z-21..Z-24]`.
  - Gate: `pnpm.cmd audit:completeness -- --division=chattogram --min-score=95` exits `0` (includes verified CHT DC foreign permit requirements for Bandarban, Rangamati, Khagrachari).
- [ ] **Task 9 — Sprint D3: Sylhet Division (`Z-25` to `Z-28`, 4 Zillas)**
  - Execute zilla-by-zilla: `Z-25 habiganj`, `Z-26 moulvibazar`, `Z-27 sylhet`, `Z-28 sunamganj`.
  - Gate: `pnpm.cmd audit:completeness -- --division=sylhet --min-score=95` exits `0`.
- [ ] **Task 10 — Sprint D4: Rajshahi Division (`Z-29` to `Z-36`, 8 Zillas)**
  - Execute in 2 verified micro-batches: `[Z-29..Z-32]`, `[Z-33..Z-36]`.
  - Gate: `pnpm.cmd audit:completeness -- --division=rajshahi --min-score=95` exits `0`.
- [ ] **Task 11 — Sprint D5: Khulna Division (`Z-37` to `Z-46`, 10 Zillas)**
  - Execute in 3 verified micro-batches: `[Z-37..Z-39]`, `[Z-40..Z-42]`, `[Z-43..Z-46]`.
  - Gate: `pnpm.cmd audit:completeness -- --division=khulna --min-score=95` exits `0` (includes Sundarbans Forest Department permit requirements on Khulna/Bagerhat/Satkhira).
- [ ] **Task 12 — Sprint D6: Barishal Division (`Z-47` to `Z-52`, 6 Zillas)**
  - Execute in 2 verified micro-batches: `[Z-47..Z-49]`, `[Z-50..Z-52]`.
  - Gate: `pnpm.cmd audit:completeness -- --division=barishal --min-score=95` exits `0` (includes Sadarghat launch fleet & Padma/Payra bridge coach comparisons).
- [ ] **Task 13 — Sprint D7: Rangpur Division (`Z-53` to `Z-60`, 8 Zillas)**
  - Execute in 2 verified micro-batches: `[Z-53..Z-56]`, `[Z-57..Z-60]`.
  - Gate: `pnpm.cmd audit:completeness -- --division=rangpur --min-score=95` exits `0`.
- [ ] **Task 14 — Sprint D8: Mymensingh Division (`Z-61` to `Z-64`, 4 Zillas)**
  - Execute zilla-by-zilla: `Z-61 mymensingh`, `Z-62 netrokona`, `Z-63 jamalpur`, `Z-64 sherpur`.
  - Gate: `pnpm.cmd audit:completeness -- --division=mymensingh --min-score=95` exits `0`.

---

### Phase D: Freshness Automation, Final Full-Site QA & Release Gate (Tasks 15–16)

#### Task 15: Automated Weekly Freshness, Stale-Route & Completeness CI Pipeline

**Files:**

- Modify: `.github/workflows/ci.yml` (add `pnpm run audit:completeness -- --min-score=95` gate)
- Modify: `.github/workflows/weekly-maintenance.yml` (add automated stale route report `> 90 days`, completeness regression check, and broken image verification)
- Modify: `docs/plans/board.md` (auto-updated 64-zilla completeness scorecard)

- [ ] **Step 1:** Run `pnpm.cmd audit:completeness -- --min-score=95` across all 64/64 districts → `64/64 PASS`.
- [ ] **Step 2:** Wire CI & weekly maintenance workflow checks and validate YAML syntax.
- [ ] **Step 3:** Commit `ci: enforce 64-zilla completeness and weekly freshness checks`.

#### Task 16: Final End-to-End Production Verification & Live Browser Walkthrough

- [ ] **Step 1:** Run full 10-gate verification suite:
      `pnpm.cmd format && pnpm.cmd lint && pnpm.cmd typecheck && pnpm.cmd test && pnpm.cmd validate:seed && pnpm.cmd audit:completeness -- --min-score=95 && pnpm.cmd build && pnpm.cmd check:budget && pnpm.cmd check:csp && pnpm.cmd test:e2e`.
- [ ] **Step 2:** Start live preview server (`astro preview --host 127.0.0.1 --port 4321`) and inspect via Browser QA across `/en/`, `/en/discover/`, `/en/plan/`, and sample zillas from all 8 divisions (EN + BN), confirming `0` console errors, `0` broken images, responsive desktop + mobile layouts, and working live calculators.
- [ ] **Step 3:** Generate final production release summary and present merge options (`finishing-a-development-branch`).
