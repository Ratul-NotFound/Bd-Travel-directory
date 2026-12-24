import { defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const traditionSchema = defineType({
  name: "tradition",
  title: "Tradition",
  type: "document",
  fields: [
    slugField("slug", "Tradition Slug"),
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
    defineField({ name: "seasonality", title: "Seasonality", type: "localizedText" }),
    defineField({ name: "media", title: "Media", type: "mediaAsset" }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
