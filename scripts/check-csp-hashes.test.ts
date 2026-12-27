import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkCspHashes,
  extractExecutableInlineScriptHashes,
  parseCspScriptHashes,
  resolveWebStaticDir,
} from "./check-csp-hashes.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function sha256(body: string): string {
  return `sha256-${createHash("sha256").update(body, "utf8").digest("base64")}`;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("parseCspScriptHashes", () => {
  it("extracts sha256 hashes from script-src in the global /* block only", () => {
    const headers = `
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-aaa111=' 'sha256-bbb222='; style-src 'self' 'sha256-ignoredStyle='
  X-Content-Type-Options: nosniff

/other/*
  Content-Security-Policy: script-src 'sha256-notGlobal='
`;
    const hashes = parseCspScriptHashes(headers);
    expect([...hashes].sort()).toEqual(["sha256-aaa111=", "sha256-bbb222="]);
  });

  it("throws when /* Content-Security-Policy or script-src is missing", () => {
    expect(() => parseCspScriptHashes("/*\n  X-Frame-Options: DENY\n")).toThrow(
      /Content-Security-Policy/,
    );
    expect(() =>
      parseCspScriptHashes("/*\n  Content-Security-Policy: default-src 'self'\n"),
    ).toThrow(/script-src/);
  });
});

describe("extractExecutableInlineScriptHashes", () => {
  it("hashes inline executable scripts and ignores external, empty, ld+json, and json scripts", () => {
    const inlineClassic = "(() => { window.ok = true; })();";
    const inlineModule = 'import("/pagefind/pagefind.js");';
    const html = `
      <!doctype html>
      <html>
        <head>
          <script type="application/ld+json">{"@context":"https://schema.org"}</script>
          <script type="application/json" id="map-data">{"sylhet":true}</script>
          <script type="module" src="/_astro/app.js"></script>
          <script src='/_astro/other.js'></script>
          <script></script>
          <script>${inlineClassic}</script>
        </head>
        <body>
          <script type="module">${inlineModule}</script>
        </body>
      </html>
    `;

    expect(extractExecutableInlineScriptHashes(html).sort()).toEqual(
      [sha256(inlineClassic), sha256(inlineModule)].sort(),
    );
  });
});

describe("checkCspHashes", () => {
  it("passes when every built HTML inline script hash is present in _headers and skips pagefind/", async () => {
    const distDir = await makeTempDir("64places-csp-ok-");
    await mkdir(path.join(distDir, "en"), { recursive: true });
    await mkdir(path.join(distDir, "pagefind"), { recursive: true });

    const scriptA = "console.log('a');";
    const scriptB = "console.log('b');";
    const hashA = sha256(scriptA);
    const hashB = sha256(scriptB);

    await writeFile(
      path.join(distDir, "_headers"),
      `/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' '${hashA}' '${hashB}'\n`,
      "utf8",
    );
    await writeFile(
      path.join(distDir, "en", "index.html"),
      `<script>${scriptA}</script><script type="module">${scriptB}</script>`,
      "utf8",
    );
    await writeFile(
      path.join(distDir, "pagefind", "index.html"),
      `<script>console.log('ignored pagefind');</script>`,
      "utf8",
    );

    const result = await checkCspHashes(distDir);
    expect(result.ok).toBe(true);
    expect(result.missing).toEqual([]);
    expect(result.htmlFileCount).toBe(1);
    expect(result.foundHashCount).toBe(2);
  });

  it("fails loudly listing offending routes when an inline script hash is missing from _headers", async () => {
    const distDir = await makeTempDir("64places-csp-fail-");
    await mkdir(path.join(distDir, "en", "contact"), { recursive: true });

    const allowedScript = "console.log('allowed');";
    const rogueScript = "console.log('unlisted');";
    const allowedHash = sha256(allowedScript);
    const rogueHash = sha256(rogueScript);

    await writeFile(
      path.join(distDir, "_headers"),
      `/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' '${allowedHash}'\n`,
      "utf8",
    );
    await writeFile(
      path.join(distDir, "en", "contact", "index.html"),
      `<script>${allowedScript}</script><script type="module">${rogueScript}</script>`,
      "utf8",
    );

    const result = await checkCspHashes(distDir);
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual([
      {
        hash: rogueHash,
        files: ["en/contact/index.html"],
      },
    ]);
    expect(result.message).toContain(rogueHash);
    expect(result.message).toContain("en/contact/index.html");
  });

  it("throws when dist/_headers is missing", async () => {
    const distDir = await makeTempDir("64places-csp-no-headers-");
    await expect(checkCspHashes(distDir)).rejects.toThrow(/_headers/);
  });

  it("resolves dist/client when dist/client/en/index.html or dist/client/index.html exists and falls back to dist/", async () => {
    const distWithClient = await makeTempDir("64places-csp-client-");
    await mkdir(path.join(distWithClient, "client", "en"), { recursive: true });
    const inlineScript = "console.log('client');";
    const hash = sha256(inlineScript);

    await writeFile(
      path.join(distWithClient, "client", "_headers"),
      `/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' '${hash}'\n`,
      "utf8",
    );
    await writeFile(
      path.join(distWithClient, "client", "en", "index.html"),
      `<script>${inlineScript}</script>`,
      "utf8",
    );

    expect(resolveWebStaticDir(distWithClient)).toBe(path.join(distWithClient, "client"));
    const clientResult = await checkCspHashes(distWithClient);
    expect(clientResult.ok).toBe(true);
    expect(clientResult.htmlFileCount).toBe(1);

    const distFallback = await makeTempDir("64places-csp-fallback-");
    await mkdir(path.join(distFallback, "en"), { recursive: true });
    await writeFile(path.join(distFallback, "en", "index.html"), "<html></html>", "utf8");
    expect(resolveWebStaticDir(distFallback)).toBe(distFallback);
  });
});
