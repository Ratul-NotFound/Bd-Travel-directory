import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { schemaTypes } from "./schemas/index.js";

const env = typeof process !== "undefined" ? process.env : {};

const projectId =
  env.SANITY_STUDIO_PROJECT_ID?.trim() || env.SANITY_PROJECT_ID?.trim() || "offline-placeholder";

const dataset = env.SANITY_STUDIO_DATASET?.trim() || env.SANITY_DATASET?.trim() || "production";

export default defineConfig({
  name: "cholobangla-studio",
  title: "CholoBangla Editorial Studio",
  projectId,
  dataset,
  plugins: [structureTool()],
  schema: {
    types: schemaTypes,
  },
});
