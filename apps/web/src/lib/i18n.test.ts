import { describe, expect, it } from "vitest";
import { formatBdt, isSupportedLocale, localizedPath, pickText, switchLocalePath } from "./i18n.js";

describe("i18n utilities", () => {
  describe("isSupportedLocale", () => {
    it("accepts en and bn and rejects unsupported locales", () => {
      expect(isSupportedLocale("en")).toBe(true);
      expect(isSupportedLocale("bn")).toBe(true);
      expect(isSupportedLocale("fr")).toBe(false);
      expect(isSupportedLocale("EN")).toBe(false);
      expect(isSupportedLocale("")).toBe(false);
      expect(isSupportedLocale("english")).toBe(false);
    });
  });

  describe("localizedPath", () => {
    it("prefixes paths with the target locale and normalizes root paths", () => {
      expect(localizedPath("en", "/")).toBe("/en/");
      expect(localizedPath("bn", "")).toBe("/bn/");
      expect(localizedPath("en", "/districts/sylhet")).toBe("/en/districts/sylhet/");
      expect(localizedPath("bn", "districts/sylhet")).toBe("/bn/districts/sylhet/");
      expect(localizedPath("en", "/districts/sylhet#heritage")).toBe(
        "/en/districts/sylhet/#heritage",
      );
      expect(localizedPath("en", "/discover?style=beach")).toBe("/en/discover/?style=beach");
      expect(localizedPath("bn", "/gi-products/")).toBe("/bn/gi-products/");
    });
  });

  describe("switchLocalePath", () => {
    it("preserves the path slug when switching between en and bn", () => {
      expect(switchLocalePath("/en/districts/sylhet", "bn")).toBe("/bn/districts/sylhet");
      expect(switchLocalePath("/bn/gi-products/", "en")).toBe("/en/gi-products/");
      expect(switchLocalePath("/en/", "bn")).toBe("/bn/");
      expect(switchLocalePath("/en", "bn")).toBe("/bn/");
    });

    it("falls back to target locale root for unknown or unlocalized paths", () => {
      expect(switchLocalePath("/unknown", "bn")).toBe("/bn/");
      expect(switchLocalePath("/english/districts", "bn")).toBe("/bn/");
      expect(switchLocalePath("/", "en")).toBe("/en/");
      expect(switchLocalePath("", "bn")).toBe("/bn/");
    });
  });

  describe("pickText", () => {
    it("returns the localized string matching the active locale", () => {
      const label = { en: "Sylhet", bn: "সিলেট" };
      expect(pickText(label, "bn")).toBe("সিলেট");
      expect(pickText(label, "en")).toBe("Sylhet");
    });
  });

  describe("formatBdt", () => {
    it("formats BDT amounts with Bangla digits and taka symbol for bn", () => {
      const formatted = formatBdt(1250, "bn");
      expect(formatted).toContain("৳");
      expect(formatted).toBe("৳১,২৫০");
      expect(formatted).not.toMatch(/[0-9]/);
      expect(formatBdt(0, "bn")).toBe("৳০");
    });

    it("formats BDT amounts with ASCII digits and taka symbol for en", () => {
      expect(formatBdt(1250, "en")).toBe("৳1,250");
      expect(formatBdt(0, "en")).toBe("৳0");
    });
  });
});
