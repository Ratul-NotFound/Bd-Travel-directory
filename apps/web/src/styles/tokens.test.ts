import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const TOKENS_CSS_PATH = fileURLToPath(new URL("./tokens.css", import.meta.url));
const GLOBAL_CSS_PATH = fileURLToPath(new URL("./global.css", import.meta.url));

const REQUIRED_TOKENS = [
  "--bg-app",
  "--bg-card",
  "--text-primary",
  "--text-secondary",
  "--accent-river",
  "--accent-paddy",
  "--accent-terracotta",
  "--accent-brass",
  "--border-subtle",
] as const;

function extractBlock(css: string, selectorPattern: RegExp): string {
  const match = css.match(selectorPattern);
  expect(match, `Expected CSS block matching ${selectorPattern}`).not.toBeNull();
  return match?.[1] ?? "";
}

function parseCustomProperties(block: string): Map<string, string> {
  const props = new Map<string, string>();
  const propRegex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  for (const match of block.matchAll(propRegex)) {
    const name = match[1];
    const value = match[2]?.trim();
    if (name && value) {
      props.set(name, value);
    }
  }
  return props;
}

describe("Delta Editorial design tokens and global styles", () => {
  it("defines all required semantic tokens in both :root light and dark theme blocks", async () => {
    const tokensCss = await readFile(TOKENS_CSS_PATH, "utf8");

    const lightBlock = extractBlock(tokensCss, /:root\s*\{([\s\S]*?)\}/);
    const darkBlock = extractBlock(tokensCss, /\[data-theme="dark"\]\s*\{([\s\S]*?)\}/);

    const lightTokens = parseCustomProperties(lightBlock);
    const darkTokens = parseCustomProperties(darkBlock);

    for (const token of REQUIRED_TOKENS) {
      const lightVal = lightTokens.get(token);
      const darkVal = darkTokens.get(token);

      expect(lightVal, `Missing light token ${token}`).toBeDefined();
      expect(lightVal, `Light token ${token} must use hsl()`).toMatch(/^hsl\(/i);

      expect(darkVal, `Missing dark token ${token}`).toBeDefined();
      expect(darkVal, `Dark token ${token} must use hsl()`).toMatch(/^hsl\(/i);
    }

    expect(lightTokens.get("--bg-app")).not.toBe(darkTokens.get("--bg-app"));
    expect(lightTokens.get("--bg-card")).not.toBe(darkTokens.get("--bg-card"));
    expect(lightTokens.get("--text-primary")).not.toBe(darkTokens.get("--text-primary"));
    expect(lightTokens.get("--text-secondary")).not.toBe(darkTokens.get("--text-secondary"));
  });

  it("enforces reduced-motion, reduced-transparency, and >= 44px touch target utility", async () => {
    const globalCss = await readFile(GLOBAL_CSS_PATH, "utf8");

    expect(globalCss).toMatch(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
    expect(globalCss).toMatch(/animation-duration\s*:\s*0\.01ms\s*!important/);
    expect(globalCss).toMatch(/transition-duration\s*:\s*0\.01ms\s*!important/);
    expect(globalCss).toMatch(/@media\s*\(\s*prefers-reduced-transparency\s*:\s*reduce\s*\)/);
    expect(globalCss).toMatch(/backdrop-filter\s*:\s*none/);

    const touchTargetBlock = extractBlock(globalCss, /\.touch-target\s*\{([\s\S]*?)\}/);
    const minWidthMatch = touchTargetBlock.match(/min-width\s*:\s*([0-9.]+)(px|rem)/i);
    const minHeightMatch = touchTargetBlock.match(/min-height\s*:\s*([0-9.]+)(px|rem)/i);

    const toPx = (match: RegExpMatchArray | null): number => {
      if (!match?.[1] || !match[2]) return 0;
      const numeric = Number.parseFloat(match[1]);
      return match[2].toLowerCase() === "rem" ? numeric * 16 : numeric;
    };

    expect(toPx(minWidthMatch)).toBeGreaterThanOrEqual(44);
    expect(toPx(minHeightMatch)).toBeGreaterThanOrEqual(44);
  });

  it("defines compositor-only reveal transitions and grid accordion utility without reflow animations", async () => {
    const globalCss = await readFile(GLOBAL_CSS_PATH, "utf8");

    const revealBlock = extractBlock(globalCss, /\.reveal\s*\{([\s\S]*?)\}/);
    expect(revealBlock).toMatch(/opacity\s*:\s*0/);
    expect(revealBlock).toMatch(/transform\s*:/);
    expect(revealBlock).toMatch(/transition\s*:[^;]*transform/i);
    expect(revealBlock).toMatch(/transition\s*:[^;]*opacity/i);

    expect(globalCss).toMatch(/\.reveal\.is-visible\s*\{/);
    expect(globalCss).toMatch(/grid-template-rows\s*:\s*0fr/);
    expect(globalCss).toMatch(/grid-template-rows\s*:\s*1fr/);

    expect(globalCss).not.toMatch(/transition\s*:[^;]*\b(?:max-height|height|width|top|left)\b/i);
  });

  it("keeps .interactive-lift compositor-only and preserves .reveal opacity/transform timing when combined", async () => {
    const globalCss = await readFile(GLOBAL_CSS_PATH, "utf8");

    const liftBlock = extractBlock(globalCss, /\.interactive-lift\s*\{([\s\S]*?)\}/);
    expect(liftBlock).toMatch(/transition\s*:[^;]*transform/i);
    expect(liftBlock).not.toMatch(/box-shadow|border-color|background-color/i);

    const combinedBlock = extractBlock(globalCss, /\.reveal\.interactive-lift\s*\{([\s\S]*?)\}/);
    expect(combinedBlock).toMatch(/transform\s+var\(--duration-slow\)\s+var\(--ease-editorial\)/i);
    expect(combinedBlock).toMatch(/opacity\s+var\(--duration-slow\)\s+var\(--ease-editorial\)/i);

    const combinedHoverBlock = extractBlock(
      globalCss,
      /\.reveal\.interactive-lift:hover\s*,\s*\.reveal\.interactive-lift:active\s*\{([\s\S]*?)\}/,
    );
    expect(combinedHoverBlock).toMatch(
      /transform\s+var\(--duration-fast\)\s+var\(--ease-snappy\)/i,
    );
    expect(combinedHoverBlock).toMatch(
      /opacity\s+var\(--duration-slow\)\s+var\(--ease-editorial\)/i,
    );
  });

  it("hides collapsed .accordion-panel content from assistive tech and reveals it when open", async () => {
    const globalCss = await readFile(GLOBAL_CSS_PATH, "utf8");

    const closedBlock = extractBlock(
      globalCss,
      /\.accordion-panel\[data-open="false"\]\s*\{([\s\S]*?)\}/,
    );
    expect(closedBlock).toMatch(/visibility\s*:\s*hidden/i);

    const openBlock = extractBlock(
      globalCss,
      /\.accordion-panel\[data-open="true"\]\s*\{([\s\S]*?)\}/,
    );
    expect(openBlock).toMatch(/visibility\s*:\s*visible/i);
  });

  it("enforces [hidden] { display: none !important; } outside @layer so utilities never override it", async () => {
    const globalCss = await readFile(GLOBAL_CSS_PATH, "utf8");

    const hiddenBlock = extractBlock(globalCss, /\[hidden\]\s*\{([\s\S]*?)\}/);
    expect(hiddenBlock).toMatch(/display\s*:\s*none\s*!important/i);

    const hiddenIndex = globalCss.search(/\[hidden\]\s*\{/);
    const utilitiesIndex = globalCss.indexOf("@tailwind utilities;");
    expect(utilitiesIndex).toBeGreaterThanOrEqual(0);
    expect(hiddenIndex).toBeGreaterThan(utilitiesIndex);
  });
});
