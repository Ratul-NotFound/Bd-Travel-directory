# Source Verification Log — Rangamati / রাঙামাটি

- **Slug:** `rangamati`
- **Division:** `chattogram`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 22.6533, lng: 92.1789` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `305`
- **Source 1:** https://rangamati.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Rangamati_District — Accessed `2026-12-15`
- **Notes:** Sajek Valley lies administratively in Baghaichhari upazila (Rangamati), typically accessed via Khagrachhari Dighinala road.

## 2. Places, UNESCO & Heritage Sites

| Place Slug            | Category | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                    | Source 2 (URL + Date)                       | Verification Status |
| --------------------- | -------- | --------------- | ------- | ---------------------------------------- | ------------------------------------------- | ------------------- |
| `kaptai-lake`         | `nature` | `0–50`          | `no`    | https://rangamati.gov.bd/ (`2026-12-15`) | https://parjatan.gov.bd/ (`2026-12-15`)     | `VERIFIED`          |
| `shuvolong-waterfall` | `hill`   | `20–50`         | `no`    | https://rangamati.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`)  | `VERIFIED`          |
| `sajek-valley`        | `hill`   | `50–100`        | `no`    | https://rangamati.gov.bd/ (`2026-12-15`) | https://khagrachhari.gov.bd/ (`2026-12-15`) | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                         | Mode / Summary | Hubs (`fromHub -> toHub`)                    | Duration (min) | Fare (BDT)  | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)       | Discrepancy Note                  |
| -------------------------------- | -------------- | -------------------------------------------- | -------------- | ----------- | ------------------------------------------------- | ---------------------------------------- | --------------------------------- |
| `dhaka-to-rangamati-bus`         | `bus`          | `Sayedabad/Fakirapool -> Reserve Bazar`      | `450–540`      | `850–1800`  | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)       | Non-AC vs AC                      |
| `dhaka-to-rangamati-sajek-multi` | `multi`        | `Gabtoli/Sayedabad -> Khagrachhari -> Sajek` | `570–660`      | `1350–3200` | https://khagrachhari.gov.bd/ (`2026-12-15`)       | https://rangamati.gov.bd/ (`2026-12-15`) | Baghaihat escort schedule applies |

## 4. Iconic Foods & Verified Eateries

| Food Slug                | Price Range (BDT) | Where to Try       | Source 1                                 | Source 2                         | Notes                |
| ------------------------ | ----------------- | ------------------ | ---------------------------------------- | -------------------------------- | -------------------- |
| `bamboo-shot-curry`      | `150–350`         | Peda Ting Ting     | https://rangamati.gov.bd/ (`2026-12-15`) | Field range check (`2026-12-15`) | Peak monsoon–autumn  |
| `kaptai-freshwater-fish` | `220–500`         | Reserve Bazar Ghat | https://parjatan.gov.bd/ (`2026-12-15`)  | Field range check (`2026-12-15`) | Seasonal fresh catch |

## 5. GI Products & Crafts

| Product Slug        | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                      | Source 2 (Secondary)                       | Notes                  |
| ------------------- | ------------- | ------------------------------- | ---------------------------------------- | ------------------------------------------ | ---------------------- |
| `chakma-pinon-hadi` | `false`       | N/A (indigenous handloom)       | https://rangamati.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | Rajbari Textile Market |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `true`
- **Source 1 (Official Authority):** https://mha.gov.bd/ & https://rangamati.gov.bd/ (`2026-12-15`)
- **Source 2 (Secondary Advisory):** https://touristpolice.gov.bd/ & CHT tour advisory (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** Foreign nationals require 7–10 day advance NOC/clearance for Rangamati and Sajek Valley.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
