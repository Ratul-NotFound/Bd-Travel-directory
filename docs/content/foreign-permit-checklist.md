# Foreign Visitor Permit & Essentials Verification Checklist

Every district bundle supports `ForeignVisitorInfo` (`packages/schema/src/entities.ts`), which is **mandatory** for all 10 Flagship districts and overridable at the `Place` level when a specific park or border zone requires separate clearance.

---

## 1. Schema Fields Requiring Verification

| Field (`ForeignVisitorInfoSchema`) | Requirement                                            | Verification Standard                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `permitRequired`                   | `boolean`                                              | `true` if foreign passport holders require prior/arrival registration, DC/Ministry clearance, or Forest Department permits.                                 |
| `permitDetails`                    | `LocalizedText` (required when `permitRequired: true`) | Must name the issuing authority, required documents (passport/visa copies, photos, itinerary/guide), realistic lead time, and on-ground checkpoint process. |
| `atmAndCashNote`                   | `LocalizedText`                                        | Document international card acceptance reality vs BDT cash and mobile financial services (bKash/Nagad) limits outside major city centers.                   |
| `networkCoverage`                  | `LocalizedText`                                        | Note coverage realities across Grameenphone, Robi, Banglalink, and Teletalk (especially hills, haors, islands, and mangrove creeks).                        |
| `etiquetteAndSafety`               | `LocalizedText`                                        | Cover modest dress norms, mosque/temple/pagoda protocol, photography consent with indigenous communities, and monsoon/flash-flood/cyclone advisories.       |
| `touristPoliceContact`             | `string` (non-empty)                                   | Verified Tourist Police helpline / local unit contact + national emergency `999`.                                                                           |

---

## 2. High-Sensitivity Permit & Restricted Zones (Wave 1 Focus)

Never publish permit guidance from memory or undated blog posts. Verify against two current sources before approval:

- **Chattogram Hill Tracts (`bandarban`, `rangamati`, `khagrachari`):**
  - Confirm current foreign national entry rules (Bangladesh Ministry of Home Affairs / District Commissioner office / local BGB & Police checkpoints).
  - Verify whether specific upazilas or peaks (e.g., Thanchi, Remakri, Nafakhum, Boga Lake, Sajek Valley) have temporary advisories, mandatory local guide registration, or advance clearance lead times.
- **Sundarbans Mangrove Forest (`khulna`, `bagerhat`, `satkhira`):**
  - Confirm Bangladesh Forest Department entry permit requirements, foreign vs domestic tariff differential, mandatory armed forest guard / licensed tour vessel rules, and annual closed breeding season dates (typically June–August).
- **Marine & Island Zones (`coxs-bazar` / Saint Martin's Island, `patuakhali` / Kuakata):**
  - Check seasonal vessel restrictions (Saint Martin's ships typically Nov–Mar), coast guard check-in rules, and any current visitor quota or overnight restrictions.
- **Borderland Viewpoints (`sylhet` Jaflong/Bichanakandi/Lalakhal, northern/eastern border spots):**
  - Clearly note Border Guard Bangladesh (BGB) zero-line markers where crossing or drone photography is strictly prohibited.

---

## 3. Pre-Publish Checklist (Pod 6 -> Pod 7)

- [ ] `permitRequired` matches current official policy for **foreign passport holders** (and explicitly notes where Bangladeshi citizens do not need the same permit).
- [ ] `permitDetails` specifies **where** to apply, **what documents** to carry (e.g., passport + Bangladesh visa page photocopies), **lead time**, and **checkpoint behavior**—with zero unverified fee promises.
- [ ] `touristPoliceContact` verified against official Bangladesh Tourist Police / `999` directory.
- [ ] `atmAndCashNote` warns travelers where international Visa/Mastercard ATMs are unavailable and cash must be carried from the divisional or district headquarters.
- [ ] `networkCoverage` accurately reflects dead zones (e.g., deep Sundarbans, upper Bandarban trails, mid-haor).
- [ ] `etiquetteAndSafety` includes both cultural respect (photography consent, sacred spaces) and seasonal hazard notes (flash floods, rip currents, cyclone months).
- [ ] Dual sources recorded in `docs/content/sources/<district-slug>.md` with `YYYY-MM-DD` dates.
