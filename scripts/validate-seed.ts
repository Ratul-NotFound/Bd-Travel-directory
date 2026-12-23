import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDistrictBundle, validatePublishableDistrict } from "@64places/schema";

const SEED_DIR = fileURLToPath(new URL("../data/seed/districts", import.meta.url));

async function main(): Promise<void> {
  const entries = await readdir(SEED_DIR, { withFileTypes: true });
  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  if (jsonFiles.length === 0) {
    console.error(`No seed JSON files found in ${SEED_DIR}`);
    process.exitCode = 1;
    return;
  }

  const seenSlugs = new Set<string>();
  const failures: string[] = [];
  let validCount = 0;

  for (const fileName of jsonFiles) {
    const filePath = join(SEED_DIR, fileName);
    try {
      const rawText = await readFile(filePath, "utf8");
      const rawJson: unknown = JSON.parse(rawText);
      const bundle = parseDistrictBundle(rawJson);

      if (seenSlugs.has(bundle.district.slug)) {
        failures.push(`${fileName}: duplicate district slug "${bundle.district.slug}"`);
        continue;
      }
      seenSlugs.add(bundle.district.slug);

      const publishCheck = validatePublishableDistrict(bundle);
      if (!publishCheck.valid) {
        for (const err of publishCheck.errors) {
          failures.push(`${fileName}: ${err}`);
        }
        continue;
      }

      validCount += 1;
      console.log(`✓ ${fileName} (${bundle.district.slug}, ${bundle.district.tier})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failures.push(`${fileName}: ${message}`);
    }
  }

  if (failures.length > 0) {
    console.error("\nSeed validation failed:");
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`\n${validCount}/${jsonFiles.length} seed files valid.`);
}

void main();
