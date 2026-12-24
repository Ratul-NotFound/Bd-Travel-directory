import { defineCliConfig } from "sanity/cli";

const projectId =
  process.env.SANITY_STUDIO_PROJECT_ID?.trim() ||
  process.env.SANITY_PROJECT_ID?.trim() ||
  "offline-placeholder";

const dataset =
  process.env.SANITY_STUDIO_DATASET?.trim() || process.env.SANITY_DATASET?.trim() || "production";

export default defineCliConfig({
  api: {
    projectId,
    dataset,
  },
});
