# Source Verification Log — Bagerhat / বাগেরহাট

- **Slug:** `bagerhat`
- **Division:** `khulna`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 22.6602, lng: 89.7895` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `224`
- **Source 1:** https://bagerhat.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Bagerhat_District — Accessed `2026-12-15`
- **Notes:** Padma Bridge highway approach drastically cut travel times to ~4.5–5.5 hours.

## 2. Places, UNESCO & Heritage Sites

| Place Slug              | Category    | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                              | Source 2 (URL + Date)                      | Verification Status |
| ----------------------- | ----------- | --------------- | ------- | -------------------------------------------------- | ------------------------------------------ | ------------------- |
| `sixty-dome-mosque`     | `heritage`  | `30–500`        | `yes`   | https://whc.unesco.org/en/list/321/ (`2026-12-15`) | https://archaeology.gov.bd/ (`2026-12-15`) | `VERIFIED`          |
| `khan-jahan-ali-shrine` | `religious` | `0–20`          | `no`    | https://bagerhat.gov.bd/ (`2026-12-15`)            | https://en.banglapedia.org/ (`2026-12-15`) | `VERIFIED`          |
| `karamjal-eco-center`   | `nature`    | `40–600`        | `no`    | https://bforest.gov.bd/ (`2026-12-15`)             | https://parjatan.gov.bd/ (`2026-12-15`)    | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                  | Mode / Summary | Hubs (`fromHub -> toHub`)         | Duration (min) | Fare (BDT) | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)      | Discrepancy Note                        |
| ------------------------- | -------------- | --------------------------------- | -------------- | ---------- | ------------------------------------------------- | --------------------------------------- | --------------------------------------- |
| `dhaka-to-bagerhat-bus`   | `bus`          | `Sayedabad/Gabtoli -> Bagerhat`   | `270–330`      | `650–1350` | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)      | Non-AC vs AC                            |
| `dhaka-to-karamjal-multi` | `multi`        | `Sayedabad -> Mongla -> Karamjal` | `345–435`      | `900–2100` | https://bforest.gov.bd/ (`2026-12-15`)            | https://bagerhat.gov.bd/ (`2026-12-15`) | Shared vs private trawler across Passur |

## 4. Iconic Foods & Verified Eateries

| Food Slug                | Price Range (BDT) | Where to Try            | Source 1                                   | Source 2                   | Notes                       |
| ------------------------ | ----------------- | ----------------------- | ------------------------------------------ | -------------------------- | --------------------------- |
| `bagerhat-bagda-chingri` | `280–650`         | Bagerhat Sadar & Mongla | https://bagerhat.gov.bd/ (`2026-12-15`)    | Field check (`2026-12-15`) | Brackish-water gher harvest |
| `coconut-pitha-bagerhat` | `30–120`          | Shat Gombuj Bazaar      | https://en.banglapedia.org/ (`2026-12-15`) | Field check (`2026-12-15`) | Peak winter                 |

## 5. GI Products & Crafts

| Product Slug               | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                 | Source 2 (Secondary)                    | Notes                            |
| -------------------------- | ------------- | ------------------------------- | ----------------------------------- | --------------------------------------- | -------------------------------- |
| `bagerhat-bagda-shrimp-gi` | `true`        | DPDT GI Registry (2022)         | https://dpdt.gov.bd/ (`2026-12-15`) | https://www.bssnews.net/ (`2026-12-15`) | Coastal Khulna–Bagerhat–Satkhira |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `true` (Sundarbans East / Karamjal entry via Mongla; Mosque City requires only archaeological ticket)
- **Source 1:** https://bforest.gov.bd/ (`2026-12-15`)
- **Source 2:** https://whc.unesco.org/en/list/321/ & https://touristpolice.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** Karamjal closes annually June 1 – August 31 with Sundarbans.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
