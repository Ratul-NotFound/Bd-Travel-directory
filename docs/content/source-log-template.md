# Dual-Source Verification Log Template

Every district's factual claims—fares, departure hubs, schedules, GI certifications, UNESCO designations, entry fees, and foreign-visitor permit rules—require **at least two independent verified sources** before Owner approval and publication.

Save completed district logs under `docs/content/sources/<district-slug>.md` (one file per district).

---

## Conflict Resolution Rule

When Source A and Source B disagree (for example, bus fare or transit duration):

1. Express the value as an accurate `min–max` range covering both verified sources, **and** add an operator/season note (e.g., _"Estimate — verify current AC/non-AC counter fare before boarding"_).
2. If the conflict affects **safety, seasonal closure, or foreign-visitor permit rules**, **do not guess**—mark the field as blocked and escalate to Pod 1 / Owner for resolution.

---

## Copyable District Source Log Template

```markdown
# Source Verification Log — <District Name (EN)> / <জেলা (BN)>

- **Slug:** `<district-slug>`
- **Division:** `<dhaka | chattogram | rajshahi | khulna | barishal | sylhet | rangpur | mymensingh>`
- **Tier:** `<flagship | preview>`
- **Researcher (Pod 6):** `<name/handle>`
- **Reviewer (Pod 7 / Owner):** `<name/handle>`
- **Verification Date:** `YYYY-MM-DD`
- **Publish Readiness:** `DRAFT | VERIFIED_BY_POD6 | APPROVED_FOR_PUBLISH`

---

## 1. Geography, Distance & Coordinates

- **Coordinates Checked:** `lat: XX.XXXX, lng: YY.YYYY` (within Bangladesh bounds `lat 20.5–26.7`, `lng 88.0–92.7`)
- **Distance from Dhaka (km):** `<number>`
- **Source 1:** `<URL or official gazette/LGED/BBS reference>` — Accessed `YYYY-MM-DD`
- **Source 2:** `<URL or OSM/RHD road distance reference>` — Accessed `YYYY-MM-DD`
- **Notes:** `<any discrepancy or ferry-route vs bridge-route distinction>`

## 2. Places, UNESCO & Heritage Sites

| Place Slug     | Category     | Entry Fee (BDT)     | UNESCO?    | Source 1 (URL + Date) | Source 2 (URL + Date) | Verification Status |
| -------------- | ------------ | ------------------- | ---------- | --------------------- | --------------------- | ------------------- |
| `<place-slug>` | `<category>` | `<min-max or Free>` | `<yes/no>` | `<URL>`               | `<URL>`               | `VERIFIED`          |

## 3. Multi-Leg Routes & Fares (`lastVerified: YYYY-MM-DD`)

| Route ID     | Mode / Summary                 | Hubs (`fromHub -> toHub`) | Duration (min) | Fare (BDT)  | Source 1 (Operator/Portal + Date) | Source 2 (Counter/Official + Date) | Discrepancy Note       |
| ------------ | ------------------------------ | ------------------------- | -------------- | ----------- | --------------------------------- | ---------------------------------- | ---------------------- |
| `<route-id>` | `<bus/train/air/launch/multi>` | `<Kamalapur -> Sylhet>`   | `<min-max>`    | `<min-max>` | `<URL>`                           | `<URL>`                            | `<none or range note>` |

## 4. Iconic Foods & Verified Eateries

| Food Slug     | Price Range (BDT) | Where to Try      | Source 1 | Source 2 | Notes                        |
| ------------- | ----------------- | ----------------- | -------- | -------- | ---------------------------- |
| `<food-slug>` | `<min-max>`       | `<Eatery / Area>` | `<URL>`  | `<URL>`  | `<seasonality/hygiene note>` |

## 5. GI Products & Crafts

| Product Slug     | GI Certified?  | DPDT Registration / Gazette Ref | Source 1 (DPDT/Gov) | Source 2 (Secondary) | Notes                       |
| ---------------- | -------------- | ------------------------------- | ------------------- | -------------------- | --------------------------- |
| `<product-slug>` | `<true/false>` | `<Ref No. / Year or N/A>`       | `<URL>`             | `<URL>`              | `<authenticity buying tip>` |

## 6. Foreign Visitor Essentials & Permits

- **Permit Required:** `<true | false>`
- **Source 1 (Official Authority / Police / Forest Dept / DC Office):** `<URL + Date>`
- **Source 2 (Recent Field Advisory / Tour Operator / Embassy Note):** `<URL + Date>`
- **Tourist Police Contact Verified:** `<phone/helpline>`
- **Conflict / Escalation Notes:** `<none or details>`

## 7. Sign-Off

- [ ] All bilingual `{ en, bn }` copy reviewed for natural phrasing
- [ ] All coordinates verified inside Bangladesh bounds (not swapped)
- [ ] All `Route.lastVerified` dates set to actual verification date
- [ ] `pnpm validate:seed` passes cleanly
- [ ] Owner approval recorded: `<Owner name, YYYY-MM-DD>`
```
