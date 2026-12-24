# Source Verification Log — Bandarban / বান্দরবান

- **Slug:** `bandarban`
- **Division:** `chattogram`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 22.1953, lng: 92.2184` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `316`
- **Source 1:** https://bandarban.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Bandarban_District — Accessed `2026-12-15`
- **Notes:** Mountain approach via Keranihat–Chattogram corridor.

## 2. Places, UNESCO & Heritage Sites

| Place Slug          | Category    | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                    | Source 2 (URL + Date)                      | Verification Status |
| ------------------- | ----------- | --------------- | ------- | ---------------------------------------- | ------------------------------------------ | ------------------- |
| `nilgiri-hill`      | `hill`      | `50–100`        | `no`    | https://bandarban.gov.bd/ (`2026-12-15`) | https://parjatan.gov.bd/ (`2026-12-15`)    | `VERIFIED`          |
| `boga-lake`         | `hill`      | `0–100`         | `no`    | https://bandarban.gov.bd/ (`2026-12-15`) | Field guide advisory (`2026-12-15`)        | `VERIFIED`          |
| `buddha-dhatu-jadi` | `religious` | `50–100`        | `no`    | https://bandarban.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                           | Mode / Summary | Hubs (`fromHub -> toHub`)                      | Duration (min) | Fare (BDT)  | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)       | Discrepancy Note                   |
| ---------------------------------- | -------------- | ---------------------------------------------- | -------------- | ----------- | ------------------------------------------------- | ---------------------------------------- | ---------------------------------- |
| `dhaka-to-bandarban-bus`           | `bus`          | `Sayedabad/Fakirapool -> Bandarban`            | `450–540`      | `850–1850`  | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)       | Non-AC vs AC sleeper               |
| `dhaka-to-bandarban-nilgiri-multi` | `multi`        | `Kamalapur -> Chattogram -> Bandarban/Nilgiri` | `570–690`      | `1450–4500` | https://eticket.railway.gov.bd/ (`2026-12-15`)    | https://bandarban.gov.bd/ (`2026-12-15`) | Reserved chander gari share varies |

## 4. Iconic Foods & Verified Eateries

| Food Slug            | Price Range (BDT) | Where to Try                  | Source 1                                 | Source 2                         | Notes          |
| -------------------- | ----------------- | ----------------------------- | ---------------------------------------- | -------------------------------- | -------------- |
| `mundi-hill-noodles` | `50–120`          | Ujanipara Stalls              | https://bandarban.gov.bd/ (`2026-12-15`) | Field range check (`2026-12-15`) | Evening staple |
| `bamboo-chicken`     | `350–650`         | Bandarban Town & Nilgiri Road | https://parjatan.gov.bd/ (`2026-12-15`)  | Field range check (`2026-12-15`) | Order ahead    |

## 5. GI Products & Crafts

| Product Slug                | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                      | Source 2 (Secondary)                       | Notes                 |
| --------------------------- | ------------- | ------------------------------- | ---------------------------------------- | ------------------------------------------ | --------------------- |
| `hill-backstrap-loom-shawl` | `false`       | N/A (indigenous craft)          | https://bandarban.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | Marma/Mro/Bawm co-ops |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `true`
- **Source 1 (Official Authority):** https://mha.gov.bd/ & https://bandarban.gov.bd/ (`2026-12-15`)
- **Source 2 (Secondary Advisory):** https://touristpolice.gov.bd/ & CHT tour advisory (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** Always re-verify active temporary restrictions in Ruma, Thanchi, and Rowangchhari before travel.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
