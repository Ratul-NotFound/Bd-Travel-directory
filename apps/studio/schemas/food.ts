import { defineArrayMember, defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const foodSchema = defineType({
  name: "food",
  title: "Food",
  type: "document",
  fields: [
    slugField("slug", "Food Slug"),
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
    defineField({
      name: "priceRangeBdt",
      title: "Price Range (BDT)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "seasonality", title: "Seasonality", type: "localizedText" }),
    defineField({
      name: "whereToTry",
      title: "Where to Try",
      type: "array",
      of: [defineArrayMember({ type: "eatery" })],
    }),
    defineField({
      name: "media",
      title: "Media",
      type: "mediaAsset",
      validation: (rule) => rule.required(),
    }),
    updatedAtField(true),
    searchAliasesField(),
  ],
});
