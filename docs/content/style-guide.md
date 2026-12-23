# 64 Places — Editorial Style Guide (Wave 1 SOP)

Applies to **Pod 6 (Editorial & Cultural Research)** and all contributors authoring district fixtures in `data/seed/districts/*.json` or Sanity CMS documents. Companion to `docs/specs/2026-12-24-64-places-design.md` (v1.1) and `packages/schema`.

---

## 1. Editorial Voice & Dual-Audience Standard

64 Places serves **Bangladeshi domestic travelers** and **foreign visitors** as equal first-class readers.

- **Tone ("Delta Editorial"):** Warm, observant, specific, and practical. Write like a well-traveled local cultural historian—never breathless clickbait ("hidden gem you MUST visit!"), never dry encyclopedia boilerplate.
- **No AI Filler:** Avoid generic phrases such as _"a vibrant tapestry of culture"_, _"nestled in the heart of"_, or _"offers something for everyone"_. Lead with concrete sensory details, real geography, and actionable logistics.
- **Respect & Accuracy:** Present indigenous communities (Chakma, Marma, Tripura, Mro, Garo, Khasi, Manipuri, Rakhine, Santal, etc.), religious sites, and local customs with factual accuracy and cultural respect.

---

## 2. Bilingual Copy Rules (`{ en, bn }`)

Every user-facing text field in `packages/schema` uses `LocalizedText` (`{ en: string, bn: string }`). Whitespace-only strings fail Zod validation.

- **Natural Bangla, Not Machine-Translated English:** Write idiomatic standard Bengali (প্রমিত বাংলা) that reads naturally to Bangladeshi travelers. Keep place names, hub names, and local dishes authentic rather than awkwardly calquing English idioms.
- **Consistent Transliteration:**
  - Prefer official/widely adopted district spellings: `Bogura` (not `Bogra`), `Chattogram` (not `Chittagong` for administrative division/district), `Cumilla`, `Barishal`, `Jashore`, `Cox's Bazar`, `Bagerhat`, `Patuakhali`, `Naogaon`, `Khulna`, `Sylhet`, `Bandarban`, `Rangamati`, `Dhaka`.
  - Keep legacy spellings inside `searchAliases[]` so searches still match.
- **Currency & Units:** Always express fares and prices in **BDT (`NumericRangeSchema` `{ min, max }`)** and distances in **km**; durations in **minutes** (UI formats hours/minutes).

---

## 3. Search Aliases (`searchAliases[]`)

Every `district`, `place`, `food`, `product`, `route`, `tradition`, `story`, `heritage`, `itinerary`, `event`, and `stay` should include `searchAliases[]` covering:

1. **English spelling & legacy variants** (e.g., `"Bogura"`, `"Bogra"`)
2. **Bangla script** (e.g., `"বগুড়া"`, `"বগুড়ার দই"`, `"মহাস্থানগড়"`)
3. **Romanized Banglish phonetic queries** (e.g., `"bogurar doi"`, `"sundorbon"`, `"jaflong"`, `"kuakata"`, `"sajek"`, `"chander gari"`)

---

## 4. Schema & Factuality Rules (`packages/schema`)

1. **Coordinates (`CoordinatesSchema`):**
   - Must stay strictly inside Bangladesh bounds: `lat` in `20.5–26.7`, `lng` in `88.0–92.7`.
   - Always verify `lat` (~`20.x–26.x`) vs `lng` (~`88.x–92.x`) to prevent swapped coordinates.
2. **Multi-Leg Routes (`RouteSchema` & `RouteLegSchema`):**
   - Every `Route` requires at least 1 `RouteLeg` in `legs[]`, valid `min <= max` for `totalDurationMin` and `totalFareBdt` (and each leg's `durationMin` and `fareBdt`), and an ISO-8601 `lastVerified` date (`YYYY-MM-DD`).
   - Use real Dhaka departure hubs (`Kamalapur Railway Station`, `Sadarghat Launch Terminal`, `Gabtoli Bus Terminal`, `Sayedabad Bus Terminal`, `Mohakhali Bus Terminal`, `Hazrat Shahjalal International Airport (HSIA)`).
   - Mark `easiestBadge: true` only on the single most reliable door-to-door option for first-time visitors.
   - Include `seasonalMonths[]` whenever access depends on season (e.g., Saint Martin's ships Nov–Mar, Haor boat routes Jun–Oct).
3. **UNESCO & GI Claims:**
   - `unescoFlag: true` is reserved strictly for official UNESCO World Heritage Sites (e.g., Historic Mosque City of Bagerhat, Ruins of the Buddhist Vihara at Paharpur / Somapura Mahavihara in Naogaon, The Sundarbans).
   - `giCertified: true` requires verification against the **Department of Patents, Designs and Trademarks (DPDT), Bangladesh** official GI registry, recorded in `giRegistrationNote` and logged in the district's source log.
4. **Sponsored Content Firewall (Spec §5.4):**
   - `Stay.isSponsored` (boolean in `StaySchema`) flags a sponsored stay entry so UI components always render an explicit disclosure badge when `true`.
   - Commercial placements live in `PromotionSchema` and must include `disclosureLabel: { en: "Sponsored", bn: "প্রচারিত" }`, a valid date window with `startsAt < endsAt`, and `districtSlugs` covering the bundle's `district.slug`.
   - Sponsored placements never alter editorial rankings, "Must-See" selections, or "Easiest Way" route recommendations.

---

## 5. Wave 1 Editorial Scope & Hard Publish Gate

- **10 Flagship Full Story Guides (`tier: "flagship"`):**
  `dhaka`, `coxs-bazar`, `sylhet`, `bandarban`, `rangamati`, `khulna`, `bagerhat`, `bogura`, `naogaon`, `patuakhali`
- **54 Interactive Preview Mini-Pages (`tier: "preview"`):**
  Remaining 54 districts with `division`, `distanceFromDhakaKm`, at least 1 `knownFor` highlight (target 3 signature highlights/GI tags), `updatedAt`, and `searchAliases[]`.

> **Hard Publish Rule (Spec §5.1):** AI tools may assist with drafting prose or translations, but **never** auto-publish factual fares, schedules, GI claims, or foreign-visitor safety/permit advice without **dual-source verification** in `docs/content/sources/` and **explicit Owner sign-off**.
