import { spawnSync } from "node:child_process";
import console from "node:console";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const webRoot = path.join(repoRoot, "apps", "web");

const candidates = [
  path.join(webRoot, ".vercel", "output", "static"),
  path.join(webRoot, "dist", "client"),
  path.join(webRoot, "dist"),
];

const siteDir = candidates.find(
  (dir) =>
    existsSync(path.join(dir, "en", "index.html")) || existsSync(path.join(dir, "index.html")),
);

if (!siteDir) {
  console.error(
    `Unable to locate built Astro static directory in:\n${candidates.map((dir) => `  - ${dir}`).join("\n")}`,
  );
  process.exit(1);
}

const binCandidates = [
  path.join(webRoot, "node_modules", "pagefind", "lib", "runner", "bin.cjs"),
  path.join(repoRoot, "node_modules", "pagefind", "lib", "runner", "bin.cjs"),
];
const pagefindBin = binCandidates.find((binPath) => existsSync(binPath));

const result = pagefindBin
  ? spawnSync(process.execPath, [pagefindBin, "--site", siteDir], {
      cwd: webRoot,
      stdio: "inherit",
    })
  : spawnSync(
      process.platform === "win32" ? "pnpm.cmd" : "pnpm",
      ["exec", "pagefind", "--site", path.relative(webRoot, siteDir)],
      {
        cwd: webRoot,
        stdio: "inherit",
        shell: process.platform === "win32",
      },
    );

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
