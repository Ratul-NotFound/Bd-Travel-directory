import { defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const productSchema = defineType({
  name: "product",
  title: "Product / GI Craft",
  type: "document",
  fields: [
    slugField("slug", "Product Slug"),
    slugField("districtSlug", "District Slug"),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "giCertified",
      title: "GI Certified",
      type: "boolean",
      initialValue: false,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "giRegistrationNote",
      title: "GI Registration Note",
      type: "localizedText",
    }),
    defineField({
      name: "craftStory",
      title: "Craft Story",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "whereToBuy",
      title: "Where to Buy",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "priceRangeBdt",
      title: "Price Range (BDT)",
      type: "numericRange",
      validation: (rule) => rule.required(),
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
