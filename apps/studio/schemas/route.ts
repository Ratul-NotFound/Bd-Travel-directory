import { defineArrayMember, defineField, defineType } from "sanity";
import { monthArrayField, searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const routeSchema = defineType({
  name: "route",
  title: "Route",
  type: "document",
  fields: [
    defineField({
      name: "id",
      title: "Route ID",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    slugField("districtSlug", "District Slug"),
    slugField("origin", "Origin Slug", false),
    defineField({
      name: "summaryMode",
      title: "Summary Transport Mode",
      type: "string",
      options: { list: ["bus", "train", "air", "launch", "multi"] },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "easiestBadge",
      title: "Easiest Route Badge",
      type: "boolean",
      initialValue: false,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "totalDistanceKm",
      title: "Total Distance (km)",
      type: "number",
      validation: (rule) => rule.required().min(0),
    }),
    defineField({
      name: "totalDurationMin",
      title: "Total Duration (minutes)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "totalFareBdt",
      title: "Total Fare (BDT)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    monthArrayField("seasonalMonths", "Seasonal Months"),
    defineField({ name: "tips", title: "Tips", type: "localizedText" }),
    defineField({
      name: "bookingLinks",
      title: "Booking Links",
      type: "array",
      of: [defineArrayMember({ type: "bookingLink" })],
    }),
    defineField({
      name: "legs",
      title: "Route Legs",
      type: "array",
      of: [defineArrayMember({ type: "routeLeg" })],
      validation: (rule) => rule.required().min(1),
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
