import { defineArrayMember, defineField, defineType } from "sanity";
import { monthArrayField, searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const placeSchema = defineType({
  name: "place",
  title: "Place",
  type: "document",
  fields: [
    slugField("slug", "Place Slug"),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "category",
      title: "Category",
      type: "string",
      options: {
        list: ["nature", "heritage", "religious", "beach", "hill", "haor", "museum", "island"],
      },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "coordinates",
      title: "Coordinates",
      type: "coordinates",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "upazila", title: "Upazila", type: "localizedText" }),
    defineField({ name: "address", title: "Address", type: "localizedText" }),
    defineField({
      name: "howToReachFromSadar",
      title: "How to Reach From Sadar",
      type: "localizedText",
    }),
    defineField({
      name: "recommendedDurationMin",
      title: "Recommended Duration (min)",
      type: "numericRange",
    }),
    defineField({
      name: "story",
      title: "Story",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "entryFeeBdt", title: "Entry Fee (BDT)", type: "numericRange" }),
    defineField({
      name: "foreignEntryFeeBdt",
      title: "Foreign Visitor Entry Fee (BDT)",
      type: "numericRange",
    }),
    defineField({ name: "openingHours", title: "Opening Hours", type: "localizedText" }),
    monthArrayField("bestMonths", "Best Months"),
    defineField({ name: "unescoFlag", title: "UNESCO Site", type: "boolean", initialValue: false }),
    defineField({ name: "safetyNote", title: "Safety Note", type: "localizedText" }),
    defineField({
      name: "foreignVisitorInfo",
      title: "Foreign Visitor Info",
      type: "foreignVisitorInfo",
    }),
    defineField({
      name: "media",
      title: "Media Gallery",
      type: "array",
      of: [defineArrayMember({ type: "mediaAsset" })],
    }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
