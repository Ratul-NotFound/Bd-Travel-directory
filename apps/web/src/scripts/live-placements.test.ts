import type { PublicDistrictOverride, PublicPlacedPartner } from "@64places/schema";
import { describe, expect, it, vi } from "vitest";
import {
  buildDistrictOverrideBanner,
  buildFeaturedPartnerCard,
  hydrateLiveDistrictPlacements,
  sanitizeExternalUrl,
} from "./live-placements.js";

interface FakeElementNode {
  tagName: string;
  attributes: Map<string, string>;
  children: FakeElementNode[];
  listeners: Map<string, Array<(event: unknown) => void>>;
  className: string;
  hidden: boolean;
  style: Record<string, string>;
  dataset: Record<string, string>;
  href?: string;
  rel?: string;
  target?: string;
  type?: string;
  src?: string;
  async?: boolean;
  crossOrigin?: string | null;
  _textContent: string;
  innerHTMLUsed: boolean;
  get textContent(): string;
  set textContent(value: string);
  get innerHTML(): string;
  set innerHTML(value: string);
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  appendChild(child: FakeElementNode): FakeElementNode;
  addEventListener(type: string, handler: (event: unknown) => void): void;
  click(): void;
  querySelector(selector: string): FakeElementNode | null;
  querySelectorAll(selector: string): FakeElementNode[];
  classList: {
    add: (...tokens: string[]) => void;
    remove: (...tokens: string[]) => void;
    contains: (token: string) => boolean;
  };
}

function createFakeNode(tagName: string): FakeElementNode {
  const attributes = new Map<string, string>();
  const children: FakeElementNode[] = [];
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const dataset: Record<string, string> = {};
  const style: Record<string, string> = {};
  let textValue = "";
  let classNameValue = "";

  const matchesSelector = (node: FakeElementNode, selector: string): boolean => {
    const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (attrMatch) {
      const attrName = attrMatch[1]!;
      const expected = attrMatch[2];
      const actual = node.getAttribute(attrName);
      if (actual === null) return false;
      return expected === undefined ? true : actual === expected;
    }
    if (selector.startsWith("script[src*=")) {
      const needle = selector.slice('script[src*="'.length, -2);
      return node.tagName === "SCRIPT" && (node.src ?? "").includes(needle);
    }
    return node.tagName.toLowerCase() === selector.toLowerCase();
  };

  const collectAll = (root: FakeElementNode, selector: string, out: FakeElementNode[]): void => {
    for (const child of root.children) {
      if (matchesSelector(child, selector)) {
        out.push(child);
      }
      collectAll(child, selector, out);
    }
  };

  const node: FakeElementNode = {
    tagName: tagName.toUpperCase(),
    attributes,
    children,
    listeners,
    get className() {
      return classNameValue;
    },
    set className(val: string) {
      classNameValue = val;
      attributes.set("class", val);
    },
    hidden: false,
    style,
    dataset,
    _textContent: "",
    innerHTMLUsed: false,
    get textContent() {
      if (children.length > 0) {
        return children.map((c) => c.textContent).join("");
      }
      return textValue;
    },
    set textContent(value: string) {
      textValue = value;
      children.length = 0;
    },
    get innerHTML() {
      return "";
    },
    set innerHTML(_value: string) {
      node.innerHTMLUsed = true;
      throw new Error("innerHTML must never be used in live-placements");
    },
    setAttribute(name: string, value: string) {
      attributes.set(name, value);
      if (name === "class") {
        classNameValue = value;
      } else if (name === "href") {
        node.href = value;
      } else if (name === "rel") {
        node.rel = value;
      } else if (name === "target") {
        node.target = value;
      } else if (name.startsWith("data-")) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
        dataset[camel] = value;
      }
    },
    getAttribute(name: string) {
      if (name === "href" && node.href !== undefined) return node.href;
      if (name === "rel" && node.rel !== undefined) return node.rel;
      if (name === "target" && node.target !== undefined) return node.target;
      if (name === "class") return classNameValue || null;
      return attributes.get(name) ?? null;
    },
    appendChild(child: FakeElementNode) {
      children.push(child);
      return child;
    },
    addEventListener(type: string, handler: (event: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    click() {
      for (const handler of listeners.get("click") ?? []) {
        handler({ currentTarget: node, target: node });
      }
    },
    querySelector(selector: string) {
      const found: FakeElementNode[] = [];
      collectAll(node, selector, found);
      return found[0] ?? null;
    },
    querySelectorAll(selector: string) {
      const found: FakeElementNode[] = [];
      collectAll(node, selector, found);
      return found;
    },
    classList: {
      add(...tokens: string[]) {
        const set = new Set(classNameValue.split(/\s+/).filter(Boolean));
        for (const t of tokens) set.add(t);
        classNameValue = Array.from(set).join(" ");
        attributes.set("class", classNameValue);
      },
      remove(...tokens: string[]) {
        const removeSet = new Set(tokens);
        const kept = classNameValue.split(/\s+/).filter((t) => Boolean(t) && !removeSet.has(t));
        classNameValue = kept.join(" ");
        attributes.set("class", classNameValue);
      },
      contains(token: string) {
        return classNameValue.split(/\s+/).includes(token);
      },
    },
  };

  return node;
}

function createFakeDocument(): {
  doc: Document;
  root: FakeElementNode;
  head: FakeElementNode;
} {
  const htmlRoot = createFakeNode("html");
  const head = createFakeNode("head");
  const body = createFakeNode("body");
  htmlRoot.appendChild(head);
  htmlRoot.appendChild(body);

  const doc = {
    head: head as unknown as HTMLHeadElement,
    body: body as unknown as HTMLElement,
    createElement(tagName: string) {
      return createFakeNode(tagName) as unknown as HTMLElement;
    },
    querySelector(selector: string) {
      return htmlRoot.querySelector(selector) as unknown as Element | null;
    },
    querySelectorAll(selector: string) {
      return htmlRoot.querySelectorAll(selector) as unknown as NodeListOf<Element>;
    },
  } as unknown as Document;

  return { doc, root: body, head };
}

function collectAnchors(node: FakeElementNode): FakeElementNode[] {
  const out: FakeElementNode[] = [];
  if (node.tagName === "A") out.push(node);
  for (const child of node.children) {
    out.push(...collectAnchors(child));
  }
  return out;
}

function collectAllNodes(node: FakeElementNode): FakeElementNode[] {
  const out: FakeElementNode[] = [node];
  for (const child of node.children) {
    out.push(...collectAllNodes(child));
  }
  return out;
}

const samplePartner: PublicPlacedPartner = {
  campaignId: "11111111-1111-4111-8111-111111111111",
  partnerId: "22222222-2222-4222-8222-222222222222",
  slot: "stay-slot",
  category: "hotel",
  name: { en: "Surma River Lodge", bn: "সুরমা রিভার লজ" },
  tagline: {
    en: "Riverside eco suites near Keane Bridge",
    bn: "কিন ব্রিজের পাশে নদীর তীরের ইকো স্যুট",
  },
  address: { en: "Kazirbazar Road, Sylhet", bn: "কাজিরবাজার রোড, সিলেট" },
  priceRangeBdt: "৳3,200 - ৳6,500",
  phone: "+8801711000000",
  whatsapp: "+8801711000000",
  mapsUrl: "https://maps.google.com/?q=Sylhet",
  websiteUrl: "https://hotel.bd",
  verified: true,
  disclosure: { en: "Featured Partner", bn: "প্রচারিত অংশীদার" },
};

describe("sanitizeExternalUrl", () => {
  it("allows strictly https:// and safe tel: links while rejecting dangerous or insecure protocols", () => {
    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("data:text/html,<script>")).toBeNull();
    expect(sanitizeExternalUrl("http://insecure.example")).toBeNull();
    expect(sanitizeExternalUrl("https://hotel.bd")).toBe("https://hotel.bd");
    expect(sanitizeExternalUrl("tel:+8801711000000")).toBe("tel:+8801711000000");

    expect(sanitizeExternalUrl(null)).toBeNull();
    expect(sanitizeExternalUrl(undefined)).toBeNull();
    expect(sanitizeExternalUrl("")).toBeNull();
    expect(sanitizeExternalUrl("JAVASCRIPT:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("tel:javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("/relative/path")).toBeNull();
    expect(sanitizeExternalUrl("//evil.example")).toBeNull();
  });
});

describe("buildFeaturedPartnerCard", () => {
  it("renders English Featured Partner card with sponsored rel, target=_blank, and click tracking", () => {
    const { doc } = createFakeDocument();
    const onTrack = vi.fn();
    const card = buildFeaturedPartnerCard(samplePartner, "en", {
      doc,
      onTrack,
    }) as unknown as FakeElementNode;

    expect(card.textContent).toContain("Featured Partner");
    expect(card.textContent).toContain("Surma River Lodge");
    expect(card.textContent).toContain("Riverside eco suites near Keane Bridge");
    expect(card.textContent).toContain("Kazirbazar Road, Sylhet");
    expect(card.textContent).toContain("৳3,200 - ৳6,500");

    const anchors = collectAnchors(card);
    const websiteLink = anchors.find((a) => a.getAttribute("href") === "https://hotel.bd");
    expect(websiteLink).toBeDefined();
    expect(websiteLink?.getAttribute("rel")).toBe("sponsored noopener noreferrer");
    expect(websiteLink?.getAttribute("target")).toBe("_blank");

    websiteLink?.click();
    expect(onTrack).toHaveBeenCalledTimes(1);
    expect(onTrack).toHaveBeenCalledWith(samplePartner.campaignId, "click");
  });

  it("renders Bangla প্রচারিত অংশীদার pill badge when lang=bn", () => {
    const { doc } = createFakeDocument();
    const card = buildFeaturedPartnerCard(samplePartner, "bn", {
      doc,
    }) as unknown as FakeElementNode;

    expect(card.textContent).toContain("প্রচারিত অংশীদার");
    expect(card.textContent).toContain("সুরমা রিভার লজ");
  });

  it("treats <script>alert(1)</script> in name or tagline strictly as text without innerHTML or tag injection", () => {
    const { doc } = createFakeDocument();
    const xssPartner: PublicPlacedPartner = {
      ...samplePartner,
      name: {
        en: "<script>alert(1)</script>Hotel",
        bn: "<script>alert(1)</script>হোটেল",
      },
      tagline: {
        en: '<img src=x onerror="alert(2)"> Cozy stay',
        bn: '<img src=x onerror="alert(2)"> আরামদায়ক থাকা',
      },
      websiteUrl: "javascript:alert(3)" as unknown as string,
      mapsUrl: "http://insecure.example" as unknown as string,
    };

    const card = buildFeaturedPartnerCard(xssPartner, "en", {
      doc,
    }) as unknown as FakeElementNode;

    const allNodes = collectAllNodes(card);
    expect(allNodes.some((n) => n.tagName === "SCRIPT" || n.tagName === "IMG")).toBe(false);
    expect(allNodes.some((n) => n.innerHTMLUsed)).toBe(false);
    expect(card.textContent).toContain("<script>alert(1)</script>Hotel");
    expect(card.textContent).toContain('<img src=x onerror="alert(2)"> Cozy stay');

    const anchors = collectAnchors(card);
    expect(anchors.some((a) => (a.getAttribute("href") ?? "").startsWith("javascript:"))).toBe(
      false,
    );
    expect(anchors.some((a) => (a.getAttribute("href") ?? "").startsWith("http://"))).toBe(false);
  });

  it("renders accessible thumbnail <img> only for valid https imageUrl and hides cleanly on error", () => {
    const { doc } = createFakeDocument();
    const withImage = buildFeaturedPartnerCard(
      { ...samplePartner, imageUrl: "https://cdn.example.com/lodge.jpg" },
      "en",
      { doc },
    ) as unknown as FakeElementNode;

    const imgs = collectAllNodes(withImage).filter((n) => n.tagName === "IMG");
    expect(imgs).toHaveLength(1);
    const img = imgs[0]!;
    expect(img.getAttribute("src")).toBe("https://cdn.example.com/lodge.jpg");
    expect(img.getAttribute("width")).toBe("56");
    expect(img.getAttribute("height")).toBe("56");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(img.getAttribute("alt")).toBe("");
    expect(img.className).toContain(
      "h-14 w-14 shrink-0 rounded-lg object-cover border border-border-subtle",
    );

    for (const handler of img.listeners.get("error") ?? []) {
      handler({ target: img });
    }
    expect(img.hidden).toBe(true);
    expect(img.classList.contains("hidden")).toBe(true);

    const unsafeImage = buildFeaturedPartnerCard(
      { ...samplePartner, imageUrl: "http://insecure.example/photo.jpg" },
      "en",
      { doc },
    ) as unknown as FakeElementNode;
    expect(collectAllNodes(unsafeImage).some((n) => n.tagName === "IMG")).toBe(false);
  });
});

describe("buildDistrictOverrideBanner", () => {
  it("builds advisory banner safely using textContent without HTML injection", () => {
    const { doc } = createFakeDocument();
    const override: PublicDistrictOverride = {
      id: "33333333-3333-4333-8333-333333333333",
      districtSlug: "sylhet",
      overrideType: "advisory",
      title: { en: "Jaflong road advisory", bn: "জাফলং সড়ক সতর্কতা" },
      body: { en: "<script>x</script>Expect slow traffic", bn: "ধীরগতি থাকতে পারে" },
      severity: "warning",
      expiresAt: null,
    };

    const banner = buildDistrictOverrideBanner(override, "en", doc) as unknown as FakeElementNode;
    expect(collectAllNodes(banner).some((n) => n.tagName === "SCRIPT")).toBe(false);
    expect(banner.textContent).toContain("Jaflong road advisory");
    expect(banner.textContent).toContain("<script>x</script>Expect slow traffic");
  });
});

describe("hydrateLiveDistrictPlacements", () => {
  it("populates slots and overrides, sends impression beacon, and gates AdSense when disabled", async () => {
    const { doc, root, head } = createFakeDocument();
    const districtRoot = createFakeNode("div");
    districtRoot.setAttribute("data-live-district-root", "");
    districtRoot.setAttribute("data-district-slug", "sylhet");
    districtRoot.setAttribute("data-lang", "en");

    const overridesEl = createFakeNode("div");
    overridesEl.setAttribute("data-live-overrides", "");
    overridesEl.className = "hidden flex-col gap-3";

    const staySlotEl = createFakeNode("div");
    staySlotEl.setAttribute("data-live-slot", "stay-slot");
    staySlotEl.className = "hidden flex-col gap-3";

    const adSlotEl = createFakeNode("div");
    adSlotEl.setAttribute("data-ad-slot", "");
    adSlotEl.className = "hidden";

    const affiliateSlotEl = createFakeNode("div");
    affiliateSlotEl.setAttribute("data-affiliate-slot", "");
    affiliateSlotEl.className = "hidden";

    districtRoot.appendChild(overridesEl);
    districtRoot.appendChild(staySlotEl);
    districtRoot.appendChild(affiliateSlotEl);
    districtRoot.appendChild(adSlotEl);
    root.appendChild(districtRoot);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        degraded: false,
        districtSlug: "sylhet",
        placements: {
          "stay-slot": [samplePartner],
          "food-slot": [],
          "shop-slot": [],
          "hero-banner": [],
        },
        overrides: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            districtSlug: "sylhet",
            overrideType: "advisory",
            title: { en: "Ferry schedule updated", bn: "ফেরি সময়সূচি হালনাগাদ" },
            body: { en: "Morning ferries start at 7 AM", bn: "সকাল ৭টায় শুরু" },
            severity: "info",
            expiresAt: null,
          },
        ],
        monetization: {
          adsense: { enabled: false, publisherId: "", density: "balanced", slotIds: {} },
          affiliates: {
            enabled: true,
            bookingAid: "123456",
            agodaCid: "",
            gozayaanRef: "64places",
            sharetripRef: "",
            shohozRef: "",
          },
          payments: {
            bkashNumber: "",
            bkashType: "personal",
            nagadNumber: "",
            nagadType: "personal",
            sslcommerzEnabled: false,
            sslcommerzSandbox: true,
          },
          seasonalSpotlight: { month: 1, featuredDistrictSlugs: [], autoRotate: true },
        },
      }),
    });

    const sendBeaconMock = vi.fn().mockReturnValue(true);

    await hydrateLiveDistrictPlacements({
      doc,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sendBeaconImpl: sendBeaconMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/api/v1/placements?district=sylhet&lang=en",
    );
    expect(staySlotEl.classList.contains("hidden")).toBe(false);
    expect(staySlotEl.textContent).toContain("Surma River Lodge");
    expect(overridesEl.classList.contains("hidden")).toBe(false);
    expect(overridesEl.textContent).toContain("Ferry schedule updated");

    // AdSense disabled -> stays hidden and no script tag injected
    expect(adSlotEl.classList.contains("hidden")).toBe(true);
    expect(head.querySelector('script[src*="pagead2.googlesyndication.com"]')).toBeNull();

    // Affiliates enabled -> unhidden with links
    expect(affiliateSlotEl.classList.contains("hidden")).toBe(false);
    expect(collectAnchors(affiliateSlotEl).length).toBe(2);

    // Impression beacon fired
    expect(sendBeaconMock).toHaveBeenCalledWith("/api/v1/track", expect.anything());
  });

  it("injects AdSense script and unhides [data-ad-slot] with minHeight 250px only when valid publisherId is enabled", async () => {
    const { doc, root, head } = createFakeDocument();
    const districtRoot = createFakeNode("div");
    districtRoot.setAttribute("data-live-district-root", "");
    districtRoot.setAttribute("data-district-slug", "sylhet");
    districtRoot.setAttribute("data-lang", "en");

    const adSlotEl = createFakeNode("div");
    adSlotEl.setAttribute("data-ad-slot", "");
    adSlotEl.setAttribute("data-ad-slot-key", "district");
    adSlotEl.className = "hidden";

    districtRoot.appendChild(adSlotEl);
    root.appendChild(districtRoot);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        degraded: false,
        districtSlug: "sylhet",
        placements: { "stay-slot": [], "food-slot": [], "shop-slot": [], "hero-banner": [] },
        overrides: [],
        monetization: {
          adsense: {
            enabled: true,
            publisherId: "ca-pub-1234567890123456",
            density: "balanced",
            slotIds: { district: "9988776655" },
          },
          affiliates: {
            enabled: false,
            bookingAid: "",
            agodaCid: "",
            gozayaanRef: "",
            sharetripRef: "",
            shohozRef: "",
          },
          payments: {
            bkashNumber: "",
            bkashType: "personal",
            nagadNumber: "",
            nagadType: "personal",
            sslcommerzEnabled: false,
            sslcommerzSandbox: true,
          },
          seasonalSpotlight: { month: 1, featuredDistrictSlugs: [], autoRotate: true },
        },
      }),
    });

    await hydrateLiveDistrictPlacements({
      doc,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sendBeaconImpl: vi.fn(),
    });

    expect(adSlotEl.classList.contains("hidden")).toBe(false);
    expect(adSlotEl.style.minHeight).toBe("250px");
    const script = head.querySelector('script[src*="pagead2.googlesyndication.com"]');
    expect(script).not.toBeNull();
    expect(script?.src).toContain("ca-pub-1234567890123456");
  });

  it("initializes district-inline AdSense <ins> with slotId and pushes {} to window.adsbygoogle", async () => {
    const fakeWindow: { adsbygoogle?: unknown[] } = {};
    vi.stubGlobal("window", fakeWindow);
    try {
      const { doc, root } = createFakeDocument();
      const districtRoot = createFakeNode("div");
      districtRoot.setAttribute("data-live-district-root", "");
      districtRoot.setAttribute("data-district-slug", "sylhet");
      districtRoot.setAttribute("data-lang", "en");

      const adSlotEl = createFakeNode("div");
      adSlotEl.setAttribute("data-ad-slot", "");
      adSlotEl.setAttribute("data-ad-slot-key", "district-inline");
      adSlotEl.className = "hidden";

      districtRoot.appendChild(adSlotEl);
      root.appendChild(districtRoot);

      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          degraded: false,
          districtSlug: "sylhet",
          placements: { "stay-slot": [], "food-slot": [], "shop-slot": [], "hero-banner": [] },
          overrides: [],
          monetization: {
            adsense: {
              enabled: true,
              publisherId: "ca-pub-1234567890123456",
              density: "balanced",
              slotIds: { "district-inline": "1122334455" },
            },
            affiliates: {
              enabled: false,
              bookingAid: "",
              agodaCid: "",
              gozayaanRef: "",
              sharetripRef: "",
              shohozRef: "",
            },
            payments: {
              bkashNumber: "",
              bkashType: "personal",
              nagadNumber: "",
              nagadType: "personal",
              sslcommerzEnabled: false,
              sslcommerzSandbox: true,
            },
            seasonalSpotlight: { month: 1, featuredDistrictSlugs: [], autoRotate: true },
          },
        }),
      });

      await hydrateLiveDistrictPlacements({
        doc,
        fetchImpl: fetchMock as unknown as typeof fetch,
        sendBeaconImpl: vi.fn(),
      });

      const ins = adSlotEl.querySelector("ins");
      expect(ins).not.toBeNull();
      expect(ins?.getAttribute("data-ad-slot")).toBe("1122334455");
      expect(fakeWindow.adsbygoogle).toEqual([{}]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
