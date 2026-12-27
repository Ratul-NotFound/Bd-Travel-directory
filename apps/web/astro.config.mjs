import process from "node:process";
import { URL } from "node:url";
import node from "@astrojs/node";
import sitemap from "@astrojs/sitemap";
import tailwind from "@astrojs/tailwind";
import vercel from "@astrojs/vercel";
import { defineConfig } from "astro/config";

const useVercelAdapter = process.env.VERCEL === "1" || process.env.ASTRO_ADAPTER === "vercel";

export default defineConfig({
  site: "https://64places.bd",
  output: "static",
  adapter: useVercelAdapter ? vercel() : node({ mode: "standalone" }),
  integrations: [
    tailwind({
      applyBaseStyles: false,
    }),
    sitemap({
      i18n: {
        defaultLocale: "en",
        locales: {
          en: "en",
          bn: "bn",
        },
      },
      filter: (page) => {
        try {
          const { pathname } = new URL(page);
          return !/\/(?:offline|search|styleguide|admin|partner\/status|api)(?:\/|$)/.test(
            pathname,
          );
        } catch {
          return true;
        }
      },
    }),
  ],
  i18n: {
    defaultLocale: "en",
    locales: ["en", "bn"],
    routing: {
      prefixDefaultLocale: true,
      redirectToDefaultLocale: false,
    },
  },
});
