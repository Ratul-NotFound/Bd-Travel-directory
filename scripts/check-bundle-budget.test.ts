import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_INTERACTIVE_JS_GZIP_BYTES,
  DEFAULT_MAX_JS_GZIP_BYTES,
  checkBundleBudget,
  checkPerRouteBundleBudget,
  collectAstroJsBundles,
  evaluatePageJsBudget,
  evaluatePerRouteJsBudgets,
  extractLocalAstroScriptSrcs,
  isInteractiveRoute,
  resolveWebStaticDir,
} from "./check-bundle-budget.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("evaluatePageJsBudget", () => {
  it("exports the Spec §1.2 150 KB gzipped page JS budget", () => {
    expect(DEFAULT_MAX_JS_GZIP_BYTES).toBe(150 * 1024);
  });

  it("passes cleanly with 0 bytes when there are no JS files", () => {
    const result = evaluatePageJsBudget([], DEFAULT_MAX_JS_GZIP_BYTES);

    expect(result.ok).toBe(true);
    expect(result.totalGzipBytes).toBe(0);
    expect(result.offenders).toEqual([]);
  });

  it("passes when total gzipped JS is at or below the 150 KB limit", () => {
    const files = [
      { path: "_astro/island-a.js", gzipBytes: 80 * 1024 },
      { path: "_astro/island-b.js", gzipBytes: 70 * 1024 },
    ];

    const result = evaluatePageJsBudget(files, DEFAULT_MAX_JS_GZIP_BYTES);

    expect(result.ok).toBe(true);
    expect(result.totalGzipBytes).toBe(150 * 1024);
    expect(result.offenders).toEqual([]);
  });

  it("fails with offending file paths when a single file exceeds the budget", () => {
    const files = [
      { path: "_astro/small.js", gzipBytes: 12 * 1024 },
      { path: "_astro/oversized.js", gzipBytes: 155 * 1024 },
    ];

    const result = evaluatePageJsBudget(files, DEFAULT_MAX_JS_GZIP_BYTES);

    expect(result.ok).toBe(false);
    expect(result.totalGzipBytes).toBe(167 * 1024);
    expect(result.offenders.map((file) => file.path)).toEqual(["_astro/oversized.js"]);
    expect(result.message).toContain("_astro/oversized.js");
  });

  it("fails with contributing file paths when combined files exceed the budget", () => {
    const files = [
      { path: "_astro/chunk-alpha.js", gzipBytes: 90 * 1024 },
      { path: "_astro/chunk-beta.js", gzipBytes: 75 * 1024 },
    ];

    const result = evaluatePageJsBudget(files, DEFAULT_MAX_JS_GZIP_BYTES);

    expect(result.ok).toBe(false);
    expect(result.totalGzipBytes).toBe(165 * 1024);
    expect(result.offenders.map((file) => file.path)).toEqual([
      "_astro/chunk-alpha.js",
      "_astro/chunk-beta.js",
    ]);
    expect(result.message).toContain("_astro/chunk-alpha.js");
    expect(result.message).toContain("_astro/chunk-beta.js");
  });
});

describe("collectAstroJsBundles & checkBundleBudget", () => {
  it("throws a clear error when the dist directory is missing", async () => {
    const missingDir = path.join(os.tmpdir(), "64places-missing-dist-dir");

    await expect(collectAstroJsBundles(missingDir)).rejects.toThrow(
      /Build output directory not found/,
    );
  });

  it("passes with 0 bytes when dist/_astro contains only CSS and zero JS files", async () => {
    const distDir = await makeTempDir("64places-dist-css-only-");
    const astroDir = path.join(distDir, "_astro");
    await mkdir(astroDir, { recursive: true });
    await writeFile(path.join(astroDir, "styleguide.css"), "body { margin: 0; }", "utf8");

    const result = await checkBundleBudget(distDir);

    expect(result.ok).toBe(true);
    expect(result.totalGzipBytes).toBe(0);
    expect(result.files).toEqual([]);
  });
});

describe("isInteractiveRoute & extractLocalAstroScriptSrcs", () => {
  it("classifies home, search, and plan routes in en/bn as interactive", () => {
    expect(DEFAULT_MAX_INTERACTIVE_JS_GZIP_BYTES).toBe(250 * 1024);
    expect(isInteractiveRoute("/en/")).toBe(true);
    expect(isInteractiveRoute("/bn/")).toBe(true);
    expect(isInteractiveRoute("/en/search")).toBe(true);
    expect(isInteractiveRoute("/bn/search/")).toBe(true);
    expect(isInteractiveRoute("/en/plan")).toBe(true);
    expect(isInteractiveRoute("/bn/plan")).toBe(true);

    expect(isInteractiveRoute("/en/districts/bogura")).toBe(false);
    expect(isInteractiveRoute("/bn/places/sixty-dome-mosque")).toBe(false);
    expect(isInteractiveRoute("/en/about")).toBe(false);
  });

  it("extracts deduplicated local /_astro/*.js script srcs and ignores external/pagefind/json-ld", () => {
    const html = `
      <script type="application/ld+json">{"@context":"https://schema.org"}</script>
      <script type="module" src="/_astro/map.abc123.js"></script>
      <script type="module" src="/_astro/map.abc123.js"></script>
      <script src='/_astro/search.def456.js?v=1'></script>
      <script src="/pagefind/pagefind.js"></script>
      <script src="https://cdn.example.com/analytics.js"></script>
    `;
    expect(extractLocalAstroScriptSrcs(html)).toEqual([
      "/_astro/map.abc123.js",
      "/_astro/search.def456.js",
    ]);
  });
});

describe("evaluatePerRouteJsBudgets & checkPerRouteBundleBudget", () => {
  it("rejects any standard route exceeding 150 KB while allowing interactive routes up to 250 KB", () => {
    const result = evaluatePerRouteJsBudgets([
      {
        route: "/en/districts/bogura",
        scripts: [{ path: "_astro/district.js", gzipBytes: 151 * 1024 }],
      },
      {
        route: "/en/",
        scripts: [{ path: "_astro/map.js", gzipBytes: 240 * 1024 }],
      },
      {
        route: "/bn/plan",
        scripts: [{ path: "_astro/plan.js", gzipBytes: 250 * 1024 }],
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.failingRoutes.map((r) => r.route)).toEqual(["/en/districts/bogura"]);
    expect(result.message).toContain("/en/districts/bogura");
    expect(result.message).toContain("_astro/district.js");
  });

  it("rejects an interactive route exceeding 250 KB", () => {
    const result = evaluatePerRouteJsBudgets([
      {
        route: "/bn/search",
        scripts: [{ path: "_astro/search.js", gzipBytes: 251 * 1024 }],
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.failingRoutes.map((r) => r.route)).toEqual(["/bn/search"]);
    expect(result.message).toContain("/bn/search");
  });

  it("scans HTML files in distDir, skips dist/pagefind/, and enforces budgets per route", async () => {
    const distDir = await makeTempDir("64places-per-route-");
    await mkdir(path.join(distDir, "_astro"), { recursive: true });
    await mkdir(path.join(distDir, "pagefind"), { recursive: true });
    await mkdir(path.join(distDir, "en", "districts", "bogura"), { recursive: true });
    await mkdir(path.join(distDir, "en", "search"), { recursive: true });

    await writeFile(path.join(distDir, "_astro", "tiny.js"), "console.log('hi');", "utf8");
    await writeFile(
      path.join(distDir, "pagefind", "index.html"),
      "<script src='/_astro/missing.js'></script>",
      "utf8",
    );
    await writeFile(
      path.join(distDir, "en", "districts", "bogura", "index.html"),
      `<!doctype html><html><head><script type="module" src="/_astro/tiny.js"></script><script src="/pagefind/pagefind.js"></script></head><body></body></html>`,
      "utf8",
    );
    await writeFile(
      path.join(distDir, "en", "search", "index.html"),
      `<!doctype html><html><head><script type="module" src="/_astro/tiny.js"></script></head><body></body></html>`,
      "utf8",
    );

    const result = await checkPerRouteBundleBudget(distDir);
    expect(result.ok).toBe(true);
    expect(result.routes.map((r) => r.route)).toEqual(["/en/districts/bogura", "/en/search"]);
  });
});

describe("resolveWebStaticDir", () => {
  it("picks dist/client when dist/client/en/index.html or dist/client/index.html exists", async () => {
    const distWithLocale = await makeTempDir("64places-dist-client-en-");
    await mkdir(path.join(distWithLocale, "client", "en"), { recursive: true });
    await writeFile(
      path.join(distWithLocale, "client", "en", "index.html"),
      "<html></html>",
      "utf8",
    );
    expect(resolveWebStaticDir(distWithLocale)).toBe(path.join(distWithLocale, "client"));

    const distWithRoot = await makeTempDir("64places-dist-client-root-");
    await mkdir(path.join(distWithRoot, "client"), { recursive: true });
    await writeFile(path.join(distWithRoot, "client", "index.html"), "<html></html>", "utf8");
    expect(resolveWebStaticDir(distWithRoot)).toBe(path.join(distWithRoot, "client"));
  });

  it("picks .vercel/output/static or dist/client from an app root, and falls back to dist/", async () => {
    const appRoot = await makeTempDir("64places-app-root-");
    await mkdir(path.join(appRoot, "dist", "client", "en"), { recursive: true });
    await writeFile(
      path.join(appRoot, "dist", "client", "en", "index.html"),
      "<html></html>",
      "utf8",
    );
    expect(resolveWebStaticDir(appRoot)).toBe(path.join(appRoot, "dist", "client"));

    await mkdir(path.join(appRoot, ".vercel", "output", "static", "en"), { recursive: true });
    await writeFile(
      path.join(appRoot, ".vercel", "output", "static", "en", "index.html"),
      "<html></html>",
      "utf8",
    );
    expect(resolveWebStaticDir(appRoot)).toBe(path.join(appRoot, ".vercel", "output", "static"));

    const staticOnlyDist = await makeTempDir("64places-dist-fallback-");
    await mkdir(path.join(staticOnlyDist, "en"), { recursive: true });
    await writeFile(path.join(staticOnlyDist, "en", "index.html"), "<html></html>", "utf8");
    expect(resolveWebStaticDir(staticOnlyDist)).toBe(staticOnlyDist);
  });
});
