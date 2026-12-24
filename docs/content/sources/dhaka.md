# Source Verification Log — Dhaka / ঢাকা

- **Slug:** `dhaka`
- **Division:** `dhaka`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 23.8103, lng: 90.4125` (within Bangladesh bounds `lat 20.5–26.7`, `lng 88.0–92.7`)
- **Distance from Dhaka (km):** `0`
- **Source 1:** https://dhaka.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Dhaka_District — Accessed `2026-12-15`
- **Notes:** Central hub for Kamalapur Railway Station, Sadarghat Launch Terminal, Gabtoli, Sayedabad, Mohakhali, and HSIA.

## 2. Places, UNESCO & Heritage Sites

| Place Slug              | Category   | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                           | Source 2 (URL + Date)                                                     | Verification Status |
| ----------------------- | ---------- | --------------- | ------- | ----------------------------------------------- | ------------------------------------------------------------------------- | ------------------- |
| `lalbagh-fort`          | `heritage` | `30–500`        | `no`    | https://archaeology.gov.bd/ (`2026-12-15`)      | https://en.banglapedia.org/index.php/Lalbagh_Fort (`2026-12-15`)          | `VERIFIED`          |
| `ahsan-manzil`          | `museum`   | `40–500`        | `no`    | https://bangladeshmuseum.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/index.php/Ahsan_Manzil (`2026-12-15`)          | `VERIFIED`          |
| `jatiya-sangsad-bhaban` | `heritage` | `0 (exterior)`  | `no`    | https://www.parliament.gov.bd/ (`2026-12-15`)   | https://en.banglapedia.org/index.php/Jatiya_Sangsad_Bhaban (`2026-12-15`) | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                     | Mode / Summary | Hubs (`fromHub -> toHub`)         | Duration (min) | Fare (BDT) | Source 1 (Operator/Portal + Date)      | Source 2 (Counter/Official + Date)      | Discrepancy Note                      |
| ---------------------------- | -------------- | --------------------------------- | -------------- | ---------- | -------------------------------------- | --------------------------------------- | ------------------------------------- |
| `hsia-to-old-dhaka-multi`    | `multi`        | `HSIA -> MRT Line-6 -> Motijheel` | `65–120`       | `80–850`   | https://dmtcl.gov.bd/ (`2026-12-15`)   | https://www.caab.gov.bd/ (`2026-12-15`) | Airport rideshare varies with traffic |
| `kamalapur-to-sadarghat-bus` | `bus`          | `Kamalapur -> Sadarghat`          | `25–55`        | `30–250`   | https://railway.gov.bd/ (`2026-12-15`) | https://biwtc.gov.bd/ (`2026-12-15`)    | Range covers local bus vs CNG         |

## 4. Iconic Foods & Verified Eateries

| Food Slug                   | Price Range (BDT) | Where to Try                      | Source 1                                   | Source 2                               | Notes                               |
| --------------------------- | ----------------- | --------------------------------- | ------------------------------------------ | -------------------------------------- | ----------------------------------- |
| `old-dhaka-kachchi-biryani` | `260–480`         | Nazira Bazar & Kazi Alauddin Road | https://en.banglapedia.org/ (`2026-12-15`) | Field price range check (`2026-12-15`) | Estimate — check dine-in menu price |
| `bakarkhani`                | `15–60`           | Lalbagh & Chawk Bazar             | https://en.banglapedia.org/ (`2026-12-15`) | Field price range check (`2026-12-15`) | Morning/evening fresh bake          |

## 5. GI Products & Crafts

| Product Slug                   | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                 | Source 2 (Secondary)                    | Notes                        |
| ------------------------------ | ------------- | ------------------------------- | ----------------------------------- | --------------------------------------- | ---------------------------- |
| `dhakai-muslin-heritage-weave` | `true`        | DPDT GI Registry (2020)         | https://dpdt.gov.bd/ (`2026-12-15`) | https://www.bssnews.net/ (`2026-12-15`) | Phuti karpas revival weaving |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `false`
- **Source 1:** https://touristpolice.gov.bd/ (`2026-12-15`)
- **Source 2:** https://dhaka.gov.bd/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** None.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds (not swapped)
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
