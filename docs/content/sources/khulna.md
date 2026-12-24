# Source Verification Log — Khulna / খুলনা

- **Slug:** `khulna`
- **Division:** `khulna`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 22.8456, lng: 89.5403` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `212`
- **Source 1:** https://khulna.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Khulna_District — Accessed `2026-12-15`
- **Notes:** Padma Bridge rail link (Jahanabad Express) cuts rail travel distance to ~212 km.

## 2. Places, UNESCO & Heritage Sites

| Place Slug                       | Category   | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                              | Source 2 (URL + Date)                      | Verification Status |
| -------------------------------- | ---------- | --------------- | ------- | -------------------------------------------------- | ------------------------------------------ | ------------------- |
| `the-sundarbans-mangrove-forest` | `nature`   | `150–5200`      | `yes`   | https://whc.unesco.org/en/list/798/ (`2026-12-15`) | https://bforest.gov.bd/ (`2026-12-15`)     | `VERIFIED`          |
| `rupsha-riverfront-bridge`       | `nature`   | `0`             | `no`    | https://khulna.gov.bd/ (`2026-12-15`)              | https://en.banglapedia.org/ (`2026-12-15`) | `VERIFIED`          |
| `dakshin-dihi-tagore-house`      | `heritage` | `20–100`        | `no`    | https://archaeology.gov.bd/ (`2026-12-15`)         | https://khulna.gov.bd/ (`2026-12-15`)      | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                    | Mode / Summary | Hubs (`fromHub -> toHub`)   | Duration (min) | Fare (BDT)   | Source 1 (Operator/Portal + Date)              | Source 2 (Counter/Official + Date)     | Discrepancy Note               |
| --------------------------- | -------------- | --------------------------- | -------------- | ------------ | ---------------------------------------------- | -------------------------------------- | ------------------------------ |
| `dhaka-to-khulna-train`     | `train`        | `Kamalapur -> Khulna`       | `210–270`      | `445–1450`   | https://eticket.railway.gov.bd/ (`2026-12-15`) | https://railway.gov.bd/ (`2026-12-15`) | Padma Bridge rail route        |
| `dhaka-to-khulna-air-multi` | `multi`        | `HSIA -> Jashore -> Khulna` | `150–195`      | `4500–10200` | https://www.biman-airlines.com/ (`2026-12-15`) | https://usbair.com/ (`2026-12-15`)     | Airfare varies by booking lead |

## 4. Iconic Foods & Verified Eateries

| Food Slug               | Price Range (BDT) | Where to Try            | Source 1                                   | Source 2                        | Notes                  |
| ----------------------- | ----------------- | ----------------------- | ------------------------------------------ | ------------------------------- | ---------------------- |
| `khulna-chui-jhal-beef` | `220–480`         | Abbas Hotel (Chuknagar) | https://en.banglapedia.org/ (`2026-12-15`) | Field menu check (`2026-12-15`) | Year-round             |
| `golda-chingri-malai`   | `350–750`         | Shib Bari / KDA Avenue  | https://khulna.gov.bd/ (`2026-12-15`)      | Field menu check (`2026-12-15`) | Freshwater giant prawn |

## 5. GI Products & Crafts

| Product Slug            | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                 | Source 2 (Secondary)                    | Notes                 |
| ----------------------- | ------------- | ------------------------------- | ----------------------------------- | --------------------------------------- | --------------------- |
| `sundarbans-wild-honey` | `true`        | DPDT GI Registry (2024)         | https://dpdt.gov.bd/ (`2026-12-15`) | https://www.bssnews.net/ (`2026-12-15`) | Mawali spring harvest |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `true` (Sundarbans entry only; Khulna city open)
- **Source 1 (Forest Dept):** https://bforest.gov.bd/ (`2026-12-15`)
- **Source 2 (UNESCO & Tourist Police):** https://whc.unesco.org/en/list/798/ & https://touristpolice.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** Annual wildlife breeding closure strictly enforced June 1 – August 31; armed guard mandatory.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
