import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isRouteStale, parseDistrictBundle, parseIsoDateMs } from "@64places/schema";

const DEFAULT_SEED_DIR = fileURLToPath(new URL("../data/seed/districts", import.meta.url));
const DEFAULT_MAX_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface StaleRouteEntry {
  districtSlug: string;
  routeId: string;
  lastVerified: string;
  ageDays: number | null;
}

export interface StaleRouteReport {
  seedDir: string;
  maxDays: number;
  referenceDate: string;
  totalDistricts: number;
  totalRoutes: number;
  freshRoutes: number;
  staleRoutes: StaleRouteEntry[];
}

export interface CheckStaleRoutesOptions {
  maxDays?: number;
  referenceDate?: Date;
}

/**
 * Checks all district seed JSON bundles in `seedDir` and reports routes whose
 * `lastVerified` date is invalid or strictly older than `maxDays` (default 90).
 */
export async function checkStaleRoutes(
  seedDir: string = DEFAULT_SEED_DIR,
  options: CheckStaleRoutesOptions = {},
): Promise<StaleRouteReport> {
  const maxDays = options.maxDays ?? DEFAULT_MAX_DAYS;
  const referenceDate = options.referenceDate ?? new Date();
  const referenceMs = referenceDate.getTime();

  const entries = await readdir(seedDir, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  let totalRoutes = 0;
  const staleRoutes: StaleRouteEntry[] = [];

  for (const fileName of jsonFiles) {
    const rawText = await readFile(path.join(seedDir, fileName), "utf8");
    const bundle = parseDistrictBundle(JSON.parse(rawText));

    for (const route of bundle.routes) {
      totalRoutes += 1;
      if (isRouteStale(route.lastVerified, referenceDate, maxDays)) {
        const verifiedMs = parseIsoDateMs(route.lastVerified);
        const ageDays =
          verifiedMs === null ? null : Math.floor((referenceMs - verifiedMs) / MS_PER_DAY);
        staleRoutes.push({
          districtSlug: bundle.district.slug,
          routeId: route.id,
          lastVerified: route.lastVerified,
          ageDays,
        });
      }
    }
  }

  staleRoutes.sort((a, b) => {
    const ageA = a.ageDays ?? Number.POSITIVE_INFINITY;
    const ageB = b.ageDays ?? Number.POSITIVE_INFINITY;
    if (ageA !== ageB) {
      return ageB - ageA;
    }
    return a.districtSlug.localeCompare(b.districtSlug) || a.routeId.localeCompare(b.routeId);
  });

  return {
    seedDir,
    maxDays,
    referenceDate: referenceDate.toISOString().slice(0, 10),
    totalDistricts: jsonFiles.length,
    totalRoutes,
    freshRoutes: totalRoutes - staleRoutes.length,
    staleRoutes,
  };
}

/**
 * Formats a {@link StaleRouteReport} as a concise Markdown summary suitable for
 * GitHub Step Summaries and weekly maintenance issues.
 */
export function formatStaleRoutesMarkdown(report: StaleRouteReport): string {
  const lines = [
    `## Stale Route Audit (threshold: ${report.maxDays} days)`,
    "",
    `- **Reference date:** ${report.referenceDate}`,
    `- **Districts scanned:** ${report.totalDistricts}`,
    `- **Total routes:** ${report.totalRoutes}`,
    `- **Fresh routes:** ${report.freshRoutes}`,
    `- **Stale routes:** ${report.staleRoutes.length}`,
    "",
  ];

  if (report.staleRoutes.length === 0) {
    lines.push(
      `All ${report.totalRoutes} routes are verified within the last ${report.maxDays} days.`,
    );
    return `${lines.join("\n")}\n`;
  }

  lines.push("| District | Route ID | Last Verified | Age (days) |");
  lines.push("| --- | --- | --- | ---: |");
  for (const item of report.staleRoutes) {
    const ageLabel = item.ageDays === null ? "invalid" : String(item.ageDays);
    lines.push(
      `| \`${item.districtSlug}\` | \`${item.routeId}\` | ${item.lastVerified} | ${ageLabel} |`,
    );
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function parseCliArgs(argv: string[]): {
  seedDir: string;
  maxDays: number;
  failOnStale: boolean;
} {
  let seedDir = DEFAULT_SEED_DIR;
  let maxDays = DEFAULT_MAX_DAYS;
  let failOnStale = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--max-days" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1] ?? "", 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --max-days value: "${argv[i + 1]}"`);
      }
      maxDays = parsed;
      i += 1;
    } else if (arg === "--seed-dir" && argv[i + 1]) {
      seedDir = path.resolve(argv[i + 1] ?? DEFAULT_SEED_DIR);
      i += 1;
    } else if (arg === "--fail-on-stale") {
      failOnStale = true;
    }
  }

  return { seedDir, maxDays, failOnStale };
}

async function main(): Promise<void> {
  const { seedDir, maxDays, failOnStale } = parseCliArgs(process.argv.slice(2));
  const report = await checkStaleRoutes(seedDir, { maxDays });
  process.stdout.write(formatStaleRoutesMarkdown(report));

  if (failOnStale && report.staleRoutes.length > 0) {
    process.exitCode = 1;
  }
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
