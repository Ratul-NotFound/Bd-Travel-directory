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

## 3. Phase 0 Seed Register

Matches every image reference currently declared in `data/seed/districts/sylhet.json`, `data/seed/districts/coxs-bazar.preview.json`, and `data/seed/districts/bogura.preview.json`. Replace each `SEED_PLACEHOLDER` with a verified, licensed AVIF/WebP file (`<= 120 KB` for heroes) and update its `license`, `credit`, and `sourceUrl` before Milestone M1 launch.

| Asset Path                                 | District Slug | Entity / Field                          | Subject                                                                     | `license` | `credit`                   | `sourceUrl` / Archive Ref                                           | Dimensions  | Alt Text (EN + BN) Checked? | Status             |
| ------------------------------------------ | ------------- | --------------------------------------- | --------------------------------------------------------------------------- | --------- | -------------------------- | ------------------------------------------------------------------- | ----------- | --------------------------- | ------------------ |
| `/images/seed/sylhet-hero.webp`            | `sylhet`      | District `heroMedia`                    | Terraced green tea estates in Sylhet under morning mist                     | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with final AVIF/WebP <= 120 KB before M1) | `1600×1067` | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-ratargul.webp`        | `sylhet`      | Place `ratargul-swamp-forest` `media[]` | Wooden boat drifting between flooded trees in Ratargul Swamp Forest         | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1600×1067` | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-jaflong.webp`         | `sylhet`      | Place `jaflong` `media[]`               | Clear Piyain River stones with Meghalaya hills in the background at Jaflong | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1600×1067` | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-bisnakandi.webp`      | `sylhet`      | Place `bisnakandi` `media[]`            | Shallow rocky stream meeting mist-covered hills at Bisnakandi               | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1600×1067` | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-satkora-beef.webp`    | `sylhet`      | Food `satkora-beef` `media`             | Bowl of Sylheti satkora beef curry served with steamed rice                 | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1200×900`  | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-seven-layer-tea.webp` | `sylhet`      | Food `seven-layer-tea` `media`          | Clear glass showing seven distinct color layers of Sylhet tea               | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1200×900`  | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-tea-leaves.webp`      | `sylhet`      | Product `sylhet-orthodox-tea` `media`   | Freshly plucked green tea leaves in a woven basket in Sylhet                | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1200×900`  | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/sylhet-shital-pati.webp`     | `sylhet`      | Product `sylhet-shital-pati` `media`    | Handwoven geometric patterned Shital Pati mat from Sylhet                   | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with verified licensed file before M1)    | `1200×900`  | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/coxs-bazar-hero.webp`        | `coxs-bazar`  | District `heroMedia`                    | Golden sunset waves washing onto Cox's Bazar sandy coastline                | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with final AVIF/WebP <= 120 KB before M1) | `1600×1067` | Yes                         | `SEED_PLACEHOLDER` |
| `/images/seed/bogura-hero.webp`            | `bogura`      | District `heroMedia`                    | Ancient brick citadel walls at Mahasthangarh in Bogura                      | `own`     | `64 Places Editorial Team` | Seed placeholder (replace with final AVIF/WebP <= 120 KB before M1) | `1600×1067` | Yes                         | `SEED_PLACEHOLDER` |
