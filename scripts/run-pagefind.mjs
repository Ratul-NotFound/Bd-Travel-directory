import { spawnSync } from "node:child_process";
import console from "node:console";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const STATIC_DIR_CANDIDATES = [[".vercel", "output", "static"], ["dist", "client"], ["dist"]];

function resolveBuiltStaticDir(webRoot) {
  const candidates = STATIC_DIR_CANDIDATES.map((segments) => path.join(webRoot, ...segments));
  const siteDir = candidates.find(
    (dir) =>
      existsSync(path.join(dir, "en", "index.html")) || existsSync(path.join(dir, "index.html")),
  );

  if (!siteDir) {
    throw new Error(
      `Unable to locate built Astro static directory in:\n${candidates.map((dir) => `  - ${dir}`).join("\n")}`,
    );
  }

  return siteDir;
}

function resolvePagefindBin(webRoot) {
  const requireFromWeb = createRequire(path.join(webRoot, "package.json"));
  const searchPaths = requireFromWeb.resolve.paths("pagefind") ?? [];

  for (const nodeModulesDir of searchPaths) {
    const pkgJsonPath = path.join(nodeModulesDir, "pagefind", "package.json");
    if (!existsSync(pkgJsonPath)) {
      continue;
    }

    const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
    const binRel = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.pagefind;
    if (typeof binRel !== "string" || !binRel) {
      throw new Error(`Missing "bin" entry in "${pkgJsonPath}".`);
    }

    const binPath = path.resolve(path.dirname(pkgJsonPath), binRel);
    if (!existsSync(binPath)) {
      throw new Error(`Resolved pagefind binary does not exist at "${binPath}".`);
    }
    return binPath;
  }

  throw new Error(
    `Unable to resolve "pagefind" package from "${webRoot}". Ensure @64places/web dependencies are installed.`,
  );
}

try {
  const repoRoot = fileURLToPath(new URL("..", import.meta.url));
  const webRoot = path.join(repoRoot, "apps", "web");
  const siteDir = resolveBuiltStaticDir(webRoot);
  const pagefindBin = resolvePagefindBin(webRoot);

  const result = spawnSync(process.execPath, [pagefindBin, "--site", siteDir], {
    cwd: webRoot,
    stdio: "inherit",
  });

  if (result.error) {
    throw result.error;
  }

  process.exit(result.status ?? 1);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
