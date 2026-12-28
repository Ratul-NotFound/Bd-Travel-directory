import { describe, expect, it } from "vitest";
import {
  BANGLADESH_BOUNDS,
  BRAND_NAME,
  BRAND_NAME_BN,
  DEFAULT_LOCALE,
  SITE_ORIGIN,
  SUPPORTED_LOCALES,
} from "./index.js";

describe("@64places/config constants", () => {
  it("exports brand name and supported locales", () => {
    expect(BRAND_NAME).toBe("CholoBangla");
    expect(BRAND_NAME_BN).toBe("চলোবাংলা");
    expect(SITE_ORIGIN).toBe("https://cholobangla.com");
    expect(SUPPORTED_LOCALES).toEqual(["en", "bn"]);
    expect(DEFAULT_LOCALE).toBe("en");
  });

  it("exports Bangladesh geographic bounds", () => {
    expect(BANGLADESH_BOUNDS).toEqual({
      minLat: 20.5,
      maxLat: 26.7,
      minLng: 88.0,
      maxLng: 92.7,
    });
  });
});
