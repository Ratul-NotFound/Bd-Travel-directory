import {
  DistrictBundleSchema,
  DistrictSchema,
  FoodSchema,
  PlaceSchema,
  ProductSchema,
  type District,
  type DistrictBundle,
  type Food,
  type Place,
  type Product,
} from "@64places/schema";
import type { ContentSource, DistrictFilter } from "./types.js";

export const DEFAULT_SANITY_API_VERSION = "2024-10-01";

export interface SanityContentSourceOptions {
  projectId: string;
  dataset: string;
  apiVersion?: string;
  token?: string;
  useCdn?: boolean;
  fetchImpl?: typeof fetch;
}

const DISTRICT_LIST_QUERY = `*[_type == "district" && (!defined($division) || division == $division) && (!defined($tier) || tier == $tier)]`;

const DISTRICT_BUNDLE_QUERY = `{
  "district": *[_type == "district" && slug == $slug][0],
  "places": *[_type == "place" && districtSlug == $slug],
  "foods": *[_type == "food" && districtSlug == $slug],
  "products": *[_type == "product" && districtSlug == $slug],
  "routes": *[_type == "route" && districtSlug == $slug],
  "stays": *[_type == "stay" && districtSlug == $slug],
  "restaurants": *[_type == "restaurant" && districtSlug == $slug],
  "traditions": *[_type == "tradition" && districtSlug == $slug],
  "stories": *[_type == "story" && districtSlug == $slug],
  "heritages": *[_type == "heritage" && districtSlug == $slug],
  "itineraries": *[_type == "itinerary" && districtSlug == $slug],
  "events": *[_type == "event" && districtSlug == $slug],
  "promotions": *[_type == "promotion" && $slug in districtSlugs]
}`;

const ALL_PLACES_QUERY = `*[_type == "place"]`;
const ALL_FOODS_QUERY = `*[_type == "food"]`;
const ALL_PRODUCTS_QUERY = `*[_type == "product"]`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeDocument(raw: unknown): unknown {
  if (!isRecord(raw)) {
    return raw;
  }
  if (raw.updatedAt === undefined && typeof raw._updatedAt === "string") {
    return { ...raw, updatedAt: raw._updatedAt };
  }
  return raw;
}

function normalizeArray(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map(normalizeDocument);
}

function normalizeOptionalArray(raw: unknown): unknown[] | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.map(normalizeDocument);
}

function sortDistricts(districts: District[]): District[] {
  return [...districts].sort((a, b) => {
    if (a.tier !== b.tier) {
      return a.tier === "flagship" ? -1 : 1;
    }
    return a.slug.localeCompare(b.slug);
  });
}

/**
 * HTTP GROQ-backed {@link ContentSource} that fetches documents from Sanity's
 * Query API and validates every payload against `@64places/schema`.
 */
export class SanityContentSource implements ContentSource {
  private readonly projectId: string;
  private readonly dataset: string;
  private readonly apiVersion: string;
  private readonly token: string | undefined;
  private readonly useCdn: boolean;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SanityContentSourceOptions) {
    const projectId = options.projectId.trim();
    const dataset = options.dataset.trim();
    if (!projectId) {
      throw new Error("SanityContentSource requires a non-empty projectId");
    }
    if (!dataset) {
      throw new Error("SanityContentSource requires a non-empty dataset");
    }
    this.projectId = projectId;
    this.dataset = dataset;
    this.apiVersion = (options.apiVersion ?? DEFAULT_SANITY_API_VERSION).replace(/^v/, "");
    this.token = options.token?.trim() || undefined;
    this.useCdn = options.useCdn ?? this.token === undefined;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async query<T>(groq: string, params: Record<string, unknown> = {}): Promise<T> {
    const host = this.useCdn
      ? `${this.projectId}.apicdn.sanity.io`
      : `${this.projectId}.api.sanity.io`;
    const url = new URL(`https://${host}/v${this.apiVersion}/data/query/${this.dataset}`);
    url.searchParams.set("query", groq);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(`$${key}`, JSON.stringify(value));
    }

    const headers: HeadersInit = { Accept: "application/json" };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await this.fetchImpl(url.toString(), { headers });
    if (!res.ok) {
      throw new Error(`Sanity GROQ query failed with HTTP ${res.status}`);
    }

    const payload: unknown = await res.json();
    if (!isRecord(payload) || !("result" in payload)) {
      throw new Error("Sanity GROQ response is missing the `result` field");
    }
    return payload.result as T;
  }

  async listDistricts(filter?: DistrictFilter): Promise<District[]> {
    const raw = await this.query<unknown>(DISTRICT_LIST_QUERY, {
      division: filter?.division ?? null,
      tier: filter?.tier ?? null,
    });
    const parsed = normalizeArray(raw).map((item) => DistrictSchema.parse(item));
    return sortDistricts(parsed);
  }

  async getDistrictBundle(slug: string): Promise<DistrictBundle | null> {
    const raw = await this.query<unknown>(DISTRICT_BUNDLE_QUERY, { slug });
    if (!isRecord(raw) || raw.district === null || raw.district === undefined) {
      return null;
    }

    const normalized = {
      district: normalizeDocument(raw.district),
      places: normalizeArray(raw.places),
      foods: normalizeArray(raw.foods),
      products: normalizeArray(raw.products),
      routes: normalizeArray(raw.routes),
      stays: normalizeArray(raw.stays),
      restaurants: normalizeOptionalArray(raw.restaurants),
      traditions: normalizeOptionalArray(raw.traditions),
      stories: normalizeOptionalArray(raw.stories),
      heritages: normalizeOptionalArray(raw.heritages),
      itineraries: normalizeOptionalArray(raw.itineraries),
      events: normalizeOptionalArray(raw.events),
      promotions: normalizeOptionalArray(raw.promotions),
    };

    return DistrictBundleSchema.parse(normalized);
  }

  async listAllPlaces(): Promise<Place[]> {
    const raw = await this.query<unknown>(ALL_PLACES_QUERY);
    return normalizeArray(raw).map((item) => PlaceSchema.parse(item));
  }

  async listAllFoods(): Promise<Food[]> {
    const raw = await this.query<unknown>(ALL_FOODS_QUERY);
    return normalizeArray(raw).map((item) => FoodSchema.parse(item));
  }

  async listAllProducts(): Promise<Product[]> {
    const raw = await this.query<unknown>(ALL_PRODUCTS_QUERY);
    return normalizeArray(raw).map((item) => ProductSchema.parse(item));
  }
}
