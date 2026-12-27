import console from "node:console";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL, URL } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const entryPath = path.join(repoRoot, "apps", "web", "dist", "server", "entry.mjs");

function parsePreviewArgs(argv) {
  let host = "127.0.0.1";
  let port = "4321";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") continue;
    if (arg === "--host" && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--host=")) {
      host = arg.slice("--host=".length);
    } else if (arg === "--port" && argv[i + 1]) {
      port = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--port=")) {
      port = arg.slice("--port=".length);
    }
  }

  return { host, port };
}

if (!existsSync(entryPath)) {
  console.error(
    `Standalone server entry not found at "${entryPath}". Run "pnpm --filter @64places/web build" first.`,
  );
  process.exit(1);
}

const { host, port } = parsePreviewArgs(process.argv.slice(2));
process.env.HOST = host;
process.env.PORT = port;

await import(pathToFileURL(entryPath).href);
