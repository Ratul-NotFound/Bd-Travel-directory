import { describe, expect, it } from "vitest";
import { LocalJsonContentSource } from "./content/local-source.js";
import {
  buildDistrictFaqItems,
  buildDistrictJsonLd,
  buildFoodDirectoryJsonLd,
  buildFoodJsonLd,
  buildHomeJsonLd,
  buildHubCollectionJsonLd,
  buildPlaceJsonLd,
  buildProductJsonLd,
  buildRouteGuideJsonLd,
  buildStayDirectoryJsonLd,
  serializeJsonLd,
} from "./seo.js";

describe("SEO JSON-LD builders", () => {
  it("builds valid Organization + WebSite SearchAction graph for EN and BN homepages", () => {
    const en = buildHomeJsonLd("en", "https://cholobangla.com");
    const bn = buildHomeJsonLd("bn", "https://cholobangla.com");

    expect(en["@context"]).toBe("https://schema.org");
    expect(en["@graph"]).toHaveLength(2);
    const [orgNode, websiteNode] = en["@graph"];
    const [, bnWebsiteNode] = bn["@graph"];
    expect(orgNode?.["@type"]).toBe("Organization");
    expect(websiteNode?.["@type"]).toBe("WebSite");
    if (websiteNode && "potentialAction" in websiteNode && websiteNode.potentialAction) {
      expect(websiteNode.potentialAction.target.urlTemplate).toBe(
        "https://cholobangla.com/en/search?q={search_term_string}",
      );
    }
    expect(bnWebsiteNode?.url).toBe("https://cholobangla.com/bn/");
  });

  it("builds TouristDestination, BreadcrumbList, FAQPage, HowTo, LodgingBusiness, and Food graphs from seeded Cox's Bazar bundle", async () => {
    const source = new LocalJsonContentSource();
    const bundle = await source.getDistrictBundle("coxs-bazar");
    expect(bundle).not.toBeNull();
    if (!bundle) return;

    const districtGraph = buildDistrictJsonLd(
      bundle,
      "en",
      "https://cholobangla.com/en/districts/coxs-bazar",
    );
    const types = districtGraph["@graph"].map((node) => node["@type"]);
    expect(types).toEqual(["TouristDestination", "BreadcrumbList", "FAQPage"]);

    const dest = districtGraph["@graph"][0];
    if (dest && dest["@type"] === "TouristDestination") {
      expect(dest.alternateName?.length).toBeGreaterThan(0);
      expect(dest.includesAttraction?.length).toBe(bundle.places.length);
    }

    const faqs = buildDistrictFaqItems(bundle, "en");
    expect(faqs).toHaveLength(4);
    expect(faqs[0]?.answer).toContain("km");

    const routeGraph = buildRouteGuideJsonLd(
      bundle,
      "en",
      "https://cholobangla.com/en/routes/dhaka-to-coxs-bazar",
    );
    expect(routeGraph["@graph"].map((n) => n["@type"])).toEqual([
      "HowTo",
      "BreadcrumbList",
      "FAQPage",
    ]);

    const stayGraph = buildStayDirectoryJsonLd(
      bundle,
      "en",
      "https://cholobangla.com/en/stays/coxs-bazar",
    );
    expect(stayGraph["@graph"].map((n) => n["@type"])).toEqual([
      "CollectionPage",
      "BreadcrumbList",
      "FAQPage",
    ]);

    const foodDirGraph = buildFoodDirectoryJsonLd(
      bundle,
      "bn",
      "https://cholobangla.com/bn/food/in-coxs-bazar",
    );
    expect(foodDirGraph["@graph"].map((n) => n["@type"])).toEqual([
      "CollectionPage",
      "BreadcrumbList",
      "FAQPage",
    ]);

    const firstPlace = bundle.places[0];
    if (firstPlace) {
      const placeGraph = buildPlaceJsonLd(
        firstPlace,
        bundle.district,
        bundle.routes,
        "en",
        `https://cholobangla.com/en/places/${firstPlace.slug}`,
      );
      expect(placeGraph["@graph"].map((n) => n["@type"])).toEqual([
        "TouristAttraction",
        "BreadcrumbList",
        "FAQPage",
      ]);
    }

    const firstFood = bundle.foods[0];
    if (firstFood) {
      const foodGraph = buildFoodJsonLd(
        firstFood,
        bundle.district,
        "en",
        `https://cholobangla.com/en/food/${firstFood.slug}`,
      );
      expect(foodGraph["@graph"].map((n) => n["@type"])).toEqual(["Article", "BreadcrumbList"]);
    }

    const firstProduct = bundle.products[0];
    if (firstProduct) {
      const prodGraph = buildProductJsonLd(
        firstProduct,
        bundle.district,
        "en",
        `https://cholobangla.com/en/products/${firstProduct.slug}`,
      );
      expect(prodGraph["@graph"].map((n) => n["@type"])).toEqual(["Product", "BreadcrumbList"]);
    }
  }, 15_000);

  it("escapes HTML-significant characters safely in serializeJsonLd and builds hub collections", () => {
    const hub = buildHubCollectionJsonLd({
      canonicalUrl: "https://cholobangla.com/en/best-places-in-bangladesh",
      name: "Best Places",
      description: "Top spots",
      lang: "en",
      items: [{ name: "Sylhet", url: "https://cholobangla.com/en/districts/sylhet" }],
      breadcrumbs: [{ name: "Home", url: "https://cholobangla.com/en/" }],
      faqs: [{ question: "Best time?", answer: "Nov-Feb" }],
    });
    expect(hub["@graph"].map((n) => n["@type"])).toEqual([
      "CollectionPage",
      "BreadcrumbList",
      "FAQPage",
    ]);

    const serialized = serializeJsonLd({ text: "</script><img onerror=alert(1)>&" });
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(serialized).toContain("\\u0026");
  });
});
