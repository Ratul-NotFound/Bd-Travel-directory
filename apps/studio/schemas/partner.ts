import { defineField, defineType } from "sanity";
import { updatedAtField } from "./_shared.js";

export const partnerSchema = defineType({
  name: "partner",
  title: "Partner",
  type: "document",
  fields: [
    defineField({
      name: "id",
      title: "Partner ID",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "name",
      title: "Name",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "category",
      title: "Category",
      type: "string",
      options: {
        list: ["stay", "food", "gi-artisan", "transport", "tour", "esim", "insurance", "other"],
      },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "websiteUrl",
      title: "Website URL",
      type: "url",
      validation: (rule) => rule.uri({ scheme: ["http", "https"] }),
    }),
    defineField({ name: "active", title: "Active", type: "boolean", initialValue: true }),
    updatedAtField(false),
  ],
});
