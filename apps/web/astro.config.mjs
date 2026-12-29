import process from "node:process";
import { URL } from "node:url";
import node from "@astrojs/node";
import sitemap from "@astrojs/sitemap";
import tailwind from "@astrojs/tailwind";
import vercel from "@astrojs/vercel";
import { defineConfig } from "astro/config";

const useVercelAdapter = process.env.VERCEL === "1" || process.env.ASTRO_ADAPTER === "vercel";
const siteOrigin = process.env.SITE_ORIGIN || "https://cholobangla.vercel.app";

export default defineConfig({
  site: siteOrigin,
  output: "static",
  adapter: useVercelAdapter ? vercel() : node({ mode: "standalone" }),
  security: {
    checkOrigin: false,
    allowedDomains: [
      { hostname: "cholobangla.com", protocol: "https" },
      { hostname: "**.cholobangla.com", protocol: "https" },
      { hostname: "**.vercel.app", protocol: "https" },
      ...(useVercelAdapter
        ? []
        : [
            { hostname: "127.0.0.1", protocol: "http", port: "4321" },
            { hostname: "localhost", protocol: "http", port: "4321" },
          ]),
    ],
  },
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
      serialize: (item) => ({
        ...item,
        lastmod: new Date().toISOString(),
      }),
      filter: (page) => {
        try {
          const { pathname } = new URL(page);
          if (pathname === "/en/" || pathname === "/en") {
            return false;
          }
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
    routing: "manual",
  },
});
