import { defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const storySchema = defineType({
  name: "story",
  title: "Story",
  type: "document",
  fields: [
    slugField("slug", "Story Slug"),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "title",
      title: "Title",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "summary",
      title: "Summary",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "body",
      title: "Body",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "media", title: "Media", type: "mediaAsset" }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
