import { defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const heritageSchema = defineType({
  name: "heritage",
  title: "Heritage Site",
  type: "document",
  fields: [
    slugField("slug", "Heritage Slug"),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "heritageType",
      title: "Heritage Type",
      type: "string",
      options: { list: ["unesco", "archaeological", "cultural", "architectural"] },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "summary",
      title: "Summary",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "period", title: "Historical Period", type: "localizedText" }),
    defineField({ name: "unescoFlag", title: "UNESCO Site", type: "boolean", initialValue: false }),
    defineField({ name: "coordinates", title: "Coordinates", type: "coordinates" }),
    defineField({ name: "media", title: "Media", type: "mediaAsset" }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
