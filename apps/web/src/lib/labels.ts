import type { SupportedLocale } from "@64places/config";
import type {
  HeritageType,
  LocalizedText,
  PlaceCategory,
  RouteSummaryMode,
} from "@64places/schema";
import { toBanglaDigits } from "./i18n.js";

export const PLACE_CATEGORY_LABELS: Record<PlaceCategory, LocalizedText> = {
  nature: { en: "Nature", bn: "প্রকৃতি" },
  heritage: { en: "Heritage", bn: "ঐতিহ্য" },
  religious: { en: "Religious", bn: "ধর্মীয় স্থান" },
  beach: { en: "Beach", bn: "সৈকত" },
  hill: { en: "Hills", bn: "পাহাড়" },
  haor: { en: "Haor", bn: "হাওর" },
  museum: { en: "Museum", bn: "জাদুঘর" },
  island: { en: "Island", bn: "দ্বীপ" },
};

export const HERITAGE_TYPE_LABELS: Record<HeritageType, LocalizedText> = {
  unesco: { en: "UNESCO", bn: "ইউনেস্কো" },
  archaeological: { en: "Archaeological", bn: "প্রত্নতাত্ত্বিক" },
  cultural: { en: "Cultural", bn: "সাংস্কৃতিক" },
  architectural: { en: "Architectural", bn: "স্থাপত্য" },
};

export const TRANSPORT_MODE_LABELS: Record<RouteSummaryMode, LocalizedText> = {
  bus: { en: "Bus", bn: "বাস" },
  train: { en: "Train", bn: "ট্রেন" },
  air: { en: "Air", bn: "বিমান" },
  launch: { en: "Launch", bn: "লঞ্চ" },
  multi: { en: "Multi-leg", bn: "বহু-ধাপ" },
};

export const MONTH_OPTIONS: ReadonlyArray<{
  value: number;
  short: LocalizedText;
  full: LocalizedText;
}> = [
  { value: 1, short: { en: "Jan", bn: "জানু" }, full: { en: "January", bn: "জানুয়ারি" } },
  { value: 2, short: { en: "Feb", bn: "ফেব্রু" }, full: { en: "February", bn: "ফেব্রুয়ারি" } },
  { value: 3, short: { en: "Mar", bn: "মার্চ" }, full: { en: "March", bn: "মার্চ" } },
  { value: 4, short: { en: "Apr", bn: "এপ্রিল" }, full: { en: "April", bn: "এপ্রিল" } },
  { value: 5, short: { en: "May", bn: "মে" }, full: { en: "May", bn: "মে" } },
  { value: 6, short: { en: "Jun", bn: "জুন" }, full: { en: "June", bn: "জুন" } },
  { value: 7, short: { en: "Jul", bn: "জুলাই" }, full: { en: "July", bn: "জুলাই" } },
  { value: 8, short: { en: "Aug", bn: "আগস্ট" }, full: { en: "August", bn: "আগস্ট" } },
  { value: 9, short: { en: "Sep", bn: "সেপ্টে" }, full: { en: "September", bn: "সেপ্টেম্বর" } },
  { value: 10, short: { en: "Oct", bn: "অক্টো" }, full: { en: "October", bn: "অক্টোবর" } },
  { value: 11, short: { en: "Nov", bn: "নভে" }, full: { en: "November", bn: "নভেম্বর" } },
  { value: 12, short: { en: "Dec", bn: "ডিসে" }, full: { en: "December", bn: "ডিসেম্বর" } },
];

export function formatLocaleNumber(value: number, lang: SupportedLocale): string {
  const formatted = value.toLocaleString("en-US");
  return lang === "bn" ? toBanglaDigits(formatted) : formatted;
}
