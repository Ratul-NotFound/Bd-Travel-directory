# Source Verification Log — Naogaon / নওগাঁ

- **Slug:** `naogaon`
- **Division:** `rajshahi`
- **Tier:** `flagship`
- **Researcher (Pod 6):** Editorial Research Pod 6
- **Reviewer (Pod 7 / Owner):** Pending Owner sign-off
- **Verification Date:** `2026-12-15`
- **Publish Readiness:** `VERIFIED_BY_POD6`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: 24.7936, lng: 88.9318` (within Bangladesh bounds)
- **Distance from Dhaka (km):** `260`
- **Source 1:** https://naogaon.gov.bd/ — Accessed `2026-12-15`
- **Source 2:** https://en.banglapedia.org/index.php/Naogaon_District — Accessed `2026-12-15`
- **Notes:** Paharpur (Somapura Mahavihara) lies near Badalgachhi upazila border toward Joypurhat rail line.

## 2. Places, UNESCO & Heritage Sites

| Place Slug                     | Category   | Entry Fee (BDT) | UNESCO? | Source 1 (URL + Date)                              | Source 2 (URL + Date)                                              | Verification Status |
| ------------------------------ | ---------- | --------------- | ------- | -------------------------------------------------- | ------------------------------------------------------------------ | ------------------- |
| `somapura-mahavihara-paharpur` | `heritage` | `30–500`        | `yes`   | https://whc.unesco.org/en/list/322/ (`2026-12-15`) | https://archaeology.gov.bd/ (`2026-12-15`)                         | `VERIFIED`          |
| `kusumba-mosque`               | `heritage` | `0–20`          | `no`    | https://archaeology.gov.bd/ (`2026-12-15`)         | https://en.banglapedia.org/index.php/Kusumba_Mosque (`2026-12-15`) | `VERIFIED`          |
| `patisar-rabindra-kachari`     | `museum`   | `20–100`        | `no`    | https://naogaon.gov.bd/ (`2026-12-15`)             | https://en.banglapedia.org/ (`2026-12-15`)                         | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: 2026-12-15`)

| Route ID                        | Mode / Summary | Hubs (`fromHub -> toHub`)                     | Duration (min) | Fare (BDT) | Source 1 (Operator/Portal + Date)                 | Source 2 (Counter/Official + Date)     | Discrepancy Note               |
| ------------------------------- | -------------- | --------------------------------------------- | -------------- | ---------- | ------------------------------------------------- | -------------------------------------- | ------------------------------ |
| `dhaka-to-naogaon-bus`          | `bus`          | `Gabtoli/Mohakhali -> Baludanga`              | `345–420`      | `650–1450` | https://www.shohoz.com/bus-tickets (`2026-12-15`) | Counter check range (`2026-12-15`)     | Non-AC vs AC                   |
| `dhaka-to-paharpur-train-multi` | `multi`        | `Kamalapur -> Santahar/Jamalganj -> Paharpur` | `390–465`      | `450–1550` | https://eticket.railway.gov.bd/ (`2026-12-15`)    | https://naogaon.gov.bd/ (`2026-12-15`) | Auto-rickshaw/CNG transfer leg |

## 4. Iconic Foods & Verified Eateries

| Food Slug              | Price Range (BDT) | Where to Try            | Source 1                               | Source 2                          | Notes          |
| ---------------------- | ----------------- | ----------------------- | -------------------------------------- | --------------------------------- | -------------- |
| `naogaon-pera-sondesh` | `350–650`         | Ma Sweetmeat (Kalitola) | https://naogaon.gov.bd/ (`2026-12-15`) | Field check (`2026-12-15`)        | Sold by kg     |
| `barind-duck-curry`    | `180–400`         | Bridge More, Naogaon    | Field check (`2026-12-15`)             | Local dining guide (`2026-12-15`) | Best in winter |

## 5. GI Products & Crafts

| Product Slug          | GI Certified? | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov)                    | Source 2 (Secondary)                       | Notes                    |
| --------------------- | ------------- | ------------------------------- | -------------------------------------- | ------------------------------------------ | ------------------------ |
| `naogaon-katari-rice` | `false`       | N/A (regional heirloom paddy)   | https://naogaon.gov.bd/ (`2026-12-15`) | https://en.banglapedia.org/ (`2026-12-15`) | Jirashail/Chinigura belt |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `false`
- **Source 1:** https://touristpolice.gov.bd/ (`2026-12-15`)
- **Source 2:** https://whc.unesco.org/en/list/322/ (`2026-12-15`)
- **Tourist Police Contact Verified:** `+8801320222222 (Emergency: 999)`
- **Conflict / Escalation Notes:** None.

## 7. Sign-Off

- [x] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [x] All coordinates verified inside Bangladesh bounds
- [x] All `Route.lastVerified` dates set to `2026-12-15`
- [x] `pnpm.cmd validate:seed` verification queued
- [ ] Owner approval recorded: `Pending`
