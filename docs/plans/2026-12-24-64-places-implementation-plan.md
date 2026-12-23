# 64 Places — Implementation Plan & Corporate Multi-Agent Team (v1.1)

Companion to `docs/specs/2026-12-24-64-places-design.md` (v1.1).
**Hard Gate:** No product code or scaffolding starts until the Owner approves the v1.1 Design Spec.

---

## 1. Corporate Pod Organization (7 Sharp Roles)

Instead of 12 fragmented agents with heavy handoff friction, execution runs as **6 specialist engineering/editorial pods + 1 Independent QA, Security & Review Gate** (strict separation of duties: whoever writes code never self-approves it).

```mermaid
flowchart TD
  Owner[Owner / Product Owner] --> PM[Pod 1: Program Manager & Orchestrator]
  PM --> ARCH[Pod 2: Principal Architect & DevOps]
  PM --> DES[Pod 3: Design & Motion Director]
  PM --> FE[Pod 4: Frontend & SEO Engineer]
  PM --> DATA[Pod 5: CMS, Data & Edge Engineer]
  PM --> EDIT[Pod 6: Editorial & Cultural Research Pod]
  ARCH & DES & FE & DATA & EDIT --> GATE[Pod 7: Independent QA, Security & Code Review Gate]
  GATE -- "Verified + Evidence" --> PM
```

| Pod | Owns (Exclusive File Areas) | Core Inputs | Concrete Exit Criteria | Subagent Execution |
|---|---|---|---|---|
| **1. Program Manager (Orchestrator)** | `docs/plans/board.md`, sequencing, integration, owner escalations | Approved Spec | Phase sign-offs, clean merges, updated board | Main Orchestrator |
| **2. Principal Architect & DevOps** | Monorepo config, `packages/schema`, `packages/config`, `.github/workflows/`, backup scripts | Spec §2, §3, §5 | `lint`, `typecheck`, schema tests, CI & preview pipeline green | `self` (isolated worktree) |
| **3. Design & Motion Director** | `apps/web/src/styles/`, `apps/web/src/components/ui/`, SVG map art, motion primitives | Spec §4.3 | Token system, BN+Latin subsetted fonts, UI kit, a11y + 60 FPS proof | `self` (isolated worktree) |
| **4. Frontend & SEO Engineer** | `apps/web/src/pages/`, `apps/web/src/components/{story,map,route,promo}/`, `apps/web/src/islands/`, Pagefind, PWA, Schema.org/OG | Schema + Design Tokens + Seed JSON | All templates + islands pass Playwright, Lighthouse CI, Pagefind BN/EN/Banglish | `self` (isolated worktree) |
| **5. CMS, Data & Edge Engineer** | `apps/studio/`, `apps/web/src/lib/content/`, `functions/` (`/api/live`, `/go/:id`, `/api/contact`, `/api/report`), `scripts/` | Schema + Spec §5 | Local + Sanity adapters pass tests; Edge Workers pass TDD & fallback tests | `self` (isolated worktree) |
| **6. Editorial & Cultural Research Pod** | `data/seed/`, `docs/content/` (style guide, source logs, image license register) | Content Guide | 10 flagship districts + 54 preview records validated by Zod, dual-sourced, license-audited, human-review ready | `research` (verify) → `self` (author fixtures) |
| **7. Independent QA, Security & Review Gate** | `tests/` (Playwright e2e, axe a11y, Lighthouse CI, security/CSP checks), PR review reports | Completed Pod branches | Zero critical/serious a11y/security issues; spec compliance report with terminal evidence | `research` (review) + `self` (run tests) |

### 1.1 Corporate Accuracy & Quality Protocol
1. **Contract-First Execution:** Pod 2 publishes `packages/schema` (Zod + TS types) and Pod 5 publishes the `ContentSource` interface + initial seed fixture contract **before** parallel feature waves begin.
2. **Zero-Credential Local-First Development:** Wave B builds and tests 100% locally against `LocalJsonContentSource` (`data/seed/`), so Frontend, Design, and QA are never blocked waiting for external Sanity or Cloudflare accounts.
3. **Strict File Ownership & Isolation:** Each parallel pod runs in its own git branch/worktree (`workspace: "share"` or git worktree) and only edits its assigned directory boundaries.
4. **Two-Key Verification Rule:** Every task built by Pods 2–6 must pass **Pod 7 (Independent Gate)** review and verification before merging to `main`.
5. **TDD for Business Logic:** Zod validators, multi-leg route sorting/"Easiest" badge logic, i18n route mapping, `/api/live` cache/fallback logic, and `/go/:id` allow-list redirects follow Red-Green-Refactor.
6. **Evidence Before Claims:** No pod may mark a task complete without pasting real terminal output (test pass, typecheck, build, Lighthouse score, or axe report).
7. **Editorial Fact-Check Gate:** Every district's logistics, GI certification status, UNESCO status, and foreign-visitor permit rules require two verified sources logged in `docs/content/sources/` plus explicit Owner approval before production publish.

---

## 2. Phased Roadmap, Waves & Acceptance Criteria

### Phase 0 — Foundation & Contracts (Milestone M0)
*Runs sequentially in Wave A to lock down contracts cleanly.*

| Task | Pod | Deliverable | Acceptance Gate |
|---|---|---|---|
| **0.1** | Pod 1 + Owner | Final sign-off on Spec v1.1 & defaults (brand name, domain, Sanity/Cloudflare setup timing) | Owner approval logged |
| **0.2** | Pod 2 | Git init, protected `main` branch convention, pnpm monorepo (`apps/web`, `apps/studio`, `packages/schema`, `packages/config`), ESLint, Prettier, Vitest | `pnpm lint && pnpm typecheck` green |
| **0.3** | Pod 2 | `packages/schema`: Zod schemas + TS types for all 10 domain entities (including multi-leg `Route`, `ForeignVisitorInfo`, `searchAliases[]`, `Promotion`, `MediaAsset`) | Unit test suite ≥ 95% coverage on validators |
| **0.4** | Pod 5 | `ContentSource` interface + `LocalJsonContentSource` adapter + sample seed fixture for 1 flagship (Sylhet) & 2 previews | Adapter unit tests green |
| **0.5** | Pod 3 | Design tokens (`tokens.css` light/dark), subsetted Bangla + Latin WOFF2 font setup with `size-adjust`, GPU motion primitives (`prefers-reduced-motion`), core UI kit | Styleguide test page passes axe-core & CLS = 0 |
| **0.6** | Pod 2 | GitHub Actions CI (lint, typecheck, unit, Playwright, Lighthouse CI, bundle budget, `npm audit`) + Cloudflare Pages preview config | CI workflow green on test PR |
| **0.7** | Pod 6 | Content Style Guide, Dual-Source Verification Template, Foreign-Permit Checklist, Image License Register | Docs reviewed by Pod 7 |

---

### Phase 1 — MVP Launch (Milestone M1: 10 Flagships + 54 Previews Live)

#### Wave B (Parallel Pods — Isolated Worktrees)
| Task | Pod | Deliverable | Acceptance Gate |
|---|---|---|---|
| **1.1** | Pod 5 | Sanity Studio schemas (matching `packages/schema`), RBAC roles, publish validation rules, live preview config, `SanityContentSource` adapter | Studio builds cleanly; adapter integration tests pass |
| **1.2** | Pod 5 | Cloudflare Edge Workers (TDD): `/api/live` (Open-Meteo + FX + KV fallback), `/api/contact` & `/api/report` (Zod + Turnstile + rate limit) | Worker unit tests green including API-down fallback |
| **1.3** | Pod 4 | i18n routing (`/en/`, `/bn/`), language switcher preserving slug, `hreflang`, canonical URLs, responsive nav/footer, `/404` & `/offline` pages | Playwright verifies BN↔EN switching & 404 |
| **1.4** | Pod 3 + 4 | Landing page: animated scroll hero + **interactive 64-district SVG Bangladesh map** (division hover/zoom → district click), Flagship spotlight, Food & Heritage rails | 60 FPS mobile profile; JS ≤ 150 KB; all 64 districts clickable |
| **1.5** | Pod 4 | District Story-Scroll Template (Flagship) + District Preview Mini-Page (other 54) + Foreign Visitor Permit/Essentials callout + empty-safe Promo slots | Renders sample flagship & preview; Lighthouse Perf ≥ 90 |
| **1.6** | Pod 6 | **Wave 1 Content Production:** 10 Flagship districts (**Dhaka, Cox's Bazar, Sylhet, Bandarban, Rangamati, Khulna, Bagerhat, Bogura, Naogaon, Patuakhali**) + 54 district preview records in `data/seed/` (BN + EN + Banglish `searchAliases[]`) | 100% pass Zod CI validator; source logs + license register complete; Owner review queue ready |

#### Wave C (Integration & Discovery Features)
| Task | Pod | Deliverable | Acceptance Gate |
|---|---|---|---|
| **1.7** | Pod 4 | **"How to Get There" Multi-Leg Route Engine:** Dhaka departure hubs, mode icons (bus/train/air/launch), "Easiest Way" logic, seasonal badges, `Verified <date>` + "Report outdated" trigger | Vitest covers sorting/multi-leg/seasonal rules; e2e verified |
| **1.8** | Pod 4 | Detail & Hub pages: `/districts` filterable grid, `/places/[slug]`, `/food/[slug]`, `/products/[slug]`, `/heritage`, `/gi-products`, `/food`, `/bangladesh-essentials`, `/plan` (localStorage trip saver) | All pages render from `ContentSource`; zero broken links |
| **1.9** | Pod 4 | **Pagefind Search (BN + EN + Banglish)** + **PWA** (manifest + offline caching for visited districts) | Playwright searches Bangla, English & Banglish terms; offline reload passes |
| **1.10** | Pod 4 | SEO & Social: JSON-LD (`TouristDestination`, `TouristAttraction`, `BreadcrumbList`, `FAQPage`), localized sitemaps, auto-generated OpenGraph cards | Rich-results schema validation passes |

#### Wave D (Hardening, Security & Launch Gate)
| Task | Pod | Deliverable | Acceptance Gate |
|---|---|---|---|
| **1.11** | Pod 2 + 5 | Cloudflare R2 media cache setup, debounced CMS webhook, weekly Sanity NDJSON backup cron, weekly stale-route & link-audit cron | Dry-run of backup & stale checker verified |
| **1.12** | Pod 7 | **Security & Headers Audit:** CSP, HSTS, WAF rules, rate limits, Turnstile, dependency audit, open-redirect check | Zero High/Critical issues; security header grade A |
| **1.13** | Pod 7 + 1 | **Full Release QA Gate:** Playwright e2e matrix, axe-core a11y, Lighthouse CI on all templates (LCP/CLS/INP/JS budgets), independent code review, Owner content sign-off | Release Gate Report delivered; Owner go-live approval |

---

### Phase 2 — Scale to All 64 Full Guides (Milestone M2)
- **2.1** Expand remaining 54 districts from Preview Mini-Pages to full Flagship Story Guides in batches of 8 (1 division at a time) via Sanity CMS + dual-source human review.
- **2.2** Bulk JSON/CSV import & Zod validation CLI for faster editorial onboarding.
- **2.3** Interactive 1/2/3-day itineraries + Bangla/Gregorian Festival Calendar hub.
- **2.4** Multi-editor CMS permissions & editorial onboarding handbook.

### Phase 3 — Dual-Track Passive Income Engine (Milestone M3)
- **3.1** `/go/:id` allow-listed redirector + D1 click telemetry (TDD, zero open-redirect risk).
- **3.2** Activate Foreign Visitor affiliates (Booking/Agoda, Airalo/Holafly eSIM, SafetyWing, Viator/GetYourGuide) with mandatory disclosure badges.
- **3.3** Activate Domestic Partner program (`/advertise` media kit, WhatsApp/bKash/bank onboarding flow, monthly Featured Stay/Restaurant/GI Artisan slots, `/sponsored-policy`).
- **3.4** Monthly automated partner performance report (clicks per district/slot exported to CSV).

### Phase 4 — Smart Traveler Tools & Community (Milestone M4)
- **4.1** Shareable URL Trip Builder & downloadable print/offline PDF guides.
- **4.2** Offline regional trip packs (download an entire division before heading into low-signal hills/haors).
- **4.3** Moderated traveler tips/reviews (requires dedicated auth + moderation threat model spec first).
- **4.4** Self-serve Partner Portal for verified hotels, resorts, and GI artisans.

---

## 3. Parallel Execution Map (Phase 0–1)

```text
Wave A (Sequential Contracts):   0.2 ─► 0.3 ─► 0.4 + 0.5 + 0.6 + 0.7
                                                 │
Wave B (Parallel Pods):          ┌─ Pod 5: 1.1 (Sanity) + 1.2 (Edge Workers)
                                 ├─ Pod 4: 1.3 (i18n) + 1.5 (Templates)
                                 ├─ Pod 3+4: 1.4 (Hero + 64-District SVG Map)
                                 └─ Pod 6: 1.6 (10 Flagships + 54 Previews)
                                                 │
Wave C (Integration):            Pod 4: 1.7 (Multi-Leg Routes) → 1.8 (Hubs) → 1.9 (Search+PWA) → 1.10 (SEO)
                                                 │
Wave D (Independent Gate):       Pod 2+5: 1.11 (Ops/Backup) ─► Pod 7: 1.12 (Security) + 1.13 (Full QA Gate)
```

---

## 4. Risk Register & Escalation Triggers
| Risk | Owner | Trigger | Automatic Mitigation |
|---|---|---|---|
| Content production trails engineering | Pod 1 | < 6 flagships verified by end of Wave C | Launch M1 with 6 verified flagships + 58 interactive previews; roll out remaining 4 in week 2 |
| Bangla fonts or map break performance budget | Pod 3 / 4 | Lighthouse CI < 90 or JS > 150 KB | Reduce font weights to 1 subset, defer MapLibre until click, simplify SVG paths |
| Conflicting fare/schedule sources | Pod 6 | 2 sources disagree | Mark fare as range with *"Estimate — verify at counter"* or omit and escalate to Owner |
| Cloudflare free build quota approaches 80% | Pod 2 | > 400 builds/month | Increase CMS webhook debounce window from 15 min to manual/daily batch publish |
| External Weather/FX API outage | Pod 5 | Worker receives 5xx/timeout | Serve last good KV cache; UI silently falls back to static `bestMonths` text |

---

## 5. Next Step
Once the Owner approves **Spec v1.1** and this **Implementation Plan v1.1**, Pod 1 will initialize `docs/plans/board.md` and dispatch **Phase 0 (Wave A)** using `writing-plans` (for bite-sized TDD steps per task) and `subagent-driven-development`.
