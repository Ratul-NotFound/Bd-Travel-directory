import type { BoostSlot, SupportedLocale } from "@64places/config";
import type {
  PublicDistrictOverride,
  PublicPlacedPartner,
  PublicPlacementsResponse,
} from "@64places/schema";

const ADSENSE_PUB_RE = /^ca-pub-\d{16}$/;
const TEL_PATH_RE = /^[+\d\s().-]{3,32}$/;
const PLACEMENTS_TIMEOUT_MS = 3000;

export interface LiveCardOptions {
  doc?: Document;
  onTrack?: (campaignId: string, kind: "impression" | "click") => void;
}

export interface HydrateOptions {
  doc?: Document;
  fetchImpl?: typeof fetch;
  sendBeaconImpl?: (url: string, data: BodyInit) => boolean;
}

/**
 * Allows strictly `https:` (with valid hostname) or `tel:` contact links; rejects `javascript:`, `data:`, and `http:`.
 */
export function sanitizeExternalUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  // eslint-disable-next-line no-control-regex
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" && parsed.hostname.length > 0) {
      return trimmed;
    }
    if (parsed.protocol === "tel:" && TEL_PATH_RE.test(parsed.pathname.trim())) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function pick(text: { en: string; bn: string }, lang: SupportedLocale): string {
  return lang === "bn" ? text.bn || text.en : text.en || text.bn;
}

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function addSafeLink(
  doc: Document,
  parent: HTMLElement,
  rawHref: string | null | undefined,
  label: string,
  className: string,
  external: boolean,
  onClick?: () => void,
): void {
  const safeHref = sanitizeExternalUrl(rawHref);
  if (!safeHref) return;
  const link = el(doc, "a", className, label);
  link.setAttribute("href", safeHref);
  link.setAttribute("rel", "sponsored noopener noreferrer");
  if (external) link.setAttribute("target", "_blank");
  if (onClick) link.addEventListener("click", onClick);
  parent.appendChild(link);
}

function resolveDoc(doc?: Document): Document {
  const resolved = doc ?? (typeof document !== "undefined" ? document : undefined);
  if (!resolved) throw new Error("Document instance is required");
  return resolved;
}

/**
 * Builds a Delta Editorial Featured Partner card strictly via `createElement` and `textContent` (zero `innerHTML`).
 */
export function buildFeaturedPartnerCard(
  partner: PublicPlacedPartner,
  lang: SupportedLocale,
  options: LiveCardOptions = {},
): HTMLElement {
  const doc = resolveDoc(options.doc);
  const isBn = lang === "bn";
  const trackClick = () => options.onTrack?.(partner.campaignId, "click");

  const card = el(
    doc,
    "aside",
    "flex flex-col gap-3 rounded-lg border border-brass bg-card p-5 text-ink shadow-card",
  );
  card.setAttribute("aria-label", isBn ? "প্রচারিত অংশীদার" : "Featured Partner");

  const header = el(doc, "div", "flex flex-wrap items-center justify-between gap-2");
  const badgeLabel =
    pick(partner.disclosure, lang).trim() || (isBn ? "প্রচারিত অংশীদার" : "Featured Partner");
  const badge = el(
    doc,
    "span",
    "inline-flex items-center rounded-sm border border-brass bg-brass-soft px-2.5 py-1 text-xs font-bold text-brass leading-none",
    badgeLabel,
  );
  badge.setAttribute("role", "note");
  header.appendChild(badge);
  header.appendChild(el(doc, "span", "text-xs font-semibold text-river", partner.priceRangeBdt));

  const safeImageUrl = sanitizeExternalUrl(partner.imageUrl);
  const titleEl = el(doc, "h3", "m-0 text-lg font-bold text-ink", pick(partner.name, lang));
  if (safeImageUrl) {
    const topRow = el(doc, "div", "flex items-start gap-3");
    const img = el(
      doc,
      "img",
      "h-14 w-14 shrink-0 rounded-lg object-cover border border-border-subtle",
    );
    img.setAttribute("src", safeImageUrl);
    img.setAttribute("width", "56");
    img.setAttribute("height", "56");
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    img.setAttribute("alt", "");
    img.addEventListener("error", () => {
      img.hidden = true;
      img.classList.add("hidden");
    });
    const textCol = el(doc, "div", "flex min-w-0 flex-1 flex-col gap-1.5");
    textCol.appendChild(header);
    textCol.appendChild(titleEl);
    topRow.appendChild(img);
    topRow.appendChild(textCol);
    card.appendChild(topRow);
  } else {
    card.appendChild(header);
    card.appendChild(titleEl);
  }

  card.appendChild(el(doc, "p", "m-0 text-sm text-ink-secondary", pick(partner.tagline, lang)));
  card.appendChild(el(doc, "p", "m-0 text-xs text-ink-muted", pick(partner.address, lang)));

  const actions = el(doc, "div", "flex flex-wrap items-center gap-2 pt-1");
  const primaryCls =
    "touch-target rounded-md border border-brass bg-brass-soft px-3.5 py-2 text-xs font-bold text-ink no-underline hover:bg-card-hover";
  const secondaryCls =
    "touch-target rounded-md border border-border-subtle bg-surface-muted px-3 py-2 text-xs font-semibold text-ink no-underline hover:border-border-strong";

  addSafeLink(
    doc,
    actions,
    partner.websiteUrl,
    isBn ? "ওয়েবসাইট দেখুন" : "Visit Website",
    primaryCls,
    true,
    trackClick,
  );
  addSafeLink(
    doc,
    actions,
    partner.mapsUrl,
    isBn ? "গুগল ম্যাপস" : "Google Maps",
    secondaryCls,
    true,
    trackClick,
  );

  if (partner.whatsapp) {
    const waRaw = partner.whatsapp.trim();
    const waHref = waRaw.startsWith("https://")
      ? waRaw
      : waRaw.replace(/[^\d]/g, "").length >= 7
        ? `https://wa.me/${waRaw.replace(/[^\d]/g, "")}`
        : null;
    addSafeLink(
      doc,
      actions,
      waHref,
      isBn ? "হোয়াটসঅ্যাপ" : "WhatsApp",
      secondaryCls,
      true,
      trackClick,
    );
  }

  const telHref = partner.phone.trim().startsWith("tel:")
    ? partner.phone.trim()
    : `tel:${partner.phone.trim()}`;
  addSafeLink(doc, actions, telHref, isBn ? "কল করুন" : "Call", secondaryCls, false, trackClick);

  if (actions.children.length > 0) {
    card.appendChild(actions);
  }

  return card;
}

const SEVERITY_CLASSES: Record<PublicDistrictOverride["severity"], string> = {
  info: "rounded-lg border border-river bg-river-soft p-4 text-ink",
  warning: "rounded-lg border border-brass bg-brass-soft p-4 text-ink",
  critical: "rounded-lg border border-terracotta bg-terracotta-soft p-4 text-ink",
};

/**
 * Builds a live district notice banner safely using `createElement` and `textContent`.
 */
export function buildDistrictOverrideBanner(
  override: PublicDistrictOverride,
  lang: SupportedLocale,
  doc?: Document,
): HTMLElement {
  const resolvedDoc = resolveDoc(doc);
  const banner = el(resolvedDoc, "div", SEVERITY_CLASSES[override.severity]);
  banner.setAttribute("role", override.severity === "critical" ? "alert" : "status");
  banner.appendChild(
    el(resolvedDoc, "p", "m-0 text-sm font-bold text-ink", pick(override.title, lang)),
  );
  banner.appendChild(
    el(resolvedDoc, "p", "m-0 mt-1 text-sm text-ink-secondary", pick(override.body, lang)),
  );
  return banner;
}

function unhideFlex(node: HTMLElement): void {
  node.classList.remove("hidden");
  if (!node.classList.contains("flex")) node.classList.add("flex");
  node.hidden = false;
}

function renderAffiliateLinks(
  doc: Document,
  slug: string,
  lang: SupportedLocale,
  affiliates: PublicPlacementsResponse["monetization"]["affiliates"],
): void {
  if (!affiliates.enabled) return;
  const targets = doc.querySelectorAll<HTMLElement>("[data-affiliate-slot]");
  if (targets.length === 0) return;

  const isBn = lang === "bn";
  const entries: Array<{ label: string; url: string }> = [];
  if (affiliates.bookingAid) {
    entries.push({
      label: "Booking.com",
      url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(slug)}&aid=${encodeURIComponent(affiliates.bookingAid)}`,
    });
  }
  if (affiliates.agodaCid) {
    entries.push({
      label: "Agoda",
      url: `https://www.agoda.com/search?city=${encodeURIComponent(slug)}&cid=${encodeURIComponent(affiliates.agodaCid)}`,
    });
  }
  if (affiliates.gozayaanRef) {
    entries.push({
      label: "GoZayaan",
      url: `https://www.gozayaan.com/?ref=${encodeURIComponent(affiliates.gozayaanRef)}`,
    });
  }
  if (affiliates.sharetripRef) {
    entries.push({
      label: "ShareTrip",
      url: `https://sharetrip.net/?ref=${encodeURIComponent(affiliates.sharetripRef)}`,
    });
  }
  if (affiliates.shohozRef) {
    entries.push({
      label: "Shohoz",
      url: `https://www.shohoz.com/?ref=${encodeURIComponent(affiliates.shohozRef)}`,
    });
  }

  const valid = entries
    .map((item) => ({ label: item.label, url: sanitizeExternalUrl(item.url) }))
    .filter((item): item is { label: string; url: string } => item.url !== null);
  if (valid.length === 0) return;

  targets.forEach((container) => {
    const box = el(
      doc,
      "div",
      "flex flex-wrap items-center gap-2 rounded-lg border border-border-subtle bg-surface-muted p-4",
    );
    box.appendChild(
      el(
        doc,
        "span",
        "mr-2 text-xs font-bold text-ink-muted",
        isBn ? "অনুমোদিত বুকিং পার্টনার:" : "Partner booking links:",
      ),
    );
    for (const item of valid) {
      addSafeLink(
        doc,
        box,
        item.url,
        item.label,
        "touch-target rounded-md border border-border-subtle bg-card px-3 py-1.5 text-xs font-semibold text-river no-underline hover:border-river",
        true,
      );
    }
    container.appendChild(box);
    unhideFlex(container);
  });
}

function injectAdSenseSlots(
  doc: Document,
  adsense: PublicPlacementsResponse["monetization"]["adsense"],
): void {
  if (!adsense.enabled || !ADSENSE_PUB_RE.test(adsense.publisherId)) return;
  const slots = doc.querySelectorAll<HTMLElement>("[data-ad-slot]");
  if (slots.length === 0) return;

  slots.forEach((slotEl) => {
    slotEl.classList.remove("hidden");
    slotEl.hidden = false;
    slotEl.style.minHeight = "250px";

    const ins = doc.createElement("ins");
    ins.className = "adsbygoogle";
    ins.style.display = "block";
    ins.style.minHeight = "250px";
    ins.setAttribute("data-ad-client", adsense.publisherId);
    const key = slotEl.dataset.adSlotKey ?? "district-inline";
    const slotId = adsense.slotIds[key];
    if (slotId) ins.setAttribute("data-ad-slot", slotId);
    ins.setAttribute("data-ad-format", "auto");
    ins.setAttribute("data-full-width-responsive", "true");
    slotEl.appendChild(ins);
    try {
      const q = (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle ?? [];
      (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle = q;
      q.push({});
    } catch {
      // Ignore AdSense initialization errors if blocked by client extensions.
    }
  });

  if (!doc.querySelector('script[src*="pagead2.googlesyndication.com"]')) {
    const script = doc.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adsense.publisherId)}`;
    doc.head.appendChild(script);
  }
}

/**
 * Hydrates live partner boosts, district notices, contextual affiliate links, and gated AdSense slots.
 */
export async function hydrateLiveDistrictPlacements(options: HydrateOptions = {}): Promise<void> {
  const doc = resolveDoc(options.doc);
  const root = doc.querySelector<HTMLElement>("[data-live-district-root]");
  if (!root) return;

  const slug = root.dataset.districtSlug?.trim();
  const lang: SupportedLocale = root.dataset.lang === "bn" ? "bn" : "en";
  const fetchFn = options.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);
  if (!slug || !fetchFn) return;

  const sendTrack = (campaignId: string, kind: "impression" | "click"): void => {
    const payload = JSON.stringify({ campaignId, kind });
    const body: BodyInit =
      typeof Blob !== "undefined" ? new Blob([payload], { type: "application/json" }) : payload;
    const beacon =
      options.sendBeaconImpl ??
      (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
        ? navigator.sendBeacon.bind(navigator)
        : undefined);
    if (beacon?.("/api/v1/track", body)) return;
    void fetchFn("/api/v1/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PLACEMENTS_TIMEOUT_MS);

  try {
    const res = await fetchFn(
      `/api/v1/placements?district=${encodeURIComponent(slug)}&lang=${lang}`,
      { signal: controller.signal, headers: { Accept: "application/json" } },
    );
    if (!res.ok) return;
    const data = (await res.json()) as Partial<PublicPlacementsResponse> | null;
    if (!data || data.ok !== true || data.degraded) return;

    if (Array.isArray(data.overrides) && data.overrides.length > 0) {
      const noticeRoot = doc.querySelector<HTMLElement>("[data-live-overrides]");
      if (noticeRoot) {
        for (const item of data.overrides) {
          noticeRoot.appendChild(buildDistrictOverrideBanner(item, lang, doc));
        }
        unhideFlex(noticeRoot);
      }
    }

    if (data.placements) {
      const slotContainers = doc.querySelectorAll<HTMLElement>("[data-live-slot]");
      slotContainers.forEach((container) => {
        const slot = container.dataset.liveSlot as BoostSlot | undefined;
        const list = slot ? data.placements?.[slot] : undefined;
        if (!list || list.length === 0) return;
        for (const partner of list) {
          container.appendChild(
            buildFeaturedPartnerCard(partner, lang, { doc, onTrack: sendTrack }),
          );
          sendTrack(partner.campaignId, "impression");
        }
        unhideFlex(container);
      });
    }

    if (data.monetization) {
      renderAffiliateLinks(doc, slug, lang, data.monetization.affiliates);
      injectAdSenseSlots(doc, data.monetization.adsense);
    }
  } catch {
    // Fail open silently to keep static editorial guide fast and zero-CLS.
  } finally {
    clearTimeout(timer);
  }
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      void hydrateLiveDistrictPlacements();
    });
  } else {
    void hydrateLiveDistrictPlacements();
  }
}
