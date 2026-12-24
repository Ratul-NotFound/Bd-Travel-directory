# Source Verification Log — Patuakhali / পটুয়াখালী

- **Slug:** `patuakhali`
- **Division:** `barishal`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 22.3596, lng: 90.3299` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `215`
- **Source 1:** https://patuakhali.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Patuakhali_District — Accessed `2026-12-15`
- **Notes:** Kuakata lies ~70 km further south along the Payra Bridge highway (`~288 km` total road route from Dhaka).

## 2. Places, UNESCO & Heritage Sites

| Place Slug                  | Category    | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                     | Source 2 (URL + Date)                      | Verification Status |
| --------------------------- | ----------- | --------------- | ------- | ----------------------------------------- | ------------------------------------------ | ------------------- |
| `kuakata-sea-beach`         | `beach`     | `0`             | `no`    | https://patuakhali.gov.bd/ (`2026-12-15`) | https://parjatan.gov.bd/ (`2026-12-15`)    | `VERIFIED`          |
| `fatrar-char`               | `nature`    | `0–50`          | `no`    | https://bforest.gov.bd/ (`2026-12-15`)    | https://patuakhali.gov.bd/ (`2026-12-15`)  | `VERIFIED`          |
| `misripara-buddhist-temple` | `religious` | `0–20`          | `no`    | https://patuakhali.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                        | Mode / Summary | Hubs (`fromHub -> toHub`)            | Duration (min) | Fare (BDT) | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)        | Discrepancy Note          |
| ------------------------------- | -------------- | ------------------------------------ | -------------- | ---------- | ------------------------------------------------- | ----------------------------------------- | ------------------------- |
| `dhaka-to-kuakata-launch-multi` | `multi`        | `Sadarghat -> Patuakhali -> Kuakata` | `570–690`      | `500–4200` | https://biwtc.gov.bd/ (`2026-12-15`)              | Launch cabin counter check (`2026-12-15`) | Deck vs AC/VIP cabin      |
| `dhaka-to-kuakata-bus`          | `bus`          | `Sayedabad/Gabtoli -> Kuakata`       | `360–450`      | `750–1650` | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)        | Via Padma & Payra bridges |

## 4. Iconic Foods & Verified Eateries

| Food Slug               | Price Range (BDT) | Where to Try           | Source 1                                  | Source 2                   | Notes                   |
| ----------------------- | ----------------- | ---------------------- | ----------------------------------------- | -------------------------- | ----------------------- |
| `kuakata-rupchanda-bbq` | `350–800`         | Zero Point Beach Grill | https://parjatan.gov.bd/ (`2026-12-15`)   | Field check (`2026-12-15`) | Priced by fish weight   |
| `coastal-kakra-bhuna`   | `250–550`         | Zero Point Kitchens    | https://patuakhali.gov.bd/ (`2026-12-15`) | Field check (`2026-12-15`) | Seasonal fresh mud crab |

## 5. GI Products & Crafts

| Product Slug             | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                       | Source 2 (Secondary)                       | Notes                  |
| ------------------------ | ------------- | ------------------------------- | ----------------------------------------- | ------------------------------------------ | ---------------------- |
| `rakhine-coconut-crafts` | `false`       | N/A (regional craft)            | https://patuakhali.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | Kuakata Rakhine Market |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `false`
- **Source 1:** https://touristpolice.gov.bd/ (`2026-12-15`)
- **Source 2:** https://patuakhali.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** Check weather warnings before boat crossings to Fatrar Char during monsoon.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
