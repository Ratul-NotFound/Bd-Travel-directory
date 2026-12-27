import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveWebStaticDir } from "./web-dist.js";

export { resolveWebStaticDir };

export interface MissingCspHash {
  hash: string;
  files: string[];
}

export interface CspHashCheckResult {
  ok: boolean;
  htmlFileCount: number;
  allowedHashCount: number;
  foundHashCount: number;
  missing: MissingCspHash[];
  stale: string[];
  message: string;
}

const SCRIPT_TAG_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const SCRIPT_SRC_ATTR_RE = /\bsrc\s*=/i;
const SCRIPT_TYPE_RE = /\btype\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i;
const NON_EXECUTABLE_SCRIPT_TYPES = new Set(["application/ld+json", "application/json"]);
const SHA256_TOKEN_RE = /'(sha256-[A-Za-z0-9+/=]+)'/g;

function computeSha256Hash(body: string): string {
  return `sha256-${createHash("sha256").update(body, "utf8").digest("base64")}`;
}

/**
 * Parses `'sha256-...'` hashes declared inside the `script-src` directive of the global `/*`
 * block in a Cloudflare Pages `_headers` file.
 */
export function parseCspScriptHashes(headersContent: string): Set<string> {
  let inGlobalBlock = false;
  let cspValue: string | null = null;

  for (const line of headersContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    if (!/^\s/.test(line)) {
      inGlobalBlock = trimmed === "/*";
      continue;
    }

    if (!inGlobalBlock) {
      continue;
    }

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) {
      continue;
    }
    const key = trimmed.slice(0, colonIndex).trim().toLowerCase();
    if (key === "content-security-policy") {
      cspValue = trimmed.slice(colonIndex + 1).trim();
    }
  }

  if (!cspValue) {
    throw new Error('Missing "Content-Security-Policy" header in global "/*" block of _headers.');
  }

  const scriptSrcDirective = cspValue
    .split(";")
    .map((part) => part.trim())
    .find((part) => /^script-src(?:\s|$)/i.test(part));

  if (!scriptSrcDirective) {
    throw new Error('Missing "script-src" directive inside Content-Security-Policy header.');
  }

  const hashes = new Set<string>();
  SHA256_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SHA256_TOKEN_RE.exec(scriptSrcDirective)) !== null) {
    const hash = match[1];
    if (hash) {
      hashes.add(hash);
    }
  }

  return hashes;
}

/**
 * Extracts deduplicated Base64 SHA-256 hashes for executable inline `<script>` tags in HTML,
 * ignoring external `<script src=...>`, empty tags, `application/ld+json`, and `application/json`.
 */
export function extractExecutableInlineScriptHashes(html: string): string[] {
  const seen = new Set<string>();
  SCRIPT_TAG_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = SCRIPT_TAG_RE.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";

    if (!body || SCRIPT_SRC_ATTR_RE.test(attrs)) {
      continue;
    }

    const typeMatch = SCRIPT_TYPE_RE.exec(attrs);
    const scriptType = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? "").toLowerCase();
    if (NON_EXECUTABLE_SCRIPT_TYPES.has(scriptType)) {
      continue;
    }

    seen.add(computeSha256Hash(body));
  }

  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

async function assertDistDirectory(distDir: string): Promise<void> {
  let distStats;
  try {
    distStats = await stat(distDir);
  } catch {
    throw new Error(
      `Build output directory not found at "${distDir}". Run "pnpm --filter @64places/web build" first.`,
    );
  }

  if (!distStats.isDirectory()) {
    throw new Error(`Expected "${distDir}" to be a build output directory.`);
  }
}

async function walkHtmlFiles(
  distDir: string,
  currentDir: string,
  results: string[],
): Promise<void> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      if (path.relative(distDir, fullPath).replace(/\\/g, "/") === "pagefind") {
        continue;
      }
      await walkHtmlFiles(distDir, fullPath, results);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".html")) {
      results.push(fullPath);
    }
  }
}

/**
 * Verifies that every executable inline `<script>` across all built HTML pages (excluding
 * `<distDir>/pagefind/`) has its SHA-256 hash allowlisted in `<distDir>/_headers`.
 */
export async function checkCspHashes(distDir?: string): Promise<CspHashCheckResult> {
  const staticDir = resolveWebStaticDir(distDir);
  await assertDistDirectory(staticDir);

  const headersPath = path.join(staticDir, "_headers");
  let headersContent: string;
  try {
    headersContent = await readFile(headersPath, "utf8");
  } catch {
    throw new Error(
      `Cloudflare headers file not found at "${headersPath}". Ensure apps/web/public/_headers is present before building.`,
    );
  }

  const allowedHashes = parseCspScriptHashes(headersContent);

  const htmlFiles: string[] = [];
  await walkHtmlFiles(staticDir, staticDir, htmlFiles);
  htmlFiles.sort((a, b) => a.localeCompare(b));

  const hashToFiles = new Map<string, string[]>();
  for (const htmlFile of htmlFiles) {
    const relPath = path.relative(staticDir, htmlFile).replace(/\\/g, "/");
    const html = await readFile(htmlFile, "utf8");
    const scriptHashes = extractExecutableInlineScriptHashes(html);
    for (const hash of scriptHashes) {
      const files = hashToFiles.get(hash);
      if (files) {
        files.push(relPath);
      } else {
        hashToFiles.set(hash, [relPath]);
      }
    }
  }

  const missing: MissingCspHash[] = [];
  for (const [hash, files] of hashToFiles) {
    if (!allowedHashes.has(hash)) {
      missing.push({ hash, files });
    }
  }
  missing.sort((a, b) => a.hash.localeCompare(b.hash));

  const stale = Array.from(allowedHashes)
    .filter((hash) => !hashToFiles.has(hash))
    .sort((a, b) => a.localeCompare(b));

  if (missing.length > 0) {
    const details = missing
      .map((item) => {
        const sample = item.files.slice(0, 3).join(", ");
        const extra = item.files.length > 3 ? ` (+${item.files.length - 3} more)` : "";
        return `'${item.hash}' -> ${sample}${extra}`;
      })
      .join("; ");

    return {
      ok: false,
      htmlFileCount: htmlFiles.length,
      allowedHashCount: allowedHashes.size,
      foundHashCount: hashToFiles.size,
      missing,
      stale,
      message: `CSP script-src missing ${missing.length} inline script hash(es): ${details}`,
    };
  }

  const staleNote =
    stale.length > 0 ? ` (${stale.length} unused hash(es) in _headers: ${stale.join(", ")})` : "";

  return {
    ok: true,
    htmlFileCount: htmlFiles.length,
    allowedHashCount: allowedHashes.size,
    foundHashCount: hashToFiles.size,
    missing: [],
    stale,
    message: `CSP inline script hashes OK across ${htmlFiles.length} HTML file(s): ${hashToFiles.size}/${allowedHashes.size} hash(es) matched${staleNote}.`,
  };
}

async function main(): Promise<void> {
  const result = await checkCspHashes();
  if (!result.ok) {
    console.error(result.message);
    process.exitCode = 1;
    return;
  }
  console.log(result.message);
}

const entryArg = process.argv[1];
const isMain =
  entryArg !== undefined && pathToFileURL(path.resolve(entryArg)).href === import.meta.url;

if (isMain) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
