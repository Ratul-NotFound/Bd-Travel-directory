# Source Verification Log — Sylhet / সিলেট

- **Slug:** `sylhet`
- **Division:** `sylhet`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 24.8949, lng: 91.8687` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `245`
- **Source 1:** https://sylhet.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Sylhet_District — Accessed `2026-12-15`
- **Notes:** Highway distance via Bhairab ~240 km; rail corridor ~245 km.

## 2. Places, UNESCO & Heritage Sites

| Place Slug              | Category | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                  | Source 2 (URL + Date)                      | Verification Status |
| ----------------------- | -------- | --------------- | ------- | -------------------------------------- | ------------------------------------------ | ------------------- |
| `ratargul-swamp-forest` | `nature` | `50–200`        | `no`    | https://bforest.gov.bd/ (`2026-12-15`) | https://sylhet.gov.bd/ (`2026-12-15`)      | `VERIFIED`          |
| `jaflong`               | `nature` | `20–50`         | `no`    | https://sylhet.gov.bd/ (`2026-12-15`)  | https://parjatan.gov.bd/ (`2026-12-15`)    | `VERIFIED`          |
| `bisnakandi`            | `hill`   | `0–50`          | `no`    | https://sylhet.gov.bd/ (`2026-12-15`)  | https://en.banglapedia.org/ (`2026-12-15`) | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                         | Mode / Summary | Hubs (`fromHub -> toHub`)          | Duration (min) | Fare (BDT)  | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)     | Discrepancy Note                |
| -------------------------------- | -------------- | ---------------------------------- | -------------- | ----------- | ------------------------------------------------- | -------------------------------------- | ------------------------------- |
| `dhaka-to-sylhet-train`          | `train`        | `Kamalapur -> Sylhet`              | `360–450`      | `320–1150`  | https://eticket.railway.gov.bd/ (`2026-12-15`)    | https://railway.gov.bd/ (`2026-12-15`) | Range covers Shovon to AC Berth |
| `dhaka-to-sylhet-bus`            | `bus`          | `Gabtoli/Fakirapool -> Kadamtali`  | `300–420`      | `650–1600`  | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)     | Non-AC vs AC sleeper            |
| `dhaka-to-sylhet-air`            | `air`          | `HSIA -> ZYL`                      | `45–55`        | `4200–9500` | https://www.biman-airlines.com/ (`2026-12-15`)    | https://usbair.com/ (`2026-12-15`)     | Dynamic airfare                 |
| `dhaka-to-sylhet-ratargul-multi` | `multi`        | `Kamalapur -> Sylhet -> Motorghat` | `420–525`      | `500–1650`  | https://eticket.railway.gov.bd/ (`2026-12-15`)    | https://bforest.gov.bd/ (`2026-12-15`) | Seasonal flood access `[6..11]` |

## 4. Iconic Foods & Verified Eateries

| Food Slug         | Price Range (BDT) | Where to Try                    | Source 1                                   | Source 2                        | Notes              |
| ----------------- | ----------------- | ------------------------------- | ------------------------------------------ | ------------------------------- | ------------------ |
| `satkora-beef`    | `250–550`         | Panshi / Pach Bhai (Zindabazar) | https://en.banglapedia.org/ (`2026-12-15`) | Field menu check (`2026-12-15`) | Year-round         |
| `seven-layer-tea` | `70–120`          | Lakkatura Gate Stalls           | https://parjatan.gov.bd/ (`2026-12-15`)    | Field menu check (`2026-12-15`) | Origin: Sreemangal |

## 5. GI Products & Crafts

| Product Slug          | GI Certified? | DPDT Registration / Gazette Ref  | Source 1 (DPDT/Gov)                     | Source 2 (Secondary)                   | Notes                                                                             |
| --------------------- | ------------- | -------------------------------- | --------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| `sylhet-orthodox-tea` | `false`       | N/A (regional estate tea)        | https://teaboard.gov.bd/ (`2026-12-15`) | https://sylhet.gov.bd/ (`2026-12-15`)  | Malnicherra/Lakkatura estates                                                     |
| `sylhet-shital-pati`  | `true`        | DPDT GI Registry (July 20, 2023) | https://dpdt.gov.bd/ (`2026-12-15`)     | https://ich.unesco.org/ (`2026-12-15`) | Upgraded from Phase 0 `false` -> `true`; also UNESCO Intangible Cultural Heritage |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `false` (carry passport near Jaflong/Zero Point border markers)
- **Source 1:** https://touristpolice.gov.bd/ (`2026-12-15`)
- **Source 2:** https://sylhet.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320160000 / +8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** None.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
