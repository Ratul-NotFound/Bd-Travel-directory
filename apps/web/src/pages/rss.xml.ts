import type { APIRoute } from "astro";
import { BRAND_NAME } from "@64places/config";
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
  const districts = await source.listDistricts();
  const sorted = [...districts].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === "flagship" ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const items = sorted.map((d) => {
    const name = pickText(d.name, "en");
    const link = `${origin}/en/districts/${d.slug}/`;
    const desc = d.tagline
      ? pickText(d.tagline, "en")
      : `Travel guide, Dhaka routes, local food, and stays in ${name}, Bangladesh.`;
    const pubDate = new Date(`${d.updatedAt}T00:00:00Z`).toUTCString();
    return [
      "    <item>",
      `      <title>${escXml(`${name} Travel Guide — ${BRAND_NAME}`)}</title>`,
      `      <link>${link}</link>`,
      `      <guid isPermaLink="true">${link}</guid>`,
      `      <description>${escXml(desc)}</description>`,
      `      <pubDate>${pubDate}</pubDate>`,
      "    </item>",
    ].join("\n");
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${BRAND_NAME} — Bangladesh Travel &amp; Heritage Guides</title>`,
    `    <link>${origin}/</link>`,
    `    <atom:link href="${origin}/rss.xml" rel="self" type="application/rss+xml" />`,
    "    <description>Bilingual travel guides, Dhaka routes, regional dishes, stays, and heritage sites across all 64 districts of Bangladesh.</description>",
    "    <language>en-us</language>",
    ...items,
    "  </channel>",
    "</rss>",
  ].join("\n");

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
};
