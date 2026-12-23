import { z } from "zod";
import {
  CoordinatesSchema,
  DistrictTierSchema,
  DivisionSchema,
  HttpUrlSchema,
  IsoDateSchema,
  LocalizedTextSchema,
  MediaAssetSchema,
  MonthSchema,
  NonEmptyStringSchema,
  NumericRangeSchema,
  SearchAliasesSchema,
  SlugSchema,
  parseIsoDateMs,
} from "./common.js";

export const ForeignVisitorInfoSchema = z
  .object({
    permitRequired: z.boolean(),
    permitDetails: LocalizedTextSchema.optional(),
    atmAndCashNote: LocalizedTextSchema,
    networkCoverage: LocalizedTextSchema,
    etiquetteAndSafety: LocalizedTextSchema,
    touristPoliceContact: NonEmptyStringSchema,
  })
  .superRefine((info, ctx) => {
    if (info.permitRequired && !info.permitDetails) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "permitDetails (en and bn) is required when permitRequired is true",
        path: ["permitDetails"],
      });
    }
  });

export const DistrictSchema = z.object({
  slug: SlugSchema,
  name: LocalizedTextSchema,
  division: DivisionSchema,
  tier: DistrictTierSchema,
  tagline: LocalizedTextSchema.optional(),
  knownFor: z.array(LocalizedTextSchema).min(1),
  distanceFromDhakaKm: z.number().finite().nonnegative(),
  coordinates: CoordinatesSchema.optional(),
  heroMedia: MediaAssetSchema.optional(),
  introStory: LocalizedTextSchema.optional(),
  bestMonths: z.array(MonthSchema).optional(),
  climateSummary: LocalizedTextSchema.optional(),
  foreignVisitorInfo: ForeignVisitorInfoSchema.optional(),
  nearbyDistrictSlugs: z.array(SlugSchema).optional(),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const TransportModeSchema = z.enum(["bus", "train", "air", "launch"]);

export const RouteSummaryModeSchema = z.enum(["bus", "train", "air", "launch", "multi"]);

export const BookingLinkSchema = z.object({
  label: LocalizedTextSchema,
  url: HttpUrlSchema,
});

export const RouteLegSchema = z.object({
  mode: TransportModeSchema,
  fromHub: LocalizedTextSchema,
  toHub: LocalizedTextSchema,
  operators: z.array(NonEmptyStringSchema).default([]),
  durationMin: NumericRangeSchema,
  fareBdt: NumericRangeSchema,
  note: LocalizedTextSchema.optional(),
});

export const RouteSchema = z.object({
  id: NonEmptyStringSchema,
  districtSlug: SlugSchema,
  origin: SlugSchema.default("dhaka"),
  summaryMode: RouteSummaryModeSchema,
  easiestBadge: z.boolean(),
  totalDistanceKm: z.number().finite().nonnegative(),
  totalDurationMin: NumericRangeSchema,
  totalFareBdt: NumericRangeSchema,
  seasonalMonths: z.array(MonthSchema).optional(),
  tips: LocalizedTextSchema.optional(),
  bookingLinks: z.array(BookingLinkSchema).default([]),
  legs: z.array(RouteLegSchema).min(1, "Route must contain at least one leg"),
  lastVerified: IsoDateSchema,
  updatedAt: IsoDateSchema.optional(),
  searchAliases: SearchAliasesSchema,
});

export const PlaceCategorySchema = z.enum([
  "nature",
  "heritage",
  "religious",
  "beach",
  "hill",
  "haor",
  "museum",
  "island",
]);

export const PlaceSchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  category: PlaceCategorySchema,
  coordinates: CoordinatesSchema,
  story: LocalizedTextSchema,
  entryFeeBdt: NumericRangeSchema.optional(),
  openingHours: LocalizedTextSchema.optional(),
  bestMonths: z.array(MonthSchema).default([]),
  unescoFlag: z.boolean().default(false),
  safetyNote: LocalizedTextSchema.optional(),
  foreignVisitorInfo: ForeignVisitorInfoSchema.optional(),
  media: z.array(MediaAssetSchema).default([]),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const EaterySchema = z.object({
  name: LocalizedTextSchema,
  area: LocalizedTextSchema.optional(),
  note: LocalizedTextSchema.optional(),
  coordinates: CoordinatesSchema.optional(),
});

export const FoodSchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  description: LocalizedTextSchema,
  priceRangeBdt: NumericRangeSchema,
  seasonality: LocalizedTextSchema.optional(),
  whereToTry: z.array(EaterySchema).default([]),
  media: MediaAssetSchema,
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const ProductSchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  giCertified: z.boolean(),
  giRegistrationNote: LocalizedTextSchema.optional(),
  craftStory: LocalizedTextSchema,
  whereToBuy: LocalizedTextSchema,
  priceRangeBdt: NumericRangeSchema,
  media: MediaAssetSchema,
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const TraditionSchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  description: LocalizedTextSchema,
  seasonality: LocalizedTextSchema.optional(),
  media: MediaAssetSchema.optional(),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const StorySchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  title: LocalizedTextSchema,
  summary: LocalizedTextSchema,
  body: LocalizedTextSchema,
  media: MediaAssetSchema.optional(),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const HeritageTypeSchema = z.enum(["unesco", "archaeological", "cultural", "architectural"]);

export const HeritageSchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  heritageType: HeritageTypeSchema,
  summary: LocalizedTextSchema,
  period: LocalizedTextSchema.optional(),
  unescoFlag: z.boolean().default(false),
  coordinates: CoordinatesSchema.optional(),
  media: MediaAssetSchema.optional(),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const ItineraryDaySchema = z.object({
  dayNumber: z.number().int().positive(),
  title: LocalizedTextSchema,
  placeSlugs: z.array(SlugSchema).default([]),
  summary: LocalizedTextSchema,
});

export const ItinerarySchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  title: LocalizedTextSchema,
  durationDays: z.number().int().positive(),
  summary: LocalizedTextSchema,
  days: z.array(ItineraryDaySchema).min(1),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const EventSchema = z.object({
  slug: SlugSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  description: LocalizedTextSchema,
  months: z.array(MonthSchema).min(1),
  banglaCalendarNote: LocalizedTextSchema.optional(),
  location: LocalizedTextSchema.optional(),
  updatedAt: IsoDateSchema,
  searchAliases: SearchAliasesSchema,
});

export const StayTierSchema = z.enum(["budget", "mid", "luxury", "eco-resort"]);

export const StaySchema = z.object({
  id: NonEmptyStringSchema,
  districtSlug: SlugSchema,
  name: LocalizedTextSchema,
  tier: StayTierSchema,
  area: LocalizedTextSchema,
  priceBandBdt: NumericRangeSchema,
  bookingUrl: HttpUrlSchema.optional(),
  isSponsored: z.boolean().default(false),
  lastVerified: IsoDateSchema,
  updatedAt: IsoDateSchema.optional(),
  searchAliases: SearchAliasesSchema,
});

export const PartnerCategorySchema = z.enum([
  "stay",
  "food",
  "gi-artisan",
  "transport",
  "tour",
  "esim",
  "insurance",
  "other",
]);

export const PartnerSchema = z.object({
  id: NonEmptyStringSchema,
  name: LocalizedTextSchema,
  category: PartnerCategorySchema,
  websiteUrl: HttpUrlSchema.optional(),
  active: z.boolean().default(true),
  updatedAt: IsoDateSchema.optional(),
});

export const PromotionPlacementSchema = z.enum(["stay-slot", "food-slot", "gi-artisan", "banner"]);

export const PromotionSchema = z
  .object({
    id: NonEmptyStringSchema.optional(),
    partnerId: NonEmptyStringSchema,
    placement: PromotionPlacementSchema,
    districtSlugs: z.array(SlugSchema).min(1),
    startsAt: IsoDateSchema,
    endsAt: IsoDateSchema,
    targetUrl: HttpUrlSchema,
    disclosureLabel: LocalizedTextSchema,
    active: z.boolean(),
  })
  .superRefine((promo, ctx) => {
    const startMs = parseIsoDateMs(promo.startsAt);
    const endMs = parseIsoDateMs(promo.endsAt);
    if (startMs !== null && endMs !== null && startMs >= endMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Promotion startsAt must be earlier than endsAt",
        path: ["endsAt"],
      });
    }
  });

export const DistrictBundleSchema = z.object({
  district: DistrictSchema,
  places: z.array(PlaceSchema).default([]),
  foods: z.array(FoodSchema).default([]),
  products: z.array(ProductSchema).default([]),
  routes: z.array(RouteSchema).default([]),
  stays: z.array(StaySchema).default([]),
  traditions: z.array(TraditionSchema).optional(),
  stories: z.array(StorySchema).optional(),
  heritages: z.array(HeritageSchema).optional(),
  itineraries: z.array(ItinerarySchema).optional(),
  events: z.array(EventSchema).optional(),
  promotions: z.array(PromotionSchema).optional(),
});

export type ForeignVisitorInfo = z.infer<typeof ForeignVisitorInfoSchema>;
export type District = z.infer<typeof DistrictSchema>;
export type TransportMode = z.infer<typeof TransportModeSchema>;
export type RouteSummaryMode = z.infer<typeof RouteSummaryModeSchema>;
export type BookingLink = z.infer<typeof BookingLinkSchema>;
export type RouteLeg = z.infer<typeof RouteLegSchema>;
export type Route = z.infer<typeof RouteSchema>;
export type PlaceCategory = z.infer<typeof PlaceCategorySchema>;
export type Place = z.infer<typeof PlaceSchema>;
export type Eatery = z.infer<typeof EaterySchema>;
export type Food = z.infer<typeof FoodSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type Tradition = z.infer<typeof TraditionSchema>;
export type Story = z.infer<typeof StorySchema>;
export type HeritageType = z.infer<typeof HeritageTypeSchema>;
export type Heritage = z.infer<typeof HeritageSchema>;
export type ItineraryDay = z.infer<typeof ItineraryDaySchema>;
export type Itinerary = z.infer<typeof ItinerarySchema>;
export type Event = z.infer<typeof EventSchema>;
export type StayTier = z.infer<typeof StayTierSchema>;
export type Stay = z.infer<typeof StaySchema>;
export type PartnerCategory = z.infer<typeof PartnerCategorySchema>;
export type Partner = z.infer<typeof PartnerSchema>;
export type PromotionPlacement = z.infer<typeof PromotionPlacementSchema>;
export type Promotion = z.infer<typeof PromotionSchema>;
export type DistrictBundle = z.infer<typeof DistrictBundleSchema>;
