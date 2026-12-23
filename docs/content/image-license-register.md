# Image License Register & Media Governance

Every media asset in `data/seed/districts/*.json` and Sanity CMS must conform to `MediaAssetSchema` and `MediaLicenseSchema` in `packages/schema/src/common.ts`.

---

## 1. Allowed License Values (`MediaLicense`)

Only the following 5 enum values are valid in `packages/schema`:

| `license` Value | Meaning                                                       | Required Proof                                                                                    |
| --------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `own`           | Original photography shot by 64 Places / project owner        | Original RAW/EXIF archive reference & photographer credit                                         |
| `permissioned`  | Written permission granted by rights holder for 64 Places use | Written permission email/message archived & photographer/org credit                               |
| `cc-by`         | Creative Commons Attribution (e.g., CC BY 2.0 / 4.0)          | Exact `sourceUrl` (Wikimedia Commons / Flickr / etc.), author `credit`, and license version noted |
| `cc-by-sa`      | Creative Commons Attribution-ShareAlike (e.g., CC BY-SA 4.0)  | Exact `sourceUrl`, author `credit`, and ShareAlike compatibility noted                            |
| `cc0`           | Creative Commons Zero / Public Domain dedication              | Exact `sourceUrl` verifying CC0/Public Domain status                                              |

> **Strictly Prohibited:** Unverified Google Images results, Pinterest/Instagram reposts without written permission, AI-generated photos pretending to depict real Bangladesh landmarks, or watermarked stock previews.

---

## 2. Technical & Accessibility Media Budgets (Spec §1.2 & §3)

- **Hero Image Budget:** `<= 120 KB` AVIF or WebP + `blurDataUrl` placeholder (`width` and `height` set to prevent CLS > `0.10`).
- **Required Fields (`MediaAssetSchema`):**
  - `url`: `https://...` or root-relative `/images/...`
  - `alt`: `{ en: string, bn: string }` — descriptive, accessible alt text in both English and Bangla (not `"image 1"` or duplicated captions)
  - `credit`: non-empty attribution string
  - `license`: one of `own | permissioned | cc-by | cc-by-sa | cc0`
  - `sourceUrl`: required for `cc-by`, `cc-by-sa`, `cc0` (recommended for `permissioned`)

---

## 3. Active Asset Register

Log every seed and production image before referencing it in `data/seed/districts/*.json`.

| Asset ID / Path                      | District Slug | Subject                                    | `license`  | `credit`                        | `sourceUrl` / Archive Ref                                           | File Size (KB) & Format | Alt Text (EN + BN) Checked? | Status                    |
| ------------------------------------ | ------------- | ------------------------------------------ | ---------- | ------------------------------- | ------------------------------------------------------------------- | ----------------------- | --------------------------- | ------------------------- |
| `/images/districts/sylhet-hero.webp` | `sylhet`      | Tea gardens and misty hills in Sylhet      | `own`      | `64 Places Editorial Team`      | Seed placeholder (replace with final AVIF/WebP <= 120 KB before M1) | Pending final asset     | Yes                         | `SEED_PLACEHOLDER`        |
| `/images/places/ratargul.webp`       | `sylhet`      | Ratargul Swamp Forest submerged trees      | `cc-by-sa` | `Wikimedia Commons Contributor` | `https://commons.wikimedia.org/wiki/Category:Ratargul_Swamp_Forest` | Pending final asset     | Yes                         | `NEEDS_SPECIFIC_FILE_URL` |
| `/images/places/jaflong.webp`        | `sylhet`      | Piyain River stones and hills at Jaflong   | `cc-by-sa` | `Wikimedia Commons Contributor` | `https://commons.wikimedia.org/wiki/Category:Jaflong`               | Pending final asset     | Yes                         | `NEEDS_SPECIFIC_FILE_URL` |
| `/images/food/satkora-beef.webp`     | `sylhet`      | Sylheti beef curry cooked with satkora     | `own`      | `64 Places Editorial Team`      | Seed placeholder (replace with final AVIF/WebP <= 120 KB before M1) | Pending final asset     | Yes                         | `SEED_PLACEHOLDER`        |
| `/images/food/seven-layer-tea.webp`  | `sylhet`      | Seven-layer tea glass in Sreemangal/Sylhet | `own`      | `64 Places Editorial Team`      | Seed placeholder (replace with final AVIF/WebP <= 120 KB before M1) | Pending final asset     | Yes                         | `SEED_PLACEHOLDER`        |
| `/images/products/shital-pati.webp`  | `sylhet`      | Handwoven Shital Pati reed mat             | `cc-by`    | `Bangladesh Craft Archive`      | `https://commons.wikimedia.org/wiki/Category:Shital_Pati`           | Pending final asset     | Yes                         | `NEEDS_SPECIFIC_FILE_URL` |
