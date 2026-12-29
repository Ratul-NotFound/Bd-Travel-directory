import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type SupportedLocale } from "@64places/config";
import type { LocalizedText } from "@64places/schema";

const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;
const LOCALE_SEGMENT_RE = /^\/([^/]+)(?:\/(.*))?$/;

/**
 * Type guard verifying whether a string is a supported site locale (`en` or `bn`).
 */
export function isSupportedLocale(value: string): value is SupportedLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * Builds a locale-prefixed path for the given language with canonical trailing-slash parity,
 * preserving `?query` and `#hash` fragments cleanly.
 */
export function localizedPath(lang: SupportedLocale, path: string): string {
  const trimmed = path.trim();
  if (trimmed === "" || trimmed === "/") {
    return `/${lang}/`;
  }
  const hashIdx = trimmed.indexOf("#");
  const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hashPart = hashIdx >= 0 ? trimmed.slice(hashIdx) : "";
  const queryIdx = withoutHash.indexOf("?");
  const rawPathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const queryPart = queryIdx >= 0 ? withoutHash.slice(queryIdx) : "";

  const normalized = rawPathname.startsWith("/") ? rawPathname : `/${rawPathname}`;
  const withSlash = normalized.endsWith("/") ? normalized : `${normalized}/`;
  return `/${lang}${withSlash}${queryPart}${hashPart}`;
}

/**
 * Replaces the leading locale segment of `pathname` while preserving the remainder of the route,
 * falling back to `/{targetLang}/` for unknown or unlocalized paths.
 */
export function switchLocalePath(pathname: string, targetLang: SupportedLocale): string {
  const match = LOCALE_SEGMENT_RE.exec(pathname);
  if (!match) {
    return `/${targetLang}/`;
  }
  const [, segment, rest] = match;
  if (!segment || !isSupportedLocale(segment)) {
    return `/${targetLang}/`;
  }
  if (!rest) {
    return `/${targetLang}/`;
  }
  return `/${targetLang}/${rest}`;
}

/**
 * Resolves a bilingual {@link LocalizedText} object for the active locale with default fallback.
 */
export function pickText(text: LocalizedText, lang: SupportedLocale): string {
  return text[lang] || text[DEFAULT_LOCALE];
}

/**
 * Converts ASCII digits (`0-9`) in a number or string to Bangla numerals (`০-৯`).
 */
export function toBanglaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit);
}

/**
 * Formats a Bangladeshi Taka (BDT) amount with the `৳` symbol and locale-appropriate digits.
 */
export function formatBdt(amount: number, lang: SupportedLocale): string {
  const formatted = new Intl.NumberFormat(lang === "bn" ? "bn-BD" : "en-US").format(amount);
  return `৳${lang === "bn" ? toBanglaDigits(formatted) : formatted}`;
}
