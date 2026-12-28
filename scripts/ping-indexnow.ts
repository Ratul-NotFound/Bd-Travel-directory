import fs from "node:fs";
import path from "node:path";

const SITE_HOST = process.env.INDEXNOW_HOST ?? "cholobangla.vercel.app";
const KEY = "4f8e2a9c6b1d47e3905c8a2d7b1e4f60";
const KEY_LOCATION = `https://${SITE_HOST}/${KEY}.txt`;
const SITEMAP_PATH = path.resolve(process.cwd(), "apps/web/dist/client/sitemap-0.xml");

async function main(): Promise<void> {
  if (!fs.existsSync(SITEMAP_PATH)) {
    console.error(`Sitemap not found at ${SITEMAP_PATH}. Run pnpm build first.`);
    process.exit(1);
  }

  const xml = fs.readFileSync(SITEMAP_PATH, "utf8");
  const urlList = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1]).filter(
    (u): u is string => Boolean(u),
  );

  if (urlList.length === 0) {
    console.log("No URLs found in sitemap.");
    return;
  }

  const batchSize = 500;
  for (let i = 0; i < urlList.length; i += batchSize) {
    const chunk = urlList.slice(i, i + batchSize);
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: SITE_HOST,
        key: KEY,
        keyLocation: KEY_LOCATION,
        urlList: chunk,
      }),
    });
    console.log(`Batch ${i / batchSize + 1}: ${chunk.length} URLs -> HTTP ${res.status}`);
  }
}

void main();
