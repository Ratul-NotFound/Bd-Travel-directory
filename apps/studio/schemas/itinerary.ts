import { defineArrayMember, defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const itinerarySchema = defineType({
  name: "itinerary",
  title: "Itinerary",
  type: "document",
  fields: [
    slugField("slug", "Itinerary Slug"),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "title",
      title: "Title",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "durationDays",
      title: "Duration (Days)",
      type: "number",
      validation: (rule) => rule.required().integer().positive(),
    }),
    defineField({
      name: "summary",
      title: "Summary",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "days",
      title: "Days",
      type: "array",
      of: [defineArrayMember({ type: "itineraryDay" })],
      validation: (rule) => rule.required().min(1),
    }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
