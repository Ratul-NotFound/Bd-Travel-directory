import type {
  District,
  DistrictBundle,
  DistrictTier,
  Division,
  Food,
  Place,
  Product,
} from "@64places/schema";

export interface DistrictFilter {
  division?: Division;
  tier?: DistrictTier;
}

export interface ContentSource {
  listDistricts(filter?: DistrictFilter): Promise<District[]>;
  getDistrictBundle(slug: string): Promise<DistrictBundle | null>;
  listAllPlaces(): Promise<Place[]>;
  listAllFoods(): Promise<Food[]>;
  listAllProducts(): Promise<Product[]>;
}
