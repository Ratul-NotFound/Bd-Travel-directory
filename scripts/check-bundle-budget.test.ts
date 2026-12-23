import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_JS_GZIP_BYTES,
  checkBundleBudget,
  collectAstroJsBundles,
  evaluatePageJsBudget,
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
