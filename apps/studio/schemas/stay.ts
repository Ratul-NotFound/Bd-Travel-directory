import { defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const staySchema = defineType({
  name: "stay",
  title: "Stay",
  type: "document",
  fields: [
    defineField({
      name: "id",
      title: "Stay ID",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "tier",
      title: "Tier",
      type: "string",
      options: { list: ["budget", "mid", "luxury", "eco-resort"] },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "area",
      title: "Area",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "address", title: "Address", type: "localizedText" }),
    defineField({ name: "coordinates", title: "Coordinates", type: "coordinates" }),
    defineField({ name: "contactNote", title: "Contact Note", type: "localizedText" }),
    defineField({
      name: "distanceToCenterKm",
      title: "Distance to Center (km)",
      type: "number",
      validation: (rule) => rule.min(0),
    }),
    defineField({
      name: "priceBandBdt",
      title: "Price Band (BDT)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "bookingUrl",
      title: "Booking URL",
      type: "url",
      validation: (rule) => rule.uri({ scheme: ["http", "https"] }),
    }),
    defineField({
      name: "isSponsored",
      title: "Sponsored",
      type: "boolean",
      initialValue: false,
    }),
    defineField({
      name: "lastVerified",
      title: "Last Verified (ISO-8601)",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    updatedAtField(false),
    searchAliasesField(),
  ],
});
