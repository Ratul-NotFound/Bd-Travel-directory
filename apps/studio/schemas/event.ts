import { defineField, defineType } from "sanity";
import { monthArrayField, searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const eventSchema = defineType({
  name: "event",
  title: "Event / Festival",
  type: "document",
  fields: [
    slugField("slug", "Event Slug"),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "description",
      title: "Description",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    monthArrayField("months", "Months", 1),
    defineField({
      name: "banglaCalendarNote",
      title: "Bangla Calendar Note",
      type: "localizedText",
    }),
    defineField({ name: "location", title: "Location", type: "localizedText" }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
