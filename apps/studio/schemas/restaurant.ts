import { defineArrayMember, defineField, defineType } from "sanity";
import { searchAliasesField, slugField, updatedAtField } from "./_shared.js";

export const restaurantSchema = defineType({
  name: "restaurant",
  title: "Restaurant / Eatery",
  type: "document",
  fields: [
    defineField({
      name: "id",
      title: "Restaurant ID",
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
      name: "type",
      title: "Type",
      type: "string",
      options: {
        list: ["restaurant", "sweet-shop", "street-food", "tea-cabin", "local-bazaar"],
      },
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
    defineField({
      name: "signatureDishes",
      title: "Signature Dishes",
      type: "array",
      of: [defineArrayMember({ type: "localizedText" })],
      validation: (rule) => rule.required().min(1),
    }),
    defineField({
      name: "pricePerPersonBdt",
      title: "Price Per Person (BDT)",
      type: "numericRange",
      validation: (rule) => rule.required(),
    }),
    defineField({ name: "openingHours", title: "Opening Hours", type: "localizedText" }),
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
