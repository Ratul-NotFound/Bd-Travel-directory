# Source Verification Log — Cox's Bazar / কক্সবাজার

- **Slug:** `coxs-bazar`
- **Division:** `chattogram`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 21.4272, lng: 92.0058` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `390`
- **Source 1:** https://coxsbazar.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Cox's_Bazar_District — Accessed `2026-12-15`
- **Notes:** Direct rail distance via Dohazari–Cox's Bazar link ~410 km; highway distance ~390 km.

## 2. Places, UNESCO & Heritage Sites

| Place Slug               | Category | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                    | Source 2 (URL + Date)                        | Verification Status |
| ------------------------ | -------- | --------------- | ------- | ---------------------------------------- | -------------------------------------------- | ------------------- |
| `inani-beach`            | `beach`  | `0`             | `no`    | https://coxsbazar.gov.bd/ (`2026-12-15`) | https://parjatan.gov.bd/ (`2026-12-15`)      | `VERIFIED`          |
| `saint-martins-island`   | `island` | `100–200`       | `no`    | https://moef.gov.bd/ (`2026-12-15`)      | https://www.thedailystar.net/ (`2026-12-15`) | `VERIFIED`          |
| `himchari-national-park` | `hill`   | `50–100`        | `no`    | https://bforest.gov.bd/ (`2026-12-15`)   | https://parjatan.gov.bd/ (`2026-12-15`)      | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                      | Mode / Summary | Hubs (`fromHub -> toHub`)                           | Duration (min) | Fare (BDT)   | Source 1 (Operator/Portal + Date)              | Source 2 (Counter/Official + Date)      | Discrepancy Note                                                     |
| ----------------------------- | -------------- | --------------------------------------------------- | -------------- | ------------ | ---------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------- |
| `dhaka-to-coxs-bazar-train`   | `train`        | `Kamalapur -> Cox's Bazar`                          | `480–540`      | `695–2430`   | https://eticket.railway.gov.bd/ (`2026-12-15`) | https://railway.gov.bd/ (`2026-12-15`)  | Shovon Chair to AC Berth                                             |
| `dhaka-to-coxs-bazar-air`     | `air`          | `HSIA -> CXB`                                       | `60–70`        | `4800–11500` | https://www.biman-airlines.com/ (`2026-12-15`) | https://usbair.com/ (`2026-12-15`)      | Dynamic airfare range                                                |
| `dhaka-to-saint-martin-multi` | `multi`        | `Sayedabad -> Teknaf/Nuniarchara -> Saint Martin's` | `720–900`      | `1900–4800`  | https://moef.gov.bd/ (`2026-12-15`)            | https://www.tbsnews.net/ (`2026-12-15`) | Strictly seasonal Nov–Mar (`[11,12,1,2,3]`); QR Travel Pass required |

## 4. Iconic Foods & Verified Eateries

| Food Slug            | Price Range (BDT) | Where to Try       | Source 1                                 | Source 2                         | Notes               |
| -------------------- | ----------------- | ------------------ | ---------------------------------------- | -------------------------------- | ------------------- |
| `loitta-fry-seafood` | `180–650`         | Jhawtala / Poushee | https://parjatan.gov.bd/ (`2026-12-15`)  | Field range check (`2026-12-15`) | Best Oct–Mar        |
| `shutki-bhorta`      | `80–200`          | Hotel Motel Zone   | https://coxsbazar.gov.bd/ (`2026-12-15`) | Field range check (`2026-12-15`) | Nazirartek dry fish |

## 5. GI Products & Crafts

| Product Slug             | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                      | Source 2 (Secondary)                       | Notes                 |
| ------------------------ | ------------- | ------------------------------- | ---------------------------------------- | ------------------------------------------ | --------------------- |
| `rakhine-handloom-stole` | `false`       | N/A (regional craft)            | https://coxsbazar.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | Burmese Market & Ramu |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `false` (Cox's Bazar town); Saint Martin's requires official seasonal QR Travel Pass (Nov 1 – Mar 15)
- **Source 1:** https://touristpolice.gov.bd/ (`2026-12-15`)
- **Source 2:** https://moef.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** Verify current Saint Martin's overnight cap & boarding pier before peak season.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
