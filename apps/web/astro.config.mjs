import { URL } from "node:url";
import sitemap from "@astrojs/sitemap";
import tailwind from "@astrojs/tailwind";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://64places.bd",
  output: "static",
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
          return !/\/(?:offline|search|styleguide)(?:\/|$)/.test(pathname);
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
