import { pathToFileURL } from "node:url";
import { DEFAULT_MONETIZATION_PUBLIC_CONFIG } from "@64places/config";
import { getDb, type DbLike } from "./client.js";
import { hashPassword } from "./crypto.js";
import { buildSeedPricingPackages, type SeedPricingPackage } from "./repos/settings.js";
import { adminUsers, monetizationSettings, pricingPackages } from "./schema.js";

export { buildSeedPricingPackages, type SeedPricingPackage };

export interface SeedDatabaseOptions {
  seedAdmin?: boolean;
  adminEmail?: string;
  adminPassword?: string;
  adminName?: string;
}

export interface SeedDatabaseSummary {
  packagesCount: number;
  settingsKeysCount: number;
  adminSeeded: boolean;
}

/**
 * Idempotently seeds canonical pricing packages, default monetization settings,
 * and an optional initial `super_admin` user.
 */
export async function seedDatabase(
  db: DbLike,
  options: SeedDatabaseOptions = {},
): Promise<SeedDatabaseSummary> {
  const now = new Date();
  const packages = buildSeedPricingPackages();

  for (const pkg of packages) {
    await db
      .insert(pricingPackages)
      .values({
        ...pkg,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pricingPackages.slug,
        set: {
          nameEn: pkg.nameEn,
          nameBn: pkg.nameBn,
          districtTier: pkg.districtTier,
          slot: pkg.slot,
          durationDays: pkg.durationDays,
          priceBdt: pkg.priceBdt,
          maxSlotsPerDistrict: pkg.maxSlotsPerDistrict,
          featuresJson: pkg.featuresJson,
          isActive: pkg.isActive,
          updatedAt: now,
        },
      });
  }

  const defaultSettings: Array<{ key: string; valueJson: Record<string, unknown> }> = [
    { key: "adsense", valueJson: { ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.adsense } },
    { key: "affiliates", valueJson: { ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.affiliates } },
    { key: "payments", valueJson: { ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.payments } },
    {
      key: "seasonal_spotlight",
      valueJson: { ...DEFAULT_MONETIZATION_PUBLIC_CONFIG.seasonalSpotlight },
    },
  ];

  for (const entry of defaultSettings) {
    await db
      .insert(monetizationSettings)
      .values({
        key: entry.key,
        valueJson: entry.valueJson,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: monetizationSettings.key,
      });
  }

  let adminSeeded = false;
  const email = options.adminEmail?.trim().toLowerCase();
  const password = options.adminPassword;
  if (options.seedAdmin === true && email && password) {
    const passwordHash = hashPassword(password);
    const name = options.adminName?.trim() || "CholoBangla Owner";
    await db
      .insert(adminUsers)
      .values({
        email,
        name,
        passwordHash,
        role: "super_admin",
        failedAttempts: 0,
        lockedUntil: null,
        isActive: true,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: adminUsers.email,
        set: {
          name,
          passwordHash,
          role: "super_admin",
          failedAttempts: 0,
          lockedUntil: null,
          isActive: true,
          updatedAt: now,
        },
      });
    adminSeeded = true;
  }

  return {
    packagesCount: packages.length,
    settingsKeysCount: defaultSettings.length,
    adminSeeded,
  };
}

async function runCli(): Promise<void> {
  const db = getDb();
  if (!db) {
    console.error("DATABASE_URL is required to run @64places/db seed.");
    process.exit(1);
  }

  const args = new Set(process.argv.slice(2));
  const seedAdmin = args.has("--admin") || args.has("--seed-admin");
  const adminEmail = seedAdmin ? process.env.INITIAL_ADMIN_EMAIL?.trim() : undefined;
  const adminPassword = seedAdmin ? process.env.INITIAL_ADMIN_PASSWORD : undefined;

  if (seedAdmin && (!adminEmail || !adminPassword)) {
    console.error("INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are required with --admin.");
    await db.$client.end();
    process.exit(1);
  }

  try {
    const summary = await seedDatabase(
      db,
      seedAdmin ? { seedAdmin: true, adminEmail, adminPassword } : {},
    );
    console.log(
      `Seeded ${summary.packagesCount} pricing packages, ${summary.settingsKeysCount} monetization settings, admin=${summary.adminSeeded}.`,
    );
  } finally {
    await db.$client.end();
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
}
