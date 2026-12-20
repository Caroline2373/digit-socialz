import type { Config } from "tailwindcss";

/**
 * Digit Socialz — premium fintech design tokens (Slice A).
 * Warm near-black surfaces, one orange accent, restrained depth.
 * Chrome-safety: backdrop blur / filters stay blocklisted — blurring
 * scrolling content under sticky chrome ghosted on Chrome Android.
 * Legacy names (ink/coal/panel/flame) are aliases of the new tokens
 * so existing markup recolours without a rewrite.
 */
export default {
  content: ["./src/**/*.{ts,tsx}"],
  blocklist: ["backdrop-filter", "blur", "filter"],
  theme: {
    extend: {
      colors: {
        base: "rgb(var(--c-base) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        raised: "rgb(var(--c-raised) / <alpha-value>)",
        line: "rgb(var(--c-line) / <alpha-value>)",
        "line-strong": "rgb(var(--c-line-strong) / <alpha-value>)",
        cream: "rgb(var(--c-text) / <alpha-value>)",
        muted: "rgb(var(--c-muted) / <alpha-value>)",
        faint: "rgb(var(--c-faint) / <alpha-value>)", // large text / labels only
        accent: "rgb(var(--c-accent) / <alpha-value>)",
        "accent-strong": "rgb(var(--c-accent-strong) / <alpha-value>)",
        "on-accent": "rgb(var(--c-on-accent) / <alpha-value>)",
        success: "rgb(var(--c-success) / <alpha-value>)",
        "on-success": "rgb(var(--c-on-success) / <alpha-value>)",
        error: "rgb(var(--c-error) / <alpha-value>)",
        "on-error": "rgb(var(--c-on-error) / <alpha-value>)",
        pending: "rgb(var(--c-pending) / <alpha-value>)",
        brand: "rgb(var(--c-brand) / <alpha-value>)",
        "brand-red": "rgb(var(--c-brand-red) / <alpha-value>)",
        amber: "rgb(var(--c-amber) / <alpha-value>)",
        teal: "rgb(var(--c-teal) / <alpha-value>)",
        tile: "rgb(var(--c-tile) / <alpha-value>)",
        inverse: "rgb(var(--c-inverse) / <alpha-value>)",
        "on-inverse": "rgb(var(--c-on-inverse) / <alpha-value>)",
        overlay: "rgb(var(--c-overlay) / <alpha-value>)",
        ink: "rgb(var(--c-base) / <alpha-value>)",
        coal: "rgb(var(--c-surface) / <alpha-value>)",
        panel: "rgb(var(--c-surface) / <alpha-value>)",
        panel2: "rgb(var(--c-raised) / <alpha-value>)",
        // Legacy flame shades alias the themed accent tokens (no hard
        // hex): light shades + 500 = accent, 600/700 = accent-strong.
        flame: {
          50: "rgb(var(--c-accent) / <alpha-value>)",
          100: "rgb(var(--c-accent) / <alpha-value>)",
          200: "rgb(var(--c-accent) / <alpha-value>)",
          300: "rgb(var(--c-accent) / <alpha-value>)",
          400: "rgb(var(--c-accent) / <alpha-value>)",
          500: "rgb(var(--c-accent) / <alpha-value>)",
          600: "rgb(var(--c-accent-strong) / <alpha-value>)",
          700: "rgb(var(--c-accent-strong) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-body)", "Inter", "ui-sans-system", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Noto Sans", "sans-serif"],
        display: ["var(--font-display)", "Plus Jakarta Sans", "var(--font-body)", "Inter", "sans-serif"],
      },
      // Hard-rules radius scale: 8 small, 12 buttons/inputs,
      // 16 cards, 24 sheets. Full only for avatars/badges/dots.
      borderRadius: {
        none: "0", sm: "8px", DEFAULT: "12px", md: "12px", lg: "12px",
        xl: "16px", "2xl": "16px", "3xl": "24px", full: "999px",
      },
      // Hard-rules type scale: 12/14/16/20/24/32 only.
      fontSize: {
        xs: ["12px", "16px"], sm: ["14px", "20px"], base: ["16px", "24px"],
        lg: ["20px", "28px"], xl: ["20px", "28px"], "2xl": ["24px", "32px"],
        "3xl": ["32px", "36px"], "4xl": ["32px", "36px"], "5xl": ["32px", "36px"],
        "6xl": ["32px", "36px"],
      },
      // Small, soft, neutral shadows only — no coloured glow.
      boxShadow: {
        card: "var(--shadow-card)",
        lift: "var(--shadow-lift)",
        pop: "var(--shadow-pop)",
        flame: "var(--shadow-card)",
        ring: "0 0 0 3px rgb(var(--c-accent) / 1)",
      },
    },
  },
  plugins: [],
} satisfies Config;
