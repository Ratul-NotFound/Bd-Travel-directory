import type { APIRoute } from "astro";
import { getContentSource } from "../../lib/content/index.js";
import { buildDirectoryIndexEntry } from "../../lib/intelligence.js";

export const GET: APIRoute = async () => {
  const source = getContentSource();
  const districts = await source.listDistricts();
  const bundles = await Promise.all(districts.map((d) => source.getDistrictBundle(d.slug)));
  const index = bundles
    .filter((b): b is NonNullable<typeof b> => b !== null)
    .map((b) => buildDirectoryIndexEntry(b));

  return new Response(JSON.stringify({ version: 2, count: index.length, districts: index }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
};
