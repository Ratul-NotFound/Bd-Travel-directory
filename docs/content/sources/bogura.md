# Source Verification Log — Bogura / বগুড়া

- **Slug:** `bogura`
- **Division:** `rajshahi`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 24.8481, lng: 89.373` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `197`
- **Source 1:** https://bogra.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Bogra_District — Accessed `2026-12-15`
- **Notes:** Official transliteration `Bogura` used in copy; legacy `Bogra` retained in `searchAliases`.

## 2. Places, UNESCO & Heritage Sites

| Place Slug      | Category   | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                      | Source 2 (URL + Date)                                             | Verification Status |
| --------------- | ---------- | --------------- | ------- | ------------------------------------------ | ----------------------------------------------------------------- | ------------------- |
| `mahasthangarh` | `heritage` | `30–500`        | `no`    | https://archaeology.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/index.php/Mahasthangarh (`2026-12-15`) | `VERIFIED`          |
| `gokul-medh`    | `heritage` | `20–200`        | `no`    | https://archaeology.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`)                        | `VERIFIED`          |
| `vasubihar`     | `heritage` | `20–100`        | `no`    | https://archaeology.gov.bd/ (`2026-12-15`) | https://bogra.gov.bd/ (`2026-12-15`)                              | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                | Mode / Summary | Hubs (`fromHub -> toHub`)       | Duration (min) | Fare (BDT) | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)     | Discrepancy Note               |
| ----------------------- | -------------- | ------------------------------- | -------------- | ---------- | ------------------------------------------------- | -------------------------------------- | ------------------------------ |
| `dhaka-to-bogura-bus`   | `bus`          | `Gabtoli/Mohakhali -> Satmatha` | `270–360`      | `550–1400` | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)     | Jamuna Bridge traffic variance |
| `dhaka-to-bogura-train` | `train`        | `Kamalapur -> Bogura`           | `330–390`      | `365–1200` | https://eticket.railway.gov.bd/ (`2026-12-15`)    | https://railway.gov.bd/ (`2026-12-15`) | Northern intercity rail        |

## 4. Iconic Foods & Verified Eateries

| Food Slug                  | Price Range (BDT) | Where to Try                        | Source 1                             | Source 2                         | Notes               |
| -------------------------- | ----------------- | ----------------------------------- | ------------------------------------ | -------------------------------- | ------------------- |
| `bogurar-doi-sweet-yogurt` | `220–450`         | Akbaria / Asia Sweetmeat (Satmatha) | https://dpdt.gov.bd/ (`2026-12-15`)  | Field range check (`2026-12-15`) | Terracotta sara pot |
| `kotkoti-mahasthangarh`    | `150–320`         | Mahasthangarh Gate                  | https://bogra.gov.bd/ (`2026-12-15`) | Field range check (`2026-12-15`) | Sold fresh per kg   |

## 5. GI Products & Crafts

| Product Slug     | GI Certified? | DPDT Registration / Gazette Ref  | Source 1 (DPDT/Gov)                 | Source 2 (Secondary)                    | Notes                       |
| ---------------- | ------------- | -------------------------------- | ----------------------------------- | --------------------------------------- | --------------------------- |
| `bogurar-doi-gi` | `true`        | DPDT GI Registry (June 25, 2023) | https://dpdt.gov.bd/ (`2026-12-15`) | https://www.bssnews.net/ (`2026-12-15`) | Sherpur & Satmatha heritage |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `false`
- **Source 1:** https://touristpolice.gov.bd/ (`2026-12-15`)
- **Source 2:** https://bogra.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** None.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
