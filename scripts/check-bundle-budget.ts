import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { resolveWebStaticDir } from "./web-dist.js";

export { resolveWebStaticDir };

export const DEFAULT_MAX_JS_GZIP_BYTES = 150 * 1024;
export const DEFAULT_MAX_INTERACTIVE_JS_GZIP_BYTES = 250 * 1024;

const INTERACTIVE_ROUTES = new Set([
  "/en/",
  "/bn/",
  "/en/search",
  "/bn/search",
  "/en/plan",
  "/bn/plan",
]);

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

export interface RouteJsInput {
  route: string;
  scripts: JsBundleFile[];
}

export interface RouteJsEntry {
  route: string;
  scripts: JsBundleFile[];
  totalGzipBytes: number;
  maxBytes: number;
  isInteractive: boolean;
  ok: boolean;
  offenders: JsBundleFile[];
}

export interface PerRouteBudgetOptions {
  standardMaxBytes?: number;
  interactiveMaxBytes?: number;
}

export interface PerRouteBudgetEvaluation {
  ok: boolean;
  standardMaxBytes: number;
  interactiveMaxBytes: number;
  routes: RouteJsEntry[];
  failingRoutes: RouteJsEntry[];
  maxStandardRoute: RouteJsEntry | null;
  maxInteractiveRoute: RouteJsEntry | null;
  message: string;
}

const SCRIPT_SRC_RE = /<script\b([^>]*?)\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi;
const SCRIPT_TYPE_RE = /\btype\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i;

function formatKb(bytes: number): string {
  return (bytes / 1024).toFixed(2);
}

function normalizeRoute(route: string): string {
  const withLeadingSlash = route.startsWith("/") ? route : `/${route}`;
  const withoutIndex = withLeadingSlash.replace(/\/index\.html$/i, "/");
  if (withoutIndex === "/en" || withoutIndex === "/en/") {
    return "/en/";
  }
  if (withoutIndex === "/bn" || withoutIndex === "/bn/") {
    return "/bn/";
  }
  return withoutIndex.length > 1 ? withoutIndex.replace(/\/+$/, "") : withoutIndex;
}

/**
 * Returns true for interactive/map routes permitted up to the 250 KB gzipped JS budget.
 */
export function isInteractiveRoute(route: string): boolean {
  return INTERACTIVE_ROUTES.has(normalizeRoute(route));
}

/**
 * Extracts deduplicated local `/_astro/*.js` script src paths from HTML markup,
 * ignoring inline/JSON-LD scripts, external origins, and `/pagefind/` vendor search chunks.
 */
export function extractLocalAstroScriptSrcs(html: string): string[] {
  const seen = new Set<string>();
  SCRIPT_SRC_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = SCRIPT_SRC_RE.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    const typeMatch = SCRIPT_TYPE_RE.exec(attrs);
    const scriptType = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? "").toLowerCase();
    if (scriptType === "application/ld+json") {
      continue;
    }

    const rawSrc = match[2] ?? match[3] ?? match[4] ?? "";
    if (!rawSrc || rawSrc.startsWith("//") || /^https?:/i.test(rawSrc)) {
      continue;
    }

    const cleanPath = rawSrc.split(/[?#]/, 1)[0] ?? "";
    if (!cleanPath.startsWith("/_astro/")) {
      continue;
    }
    if (cleanPath.startsWith("/pagefind/") || !/\.(?:m?js)$/i.test(cleanPath)) {
      continue;
    }

    seen.add(cleanPath);
  }

  return Array.from(seen).sort((a, b) => a.localeCompare(b));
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

/**
 * Evaluates gzipped JS script budgets independently for each built HTML route.
 */
export function evaluatePerRouteJsBudgets(
  routeInputs: readonly RouteJsInput[],
  options: PerRouteBudgetOptions = {},
): PerRouteBudgetEvaluation {
  const standardMaxBytes = options.standardMaxBytes ?? DEFAULT_MAX_JS_GZIP_BYTES;
  const interactiveMaxBytes = options.interactiveMaxBytes ?? DEFAULT_MAX_INTERACTIVE_JS_GZIP_BYTES;

  if (!Number.isFinite(standardMaxBytes) || standardMaxBytes < 0) {
    throw new Error(`Invalid standardMaxBytes budget: ${standardMaxBytes}`);
  }
  if (!Number.isFinite(interactiveMaxBytes) || interactiveMaxBytes < 0) {
    throw new Error(`Invalid interactiveMaxBytes budget: ${interactiveMaxBytes}`);
  }

  const routes: RouteJsEntry[] = [...routeInputs]
    .map((input) => {
      const route = normalizeRoute(input.route);
      const isInteractive = isInteractiveRoute(route);
      const maxBytes = isInteractive ? interactiveMaxBytes : standardMaxBytes;
      const evaluation = evaluatePageJsBudget(input.scripts, maxBytes);
      return {
        route,
        scripts: evaluation.files,
        totalGzipBytes: evaluation.totalGzipBytes,
        maxBytes,
        isInteractive,
        ok: evaluation.ok,
        offenders: evaluation.offenders,
      };
    })
    .sort((a, b) => a.route.localeCompare(b.route));

  const failingRoutes = routes.filter((entry) => !entry.ok);
  const pickLargest = (items: RouteJsEntry[]): RouteJsEntry | null =>
    items.reduce<RouteJsEntry | null>(
      (best, current) => (!best || current.totalGzipBytes > best.totalGzipBytes ? current : best),
      null,
    );

  const maxStandardRoute = pickLargest(routes.filter((r) => !r.isInteractive));
  const maxInteractiveRoute = pickLargest(routes.filter((r) => r.isInteractive));

  if (failingRoutes.length === 0) {
    const stdSummary = maxStandardRoute
      ? `max standard: ${maxStandardRoute.route} (${formatKb(maxStandardRoute.totalGzipBytes)} KB / ${formatKb(standardMaxBytes)} KB)`
      : "no standard routes";
    const intSummary = maxInteractiveRoute
      ? `max interactive: ${maxInteractiveRoute.route} (${formatKb(maxInteractiveRoute.totalGzipBytes)} KB / ${formatKb(interactiveMaxBytes)} KB)`
      : "no interactive routes";

    return {
      ok: true,
      standardMaxBytes,
      interactiveMaxBytes,
      routes,
      failingRoutes: [],
      maxStandardRoute,
      maxInteractiveRoute,
      message: `Per-route JS bundle budgets OK across ${routes.length} HTML route(s) (${stdSummary}; ${intSummary}).`,
    };
  }

  const details = failingRoutes
    .map((entry) => {
      const label = entry.isInteractive ? "interactive" : "standard";
      const offenderList = entry.offenders
        .map((file) => `${file.path} (${formatKb(file.gzipBytes)} KB)`)
        .join(", ");
      return `${entry.route} [${label}]: ${formatKb(entry.totalGzipBytes)} KB > ${formatKb(entry.maxBytes)} KB (${offenderList})`;
    })
    .join("; ");

  return {
    ok: false,
    standardMaxBytes,
    interactiveMaxBytes,
    routes,
    failingRoutes,
    maxStandardRoute,
    maxInteractiveRoute,
    message: `Per-route JS bundle budget exceeded on ${failingRoutes.length} route(s): ${details}`,
  };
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
 * Collects gzipped byte sizes for all `.js` bundles inside `<distDir>/_astro`.
 * Fails loudly if `<distDir>` itself is missing, while returning `[]` when `_astro`
 * contains zero JS files (static zero-JS pages).
 */
export async function collectAstroJsBundles(distDir: string): Promise<JsBundleFile[]> {
  const staticDir = resolveWebStaticDir(distDir);
  await assertDistDirectory(staticDir);

  const astroDir = path.join(staticDir, "_astro");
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
  await walkJsFiles(staticDir, astroDir, bundles);
  return bundles.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Scans every built HTML file in `<distDir>` (excluding `<distDir>/pagefind/`)
 * and resolves the gzipped size of each referenced `/_astro/*.js` script.
 */
export async function collectPerRouteJsBudgets(distDir: string): Promise<RouteJsInput[]> {
  const staticDir = resolveWebStaticDir(distDir);
  await assertDistDirectory(staticDir);

  const htmlFiles: string[] = [];
  await walkHtmlFiles(staticDir, staticDir, htmlFiles);
  htmlFiles.sort((a, b) => a.localeCompare(b));

  const gzipCache = new Map<string, number>();
  const results: RouteJsInput[] = [];

  for (const htmlFile of htmlFiles) {
    const relHtml = path.relative(staticDir, htmlFile).replace(/\\/g, "/");
    const route = normalizeRoute(`/${relHtml}`);
    const html = await readFile(htmlFile, "utf8");
    const scriptSrcs = extractLocalAstroScriptSrcs(html);

    const scripts: JsBundleFile[] = [];
    for (const src of scriptSrcs) {
      const relativeScriptPath = src.replace(/^\/+/, "");
      let gzipBytes = gzipCache.get(relativeScriptPath);
      if (gzipBytes === undefined) {
        const scriptFullPath = path.join(staticDir, relativeScriptPath);
        const contents = await readFile(scriptFullPath);
        gzipBytes = gzipSync(contents).byteLength;
        gzipCache.set(relativeScriptPath, gzipBytes);
      }
      scripts.push({ path: relativeScriptPath, gzipBytes });
    }

    results.push({ route, scripts });
  }

  return results;
}

export async function checkBundleBudget(
  distDir?: string,
  maxBytes: number = DEFAULT_MAX_JS_GZIP_BYTES,
): Promise<BudgetEvaluation> {
  const files = await collectAstroJsBundles(resolveWebStaticDir(distDir));
  return evaluatePageJsBudget(files, maxBytes);
}

export async function checkPerRouteBundleBudget(
  distDir?: string,
  options: PerRouteBudgetOptions = {},
): Promise<PerRouteBudgetEvaluation> {
  const routeInputs = await collectPerRouteJsBudgets(resolveWebStaticDir(distDir));
  return evaluatePerRouteJsBudgets(routeInputs, options);
}

async function main(): Promise<void> {
  const result = await checkPerRouteBundleBudget();
  const nonZeroRoutes = result.routes
    .filter((entry) => entry.totalGzipBytes > 0)
    .sort((a, b) => b.totalGzipBytes - a.totalGzipBytes);

  for (const entry of nonZeroRoutes.slice(0, 12)) {
    const kind = entry.isInteractive ? "interactive" : "standard";
    const status = entry.ok ? "OK" : "OVER";
    console.log(
      `  - [${status}] ${entry.route} (${kind}): ${entry.totalGzipBytes} bytes (${formatKb(entry.totalGzipBytes)} KB / ${formatKb(entry.maxBytes)} KB gz)`,
    );
  }

  if (nonZeroRoutes.length > 12) {
    console.log(`  ... plus ${nonZeroRoutes.length - 12} more route(s) with JS.`);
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
