import { existsSync, type Dirent } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseDistrictBundle,
  type District,
  type DistrictBundle,
  type Food,
  type Place,
  type Product,
} from "@64places/schema";
import type { ContentSource, DistrictFilter } from "./types.js";

function resolveDefaultSeedDir(): string {
  const startDirs = [dirname(fileURLToPath(import.meta.url)), process.cwd()];
  for (const start of startDirs) {
    let current = resolve(start);
    for (let depth = 0; depth < 8; depth += 1) {
      const candidate = join(current, "data", "seed", "districts");
      if (existsSync(candidate)) {
        return candidate;
      }
      const parent = dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }
  }
  return fileURLToPath(new URL("../../../../../data/seed/districts", import.meta.url));
}

const DEFAULT_SEED_DIR = resolveDefaultSeedDir();

interface ZodIssueLike {
  path: Array<string | number>;
  message: string;
}

function isZodErrorLike(err: unknown): err is { issues: ZodIssueLike[] } {
  return (
    typeof err === "object" &&
    err !== null &&
    "issues" in err &&
    Array.isArray((err as { issues: unknown }).issues)
  );
}

function formatErrorMessage(err: unknown): string {
  if (isZodErrorLike(err)) {
    return err.issues
      .map((issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`)
      .join("; ");
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

/**
 * File-backed {@link ContentSource} that reads and validates district bundles
 * from local JSON seed files.
 */
export class LocalJsonContentSource implements ContentSource {
  private readonly seedDir: string;
  private bundlesCache: Map<string, DistrictBundle> | null = null;

  constructor(seedDir: string = DEFAULT_SEED_DIR) {
    this.seedDir = seedDir;
  }

  private async loadBundles(): Promise<Map<string, DistrictBundle>> {
    if (this.bundlesCache) {
      return this.bundlesCache;
    }

    let entries: Dirent[];
    try {
      entries = await readdir(this.seedDir, { withFileTypes: true });
    } catch (err) {
      throw new Error(
        `Failed to read seed directory "${this.seedDir}": ${formatErrorMessage(err)}`,
        { cause: err },
      );
    }

    const jsonFiles = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    if (jsonFiles.length === 0) {
      throw new Error(`No JSON seed files found in seed directory "${this.seedDir}"`);
    }

    const loaded = new Map<string, DistrictBundle>();

    for (const fileName of jsonFiles) {
      const filePath = join(this.seedDir, fileName);

      let rawText: string;
      try {
        rawText = await readFile(filePath, "utf8");
      } catch (err) {
        throw new Error(
          `Failed to read seed file "${fileName}" at "${filePath}": ${formatErrorMessage(err)}`,
          { cause: err },
        );
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawText);
      } catch (err) {
        throw new Error(
          `Invalid JSON syntax in seed file "${fileName}": ${formatErrorMessage(err)}`,
          { cause: err },
        );
      }

      let bundle: DistrictBundle;
      try {
        bundle = parseDistrictBundle(rawJson);
      } catch (err) {
        throw new Error(
          `Schema validation failed for seed file "${fileName}": ${formatErrorMessage(err)}`,
          { cause: err },
        );
      }

      if (loaded.has(bundle.district.slug)) {
        throw new Error(
          `Duplicate district slug "${bundle.district.slug}" found in seed file "${fileName}"`,
        );
      }

      loaded.set(bundle.district.slug, bundle);
    }

    this.bundlesCache = loaded;
    return loaded;
  }

  async listDistricts(filter?: DistrictFilter): Promise<District[]> {
    const bundles = await this.loadBundles();
    const districts = Array.from(bundles.values(), (bundle) => bundle.district).filter(
      (district) => {
        if (filter?.division && district.division !== filter.division) {
          return false;
        }
        if (filter?.tier && district.tier !== filter.tier) {
          return false;
        }
        return true;
      },
    );

    return districts.sort((a, b) => {
      if (a.tier !== b.tier) {
        return a.tier === "flagship" ? -1 : 1;
      }
      return a.slug.localeCompare(b.slug);
    });
  }

  async getDistrictBundle(slug: string): Promise<DistrictBundle | null> {
    const bundles = await this.loadBundles();
    return bundles.get(slug) ?? null;
  }

  async listAllDistrictBundles(): Promise<DistrictBundle[]> {
    const bundles = await this.loadBundles();
    return Array.from(bundles.values()).sort((a, b) => {
      if (a.district.tier !== b.district.tier) {
        return a.district.tier === "flagship" ? -1 : 1;
      }
      return a.district.slug.localeCompare(b.district.slug);
    });
  }

  async listAllPlaces(): Promise<Place[]> {
    const bundles = await this.loadBundles();
    return Array.from(bundles.values()).flatMap((bundle) => bundle.places);
  }

  async listAllFoods(): Promise<Food[]> {
    const bundles = await this.loadBundles();
    return Array.from(bundles.values()).flatMap((bundle) => bundle.foods);
  }

  async listAllProducts(): Promise<Product[]> {
    const bundles = await this.loadBundles();
    return Array.from(bundles.values()).flatMap((bundle) => bundle.products);
  }
}
