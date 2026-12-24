import { defineArrayMember, defineField, defineType } from "sanity";
import {
  DIVISION_OPTIONS,
  SLUG_RE,
  monthArrayField,
  searchAliasesField,
  slugField,
  updatedAtField,
} from "./_shared.js";

export const districtSchema = defineType({
  name: "district",
  title: "District",
  type: "document",
  fields: [
    slugField("slug", "District Slug"),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "division",
      title: "Division",
      type: "string",
      options: { list: [...DIVISION_OPTIONS] },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "tier",
      title: "Tier",
      type: "string",
      options: { list: ["flagship", "preview"] },
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "tagline", title: "Tagline", type: "localizedText" }),
    defineField({
      name: "knownFor",
      title: "Known For",
      type: "array",
      of: [defineArrayMember({ type: "localizedText" })],
      validation: (rule) => rule.required().min(1),
    }),
    defineField({
      name: "distanceFromDhakaKm",
      title: "Distance from Dhaka (km)",
      type: "number",
      validation: (rule) => rule.required().min(0),
    }),
    defineField({ name: "coordinates", title: "Coordinates", type: "coordinates" }),
    defineField({ name: "heroMedia", title: "Hero Media", type: "mediaAsset" }),
    defineField({ name: "introStory", title: "Intro Story", type: "localizedText" }),
    monthArrayField("bestMonths", "Best Months"),
    defineField({ name: "climateSummary", title: "Climate Summary", type: "localizedText" }),
    defineField({
      name: "foreignVisitorInfo",
      title: "Foreign Visitor Info",
      type: "foreignVisitorInfo",
    }),
    defineField({
      name: "nearbyDistrictSlugs",
      title: "Nearby District Slugs",
      type: "array",
      of: [
        defineArrayMember({
          type: "string",
          validation: (rule) => rule.regex(SLUG_RE),
        }),
      ],
    }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
