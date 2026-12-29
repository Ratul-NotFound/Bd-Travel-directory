import type { APIRoute } from "astro";
import { getContentSource } from "../lib/content/index.js";
import { pickText } from "../lib/i18n.js";

export const prerender = true;

function escXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const GET: APIRoute = async ({ site }) => {
  const origin = site?.origin ?? "https://cholobangla.vercel.app";
  const source = getContentSource();
  const [districts, places, foods, products] = await Promise.all([
    source.listDistricts(),
    source.listAllPlaces(),
    source.listAllFoods(),
    source.listAllProducts(),
  ]);

  const urlBlocks: string[] = [];

  // 1. Homepage + 64-District Photo Mosaic
  urlBlocks.push(
    `<url><loc>${origin}/</loc><image:image><image:loc>${origin}/images/map-thumbs/bd-64-photo-mosaic.webp</image:loc><image:title>Bangladesh 64-District Photographic Atlas Map</image:title><image:caption>Interactive photographic map showcasing landmarks across all 64 districts of Bangladesh</image:caption></image:image><image:image><image:loc>${origin}/images/og-cholobangla.jpg</image:loc><image:title>CholoBangla — Bangladesh Travel Guide</image:title></image:image></url>`,
  );

  // 2. 64 District Guides
  for (const d of districts) {
    if (!d.heroMedia?.url) continue;
    const name = pickText(d.name, "en");
    const alt = pickText(d.heroMedia.alt, "en");
    urlBlocks.push(
      `<url><loc>${origin}/en/districts/${d.slug}/</loc><image:image><image:loc>${origin}${d.heroMedia.url}</image:loc><image:title>${escXml(`${name}, Bangladesh — Travel Photo`)}</image:title><image:caption>${escXml(alt)}</image:caption></image:image></url>`,
    );
  }

  // 3. Places (332)
  for (const p of places) {
    const media = p.media[0];
    if (!media?.url) continue;
    const name = pickText(p.name, "en");
    const alt = pickText(media.alt, "en");
    urlBlocks.push(
      `<url><loc>${origin}/en/places/${p.slug}/</loc><image:image><image:loc>${origin}${media.url}</image:loc><image:title>${escXml(name)}</image:title><image:caption>${escXml(alt)}</image:caption></image:image></url>`,
    );
  }

  // 4. Foods (192)
  for (const f of foods) {
    if (!f.media?.url) continue;
    const name = pickText(f.name, "en");
    const alt = pickText(f.media.alt, "en");
    urlBlocks.push(
      `<url><loc>${origin}/en/food/${f.slug}/</loc><image:image><image:loc>${origin}${f.media.url}</image:loc><image:title>${escXml(name)}</image:title><image:caption>${escXml(alt)}</image:caption></image:image></url>`,
    );
  }

  // 5. GI Products (23)
  for (const pr of products) {
    if (!pr.media?.url) continue;
    const name = pickText(pr.name, "en");
    const alt = pickText(pr.media.alt, "en");
    urlBlocks.push(
      `<url><loc>${origin}/en/products/${pr.slug}/</loc><image:image><image:loc>${origin}${pr.media.url}</image:loc><image:title>${escXml(name)}</image:title><image:caption>${escXml(alt)}</image:caption></image:image></url>`,
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urlBlocks,
    "</urlset>",
  ].join("\n");

  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
