import { defineArrayMember, defineField, defineType } from "sanity";
import { SLUG_RE } from "./_shared.js";

export const promotionSchema = defineType({
  name: "promotion",
  title: "Promotion Slot",
  type: "document",
  validation: (rule) =>
    rule.custom((doc) => {
      const startsAt = typeof doc?.startsAt === "string" ? doc.startsAt : undefined;
      const endsAt = typeof doc?.endsAt === "string" ? doc.endsAt : undefined;
      if (!startsAt || !endsAt) {
        return true;
      }
      const startMs = Date.parse(startsAt);
      const endMs = Date.parse(endsAt);
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
        return true;
      }
      return startMs < endMs || "startsAt must be earlier than endsAt";
    }),
  fields: [
    defineField({ name: "id", title: "Promotion ID", type: "string" }),
    defineField({
      name: "partnerId",
      title: "Partner ID",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "placement",
      title: "Placement",
      type: "string",
      options: { list: ["stay-slot", "food-slot", "gi-artisan", "banner"] },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "districtSlugs",
      title: "District Slugs",
      type: "array",
      of: [
        defineArrayMember({
          type: "string",
          validation: (rule) => rule.required().regex(SLUG_RE),
        }),
      ],
      validation: (rule) => rule.required().min(1),
    }),
    defineField({
      name: "startsAt",
      title: "Starts At (ISO-8601)",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "endsAt",
      title: "Ends At (ISO-8601)",
      type: "string",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "targetUrl",
      title: "Target URL",
      type: "url",
      validation: (rule) => rule.required().uri({ scheme: ["http", "https"] }),
    }),
    defineField({
      name: "disclosureLabel",
      title: "Disclosure Label (Mandatory Sponsored / প্রচারিত)",
      type: "localizedText",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "active",
      title: "Active",
      type: "boolean",
      initialValue: false,
      validation: (rule) => rule.required(),
    }),
  ],
});
