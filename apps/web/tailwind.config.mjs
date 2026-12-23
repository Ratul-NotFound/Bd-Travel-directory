/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        app: "var(--bg-app)",
        card: "var(--bg-card)",
        "card-hover": "var(--bg-card-hover)",
        "surface-muted": "var(--bg-surface-muted)",
        ink: "var(--text-primary)",
        "ink-secondary": "var(--text-secondary)",
        "ink-muted": "var(--text-muted)",
        "on-accent": "var(--text-on-accent)",
        river: "var(--accent-river)",
        "river-hover": "var(--accent-river-hover)",
        "river-soft": "var(--accent-river-soft)",
        paddy: "var(--accent-paddy)",
        "paddy-soft": "var(--accent-paddy-soft)",
        terracotta: "var(--accent-terracotta)",
        "terracotta-soft": "var(--accent-terracotta-soft)",
        brass: "var(--accent-brass)",
        "brass-fill": "var(--accent-brass-fill)",
        "brass-soft": "var(--accent-brass-soft)",
        "border-subtle": "var(--border-subtle)",
        "border-strong": "var(--border-strong)",
        "focus-ring": "var(--focus-ring)",
      },
      fontFamily: {
        display: "var(--font-display)",
        sans: "var(--font-sans)",
        bangla: "var(--font-bangla)",
        mono: "var(--font-mono)",
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        "card-hover": "var(--shadow-card-hover)",
      },
      transitionTimingFunction: {
        editorial: "var(--ease-editorial)",
        snappy: "var(--ease-snappy)",
      },
    },
  },
  plugins: [],
};
