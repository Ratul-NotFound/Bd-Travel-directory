/**
 * Lightweight GPU-composited spring physics engine for 64 Places.
 * Handles morphing cursor follower, magnetic buttons, and FLIP grid filtering.
 * Runs exclusively on fine-pointer desktops when reduced motion is not requested.
 */

export function canUsePointerMotion(): boolean {
  if (typeof window === "undefined") return false;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return finePointer && !reduceMotion;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function initMorphingCursor(): void {
  if (!canUsePointerMotion()) return;
  const ring = document.querySelector<HTMLElement>("[data-cursor-ring]");
  if (!ring || ring.dataset.bound === "true") return;
  ring.dataset.bound = "true";

  const labelEl = ring.querySelector<HTMLElement>("[data-cursor-label]");
  const isBangla = document.documentElement.lang === "bn";
  const labels: Record<string, string> = {
    explore: isBangla ? "দেখুন ↗" : "Explore ↗",
    drag: isBangla ? "টানুন ↔" : "Drag ↔",
  };

  let targetX = -100;
  let targetY = -100;
  let curX = -100;
  let curY = -100;
  let rafId = 0;
  let visible = false;

  const tick = () => {
    const dx = targetX - curX;
    const dy = targetY - curY;
    curX += dx * 0.22;
    curY += dy * 0.22;
    ring.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;

    if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      curX = targetX;
      curY = targetY;
      ring.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;
      rafId = 0;
    }
  };

  const setMode = (mode: string | null) => {
    const nextMode = mode ?? "default";
    if (ring.dataset.mode === nextMode) return;
    ring.dataset.mode = nextMode;
    if (labelEl) {
      labelEl.textContent = labels[nextMode] ?? "";
    }
  };

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse") return;
      if (!visible) {
        visible = true;
        curX = event.clientX;
        curY = event.clientY;
        ring.dataset.visible = "true";
      }
      targetX = event.clientX;
      targetY = event.clientY;

      const hit =
        event.target instanceof Element ? event.target.closest<HTMLElement>("[data-cursor]") : null;
      setMode(hit?.dataset.cursor ?? "default");

      if (!rafId) rafId = window.requestAnimationFrame(tick);
    },
    { passive: true },
  );

  document.addEventListener("pointerleave", () => {
    visible = false;
    ring.dataset.visible = "false";
    setMode("default");
  });
}

export function initMagneticElements(root: ParentNode = document): void {
  if (!canUsePointerMotion()) return;
  const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-magnetic]"));

  for (const el of targets) {
    if (el.dataset.magneticBound === "true") continue;
    el.dataset.magneticBound = "true";

    const strength = Number.parseFloat(el.dataset.magneticStrength ?? "0.28") || 0.28;
    const inner = el.querySelector<HTMLElement>("[data-magnetic-inner]");

    let curX = 0;
    let curY = 0;
    let targetX = 0;
    let targetY = 0;
    let rafId = 0;

    const tick = () => {
      const dx = targetX - curX;
      const dy = targetY - curY;
      curX += dx * 0.24;
      curY += dy * 0.24;

      el.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
      if (inner) {
        inner.style.transform = `translate3d(${(curX * 0.45).toFixed(2)}px, ${(curY * 0.45).toFixed(2)}px, 0)`;
      }

      if (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        curX = targetX;
        curY = targetY;
        if (targetX === 0 && targetY === 0) {
          el.style.transform = "";
          if (inner) inner.style.transform = "";
        } else {
          el.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
          if (inner) {
            inner.style.transform = `translate3d(${(curX * 0.45).toFixed(2)}px, ${(curY * 0.45).toFixed(2)}px, 0)`;
          }
        }
        rafId = 0;
      }
    };

    el.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = el.getBoundingClientRect();
      const rawX = (event.clientX - (rect.left + rect.width / 2)) * strength;
      const rawY = (event.clientY - (rect.top + rect.height / 2)) * strength;
      targetX = Math.max(-9, Math.min(9, rawX));
      targetY = Math.max(-7, Math.min(7, rawY));
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    });

    el.addEventListener("pointerleave", () => {
      targetX = 0;
      targetY = 0;
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    });
  }
}

export function flipAnimateFilter(items: HTMLElement[], mutateVisibility: () => void): void {
  if (prefersReducedMotion()) {
    mutateVisibility();
    return;
  }

  const beforeRects = new Map<HTMLElement, DOMRect>();
  for (const el of items) {
    if (!el.hidden) {
      beforeRects.set(el, el.getBoundingClientRect());
    }
  }

  mutateVisibility();

  const animations: Array<{ el: HTMLElement; dx: number; dy: number; isEntering: boolean }> = [];
  for (const el of items) {
    if (el.hidden) continue;
    const prev = beforeRects.get(el);
    const next = el.getBoundingClientRect();
    if (prev) {
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        animations.push({ el, dx, dy, isEntering: false });
      }
    } else {
      animations.push({ el, dx: 0, dy: 18, isEntering: true });
    }
  }

  for (const { el, dx, dy, isEntering } of animations) {
    el.style.transition = "none";
    el.style.transform = isEntering
      ? "translate3d(0, 18px, 0) scale(0.95)"
      : `translate3d(${dx}px, ${dy}px, 0)`;
    if (isEntering) {
      el.style.opacity = "0";
    }
  }

  if (animations.length === 0) return;

  // Flush layout once before releasing into spring transition
  void document.body.offsetWidth;

  window.requestAnimationFrame(() => {
    for (const { el } of animations) {
      el.style.transition =
        "transform 420ms cubic-bezier(0.16, 1, 0.3, 1), opacity 320ms cubic-bezier(0.16, 1, 0.3, 1)";
      el.style.transform = "";
      el.style.opacity = "";
    }
  });
}
