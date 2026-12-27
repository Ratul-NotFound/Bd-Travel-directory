import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_WEB_ROOT_DIR = fileURLToPath(new URL("../apps/web", import.meta.url));
export const DEFAULT_WEB_DIST_DIR = path.join(DEFAULT_WEB_ROOT_DIR, "dist");

function hasBuiltIndexHtml(dir: string): boolean {
  return existsSync(path.join(dir, "en", "index.html")) || existsSync(path.join(dir, "index.html"));
}

/**
 * Resolves the static HTML/asset directory for `@64places/web` across Vercel
 * (`.vercel/output/static`), Node standalone (`dist/client`), and plain static (`dist`).
 */
export function resolveWebStaticDir(rootOrDistDir?: string): string {
  if (rootOrDistDir === undefined) {
    const candidates = [
      path.join(DEFAULT_WEB_ROOT_DIR, ".vercel", "output", "static"),
      path.join(DEFAULT_WEB_ROOT_DIR, "dist", "client"),
      DEFAULT_WEB_DIST_DIR,
    ];
    for (const candidate of candidates) {
      if (hasBuiltIndexHtml(candidate)) {
        return candidate;
      }
    }
    return DEFAULT_WEB_DIST_DIR;
  }

  const resolved = path.resolve(rootOrDistDir);
  const candidates = [
    path.join(resolved, ".vercel", "output", "static"),
    path.join(resolved, "dist", "client"),
    path.join(resolved, "dist"),
    path.join(resolved, "client"),
    resolved,
  ];
  for (const candidate of candidates) {
    if (hasBuiltIndexHtml(candidate)) {
      return candidate;
    }
  }
  return resolved;
}

export const resolveWebDistStaticDir = resolveWebStaticDir;
