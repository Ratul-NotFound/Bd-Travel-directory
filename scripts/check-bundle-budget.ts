import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const DEFAULT_MAX_JS_GZIP_BYTES = 150 * 1024;

export interface JsBundleFile {
  path: string;
  gzipBytes: number;
}

export interface BudgetEvaluation {
  ok: boolean;
  totalGzipBytes: number;
  maxBytes: number;
  files: JsBundleFile[];
  offenders: JsBundleFile[];
  message: string;
}

const DEFAULT_WEB_DIST_DIR = fileURLToPath(new URL("../apps/web/dist", import.meta.url));

function formatKb(bytes: number): string {
  return (bytes / 1024).toFixed(2);
}

/**
 * Evaluates whether the gzipped JS bundle total stays within the configured byte budget.
 */
export function evaluatePageJsBudget(
  files: JsBundleFile[],
  maxBytes: number = DEFAULT_MAX_JS_GZIP_BYTES,
): BudgetEvaluation {
  if (!Number.isFinite(maxBytes) || maxBytes < 0) {
    throw new Error(`Invalid maxBytes budget: ${maxBytes}`);
  }

  const normalizedFiles = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const totalGzipBytes = normalizedFiles.reduce((sum, file) => sum + file.gzipBytes, 0);
  const ok = totalGzipBytes <= maxBytes;

  if (ok) {
    return {
      ok: true,
      totalGzipBytes,
      maxBytes,
      files: normalizedFiles,
      offenders: [],
      message: `JS bundle budget OK: ${totalGzipBytes} bytes (${formatKb(totalGzipBytes)} KB) gzipped across ${normalizedFiles.length} file(s) (limit: ${formatKb(maxBytes)} KB).`,
    };
  }

  const sortedBySize = [...normalizedFiles].sort((a, b) => b.gzipBytes - a.gzipBytes);
  const individuallyOver = sortedBySize.filter((file) => file.gzipBytes > maxBytes);
  const offenders = individuallyOver.length > 0 ? individuallyOver : sortedBySize;
  const offenderList = offenders
    .map((file) => `${file.path} (${file.gzipBytes} B / ${formatKb(file.gzipBytes)} KB)`)
    .join(", ");

  return {
    ok: false,
    totalGzipBytes,
    maxBytes,
    files: normalizedFiles,
    offenders,
    message: `JS bundle budget exceeded: ${totalGzipBytes} bytes (${formatKb(totalGzipBytes)} KB) > ${maxBytes} bytes (${formatKb(maxBytes)} KB). Offending file(s): ${offenderList}`,
  };
}

async function walkJsFiles(
  rootDir: string,
  currentDir: string,
  results: JsBundleFile[],
): Promise<void> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkJsFiles(rootDir, fullPath, results);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".js")) {
      const contents = await readFile(fullPath);
      const gzipBytes = gzipSync(contents).byteLength;
      const relativePath = path.relative(rootDir, fullPath).replace(/\\/g, "/");
      results.push({ path: relativePath, gzipBytes });
    }
  }
}

/**
 * Collects gzipped byte sizes for all `.js` bundles inside `<distDir>/_astro`.
 * Fails loudly if `<distDir>` itself is missing, while returning `[]` when `_astro`
 * contains zero JS files (static zero-JS pages).
 */
export async function collectAstroJsBundles(distDir: string): Promise<JsBundleFile[]> {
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

  const astroDir = path.join(distDir, "_astro");
  try {
    const astroStats = await stat(astroDir);
    if (!astroStats.isDirectory()) {
      throw new Error(`Expected "${astroDir}" to be a directory.`);
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return [];
    }
    throw err;
  }

  const bundles: JsBundleFile[] = [];
  await walkJsFiles(distDir, astroDir, bundles);
  return bundles.sort((a, b) => a.path.localeCompare(b.path));
}

export async function checkBundleBudget(
  distDir: string = DEFAULT_WEB_DIST_DIR,
  maxBytes: number = DEFAULT_MAX_JS_GZIP_BYTES,
): Promise<BudgetEvaluation> {
  const files = await collectAstroJsBundles(distDir);
  return evaluatePageJsBudget(files, maxBytes);
}

async function main(): Promise<void> {
  const result = await checkBundleBudget();
  for (const file of result.files) {
    console.log(`  - ${file.path}: ${file.gzipBytes} bytes (${formatKb(file.gzipBytes)} KB gz)`);
  }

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
