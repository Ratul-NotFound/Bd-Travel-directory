import { BANGLADESH_BOUNDS } from "@64places/config";
import { defineArrayMember, defineField, defineType } from "sanity";

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DIVISION_OPTIONS = [
  "dhaka",
  "chattogram",
  "rajshahi",
  "khulna",
  "barishal",
  "sylhet",
  "rangpur",
  "mymensingh",
] as const;

export const MEDIA_LICENSES = ["own", "permissioned", "cc-by", "cc-by-sa", "cc0"] as const;
const SOURCE_URL_LICENSES = new Set<string>(["cc-by", "cc-by-sa", "cc0"]);

export const slugField = (name = "slug", title = "Slug", required = true) =>
  defineField({
    name,
    title,
    type: "string",
    validation: (rule) => {
      const base = rule.regex(SLUG_RE, {
        name: "lowercase-kebab-case",
        invert: false,
      });
      return required ? base.required() : base;
    },
  });

export const monthArrayField = (name: string, title: string, minItems = 0) =>
  defineField({
    name,
    title,
    type: "array",
    of: [
      defineArrayMember({
        type: "number",
        validation: (rule) => rule.required().integer().min(1).max(12),
      }),
    ],
    validation: minItems > 0 ? (rule) => rule.required().min(minItems) : undefined,
  });

export const searchAliasesField = () =>
  defineField({
    name: "searchAliases",
    title: "Search Aliases (EN / BN / Banglish)",
    type: "array",
    of: [defineArrayMember({ type: "string", validation: (rule) => rule.required() })],
  });

export const updatedAtField = (required = true) =>
  defineField({
    name: "updatedAt",
    title: "Updated At (ISO-8601)",
    type: "string",
    validation: required ? (rule) => rule.required() : undefined,
  });

export const localizedTextType = defineType({
  name: "localizedText",
  title: "Localized Text (EN / BN)",
  type: "object",
  fields: [
    defineField({
      name: "en",
      title: "English",
      type: "string",
      validation: (rule) => rule.required().min(1),
    }),
    defineField({
      name: "bn",
      title: "Bangla",
      type: "string",
      validation: (rule) => rule.required().min(1),
    }),
  ],
});

export const coordinatesType = defineType({
  name: "coordinates",
  title: "Coordinates (Bangladesh Bounds)",
  type: "object",
  fields: [
    defineField({
      name: "lat",
      title: "Latitude",
      type: "number",
      validation: (rule) =>
        rule.required().min(BANGLADESH_BOUNDS.minLat).max(BANGLADESH_BOUNDS.maxLat),
    }),
    defineField({
      name: "lng",
      title: "Longitude",
      type: "number",
      validation: (rule) =>
        rule.required().min(BANGLADESH_BOUNDS.minLng).max(BANGLADESH_BOUNDS.maxLng),
    }),
  ],
});

export const numericRangeType = defineType({
  name: "numericRange",
  title: "Numeric Range",
  type: "object",
  validation: (rule) =>
    rule.custom((value: { min?: number; max?: number } | undefined) => {
      if (!value || value.min === undefined || value.max === undefined) {
        return true;
      }
      return value.min <= value.max || "Minimum must be less than or equal to maximum";
    }),
  fields: [
    defineField({
      name: "min",
      title: "Minimum",
      type: "number",
      validation: (rule) => rule.required().min(0),
    }),
    defineField({
      name: "max",
      title: "Maximum",
      type: "number",
      validation: (rule) => rule.required().min(0),
    }),
  ],
});

export const mediaAssetType = defineType({
  name: "mediaAsset",
  title: "Media Asset",
  type: "object",
  validation: (rule) =>
    rule.custom((asset: { license?: string; sourceUrl?: string } | undefined) => {
      if (asset?.license && SOURCE_URL_LICENSES.has(asset.license) && !asset.sourceUrl) {
        return `sourceUrl is required for license "${asset.license}"`;
      }
      return true;
    }),
  fields: [
    defineField({
      name: "url",
      title: "URL or Root-Relative Path",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "alt",
      title: "Alt Text",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "credit",
      title: "Credit",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "license",
      title: "License",
      type: "string",
      options: { list: [...MEDIA_LICENSES] },
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "sourceUrl", title: "Source URL", type: "url" }),
    defineField({
      name: "width",
      title: "Width (px)",
      type: "number",
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({
      name: "height",
      title: "Height (px)",
      type: "number",
      validation: (rule) => rule.integer().positive(),
    }),
    defineField({ name: "blurDataUrl", title: "Blur Data URL", type: "string" }),
  ],
});

export const foreignVisitorInfoType = defineType({
  name: "foreignVisitorInfo",
  title: "Foreign Visitor Info",
  type: "object",
  validation: (rule) =>
    rule.custom(
      (
        info:
          { permitRequired?: boolean; permitDetails?: { en?: string; bn?: string } } | undefined,
      ) => {
        if (info?.permitRequired && (!info.permitDetails?.en || !info.permitDetails?.bn)) {
          return "permitDetails (en and bn) is required when permitRequired is true";
        }
        return true;
      },
    ),
  fields: [
    defineField({
      name: "permitRequired",
      title: "Permit Required",
      type: "boolean",
      initialValue: false,
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "permitDetails", title: "Permit Details", type: "localizedText" }),
    defineField({
      name: "atmAndCashNote",
      title: "ATM & Cash Note",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "networkCoverage",
      title: "Network Coverage",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "etiquetteAndSafety",
      title: "Etiquette & Safety",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "touristPoliceContact",
      title: "Tourist Police Contact",
      type: "string",
      validation: (rule) => rule.required(),
    }),
  ],
});

export const bookingLinkType = defineType({
  name: "bookingLink",
  title: "Booking Link",
  type: "object",
  fields: [
    defineField({
      name: "label",
      title: "Label",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "url",
      title: "URL",
      type: "url",
      validation: (rule) => rule.required().uri({ scheme: ["http", "https"] }),
    }),
  ],
});

export const routeLegType = defineType({
  name: "routeLeg",
  title: "Route Leg",
  type: "object",
  fields: [
    defineField({
      name: "mode",
      title: "Transport Mode",
      type: "string",
      options: { list: ["bus", "train", "air", "launch"] },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "fromHub",
      title: "From Hub",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "toHub",
      title: "To Hub",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "operators",
      title: "Operators",
      type: "array",
      of: [defineArrayMember({ type: "string" })],
    }),
    defineField({
      name: "durationMin",
      title: "Duration (minutes)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "fareBdt",
      title: "Fare (BDT)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "note", title: "Note", type: "localizedText" }),
  ],
});

export const eateryType = defineType({
  name: "eatery",
  title: "Eatery",
  type: "object",
  fields: [
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "area", title: "Area", type: "localizedText" }),
    defineField({ name: "note", title: "Note", type: "localizedText" }),
    defineField({ name: "coordinates", title: "Coordinates", type: "coordinates" }),
  ],
});

export const itineraryDayType = defineType({
  name: "itineraryDay",
  title: "Itinerary Day",
  type: "object",
  fields: [
    defineField({
      name: "dayNumber",
      title: "Day Number",
      type: "number",
      validation: (rule) => rule.required().integer().positive(),
    }),
    defineField({
      name: "title",
      title: "Title",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "placeSlugs",
      title: "Place Slugs",
      type: "array",
      of: [
        defineArrayMember({
          type: "string",
          validation: (rule) => rule.regex(SLUG_RE),
        }),
      ],
    }),
    defineField({
      name: "summary",
      title: "Summary",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
  ],
});

export const sharedObjectTypes = [
  localizedTextType,
  coordinatesType,
  numericRangeType,
  mediaAssetType,
  foreignVisitorInfoType,
  bookingLinkType,
  routeLegType,
  eateryType,
  itineraryDayType,
];
