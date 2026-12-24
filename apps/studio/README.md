# 64 Places Sanity Studio (`@64places/studio`)

Sanity v3 Studio workspace defining schemas aligned with `@64places/schema` and the editorial RBAC policy from Spec §5.

## Environment Variables

Set these variables when connecting to a live Sanity project (offline defaults allow `typecheck` and `build` without credentials):

- `SANITY_STUDIO_PROJECT_ID` (fallback: `SANITY_PROJECT_ID`)
- `SANITY_STUDIO_DATASET` (fallback: `SANITY_DATASET`, default: `production`)

## RBAC & Editorial Safety

- Enforce SSO + 2FA in Sanity Manage for all editors and administrators.
- Match custom Sanity roles to `config/roles.ts` (`administrator`, `editor`, `contributor`, `sponsor-manager`, `viewer`).
- **Hard Rule:** AI drafts and contributor edits must never auto-publish factual fares, transport schedules, or safety/permit advice without human editor approval.
- Configure publish webhooks with a 15-minute debounce cooldown before triggering Cloudflare Pages rebuilds.
