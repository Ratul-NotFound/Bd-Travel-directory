import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@64places/config": fileURLToPath(new URL("./packages/config/src/index.ts", import.meta.url)),
      "@64places/db": fileURLToPath(new URL("./packages/db/src/index.ts", import.meta.url)),
      "@64places/schema": fileURLToPath(new URL("./packages/schema/src/index.ts", import.meta.url)),
    },
  },
  test: {
    include: ["**/*.test.ts"],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.astro/**",
      "**/.worktrees/**",
      "**/.superpowers/**",
    ],
  },
});
