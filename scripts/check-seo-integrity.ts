import fs from "node:fs";
import path from "node:path";

const DIST_CLIENT = path.resolve(process.cwd(), "apps/web/dist/client");

function walkHtml(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "pagefind" || entry.name === "_astro") continue;
      walkHtml(full, out);
    } else if (entry.name.endsWith(".html")) {
      out.push(full);
    }
  }
  return out;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#38;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function main(): void {
  if (!fs.existsSync(DIST_CLIENT)) {
    console.error(`Missing built client directory at ${DIST_CLIENT}. Run pnpm build first.`);
    process.exit(1);
  }

  const sitemapPath = path.join(DIST_CLIENT, "sitemap-0.xml");
  if (!fs.existsSync(sitemapPath)) {
    console.error("Missing sitemap-0.xml in dist/client.");
    process.exit(1);
  }

  const sitemapXml = fs.readFileSync(sitemapPath, "utf8");
  const sitemapLocs = new Set(
    Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1] ?? "").filter(Boolean),
  );

  const htmlFiles = walkHtml(DIST_CLIENT);
  const errors: string[] = [];
  const originMatch = Array.from(sitemapLocs)[0];
  const origin = originMatch ? new URL(originMatch).origin : "https://cholobangla.vercel.app";

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const rel = `/${path
      .relative(DIST_CLIENT, file)
      .replace(/\\/g, "/")
      .replace(/index\.html$/, "")}`;
    const pageUrl = `${origin}${rel}`;
    const isNoindex = /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html);

    if (!isNoindex) {
      const rawTitle = (html.match(/<title>([^<]*)<\/title>/) ?? [])[1] ?? "";
      const decodedTitle = decodeHtmlEntities(rawTitle);
      if (decodedTitle.length === 0 || decodedTitle.length > 60) {
        errors.push(`[title>60] ${rel} (${decodedTitle.length}): "${decodedTitle}"`);
      }

      const h1Matches = html.match(/<h1[\s>]/g) ?? [];
      if (h1Matches.length !== 1) {
        errors.push(`[h1!=1] ${rel} has ${h1Matches.length} <h1> tags`);
      }

      const canonical = (html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/) ?? [])[1] ?? "";
      if (sitemapLocs.has(pageUrl) && canonical !== pageUrl) {
        errors.push(`[sitemap-non-canonical] ${pageUrl} -> canonical "${canonical}"`);
      }

      const ldBlocks = Array.from(
        html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
      );
      if (ldBlocks.length === 0) {
        errors.push(`[no-jsonld] ${rel}`);
      }

      for (const block of ldBlocks) {
        const parsed = JSON.parse(block[1] ?? "{}") as Record<string, unknown>;
        const nodes = Array.isArray(parsed["@graph"])
          ? (parsed["@graph"] as Array<Record<string, unknown>>)
          : [parsed];
        for (const node of nodes) {
          if (node["@type"] === "Product" && !node.offers) {
            errors.push(`[product-missing-offers] ${rel}`);
          }
          if (node["@type"] === "Article" && (!node.author || !node.publisher)) {
            errors.push(`[article-missing-author-publisher] ${rel}`);
          }
          if (node["@type"] === "HowTo" && (!node.totalTime || !node.image)) {
            errors.push(`[howto-missing-totaltime-or-image] ${rel}`);
          }
          if (node["@type"] === "BreadcrumbList" && Array.isArray(node.itemListElement)) {
            for (const item of node.itemListElement as Array<Record<string, unknown>>) {
              if (typeof item.item === "string" && !item.item.endsWith("/")) {
                errors.push(`[breadcrumb-no-trailing-slash] ${rel}: ${item.item}`);
                break;
              }
            }
          }
        }
      }
    }

    for (const match of html.matchAll(/<a\b[^>]*href="(\/[^"#?]*)"/g)) {
      const href = match[1] ?? "";
      if (
        href === "/" ||
        href.startsWith("/_astro") ||
        href.startsWith("/images") ||
        href.startsWith("/icons") ||
        href.startsWith("/api") ||
        /\.[a-z0-9]+$/i.test(href)
      ) {
        continue;
      }
      if (!href.endsWith("/")) {
        errors.push(`[link-no-trailing-slash] ${rel} -> "${href}"`);
        break;
      }
    }

    for (const match of html.matchAll(/<img\b[^>]*>/g)) {
      const tag = match[0];
      if (!/\bwidth=/.test(tag) || !/\bheight=/.test(tag)) {
        errors.push(`[img-missing-dimensions] ${rel}`);
        break;
      }
    }
  }

  for (const requiredFile of [
    "robots.txt",
    "sitemap-index.xml",
    "sitemap-images.xml",
    "rss.xml",
    "opensearch.xml",
    "llms.txt",
  ]) {
    const targetPath = path.join(DIST_CLIENT, requiredFile);
    if (!fs.existsSync(targetPath)) {
      errors.push(`[missing-discovery-file] ${requiredFile}`);
    }
  }

  const robotsPath = path.join(DIST_CLIENT, "robots.txt");
  if (fs.existsSync(robotsPath)) {
    const robotsTxt = fs.readFileSync(robotsPath, "utf8");
    if (!robotsTxt.includes("sitemap-index.xml") || !robotsTxt.includes("sitemap-images.xml")) {
      errors.push(
        "[robots-missing-sitemaps] robots.txt must declare sitemap-index.xml and sitemap-images.xml",
      );
    }
  }

  const imageSitemapPath = path.join(DIST_CLIENT, "sitemap-images.xml");
  if (fs.existsSync(imageSitemapPath)) {
    const imgXml = fs.readFileSync(imageSitemapPath, "utf8");
    const imgCount = (imgXml.match(/<image:image>/g) ?? []).length;
    if (imgCount < 500) {
      errors.push(`[sitemap-images-too-small] expected >= 500 images, got ${imgCount}`);
    }
  }

  const rssPath = path.join(DIST_CLIENT, "rss.xml");
  if (fs.existsSync(rssPath)) {
    const rssXml = fs.readFileSync(rssPath, "utf8");
    if (!rssXml.includes('<rss version="2.0"') || !rssXml.includes("<item>")) {
      errors.push("[invalid-rss] rss.xml missing RSS 2.0 channel/items");
    }
  }

  if (errors.length > 0) {
    console.error(`SEO integrity check failed with ${errors.length} issue(s):`);
    for (const err of errors.slice(0, 30)) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `SEO integrity OK across ${htmlFiles.length} HTML file(s) and ${sitemapLocs.size} sitemap URL(s).`,
  );
}

main();
