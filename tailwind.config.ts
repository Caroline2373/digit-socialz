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
        base: "#0B0908",
        surface: "#161211",
        raised: "#1E1917",
        line: "#2A2320",
        cream: "#F7F2EE",
        muted: "#B8ABA3",
        faint: "#8D7F77", // large text / labels only
        accent: "#F97316",
        "accent-strong": "#EA580C",
        "on-accent": "#1A0E04",
        gold: "#F5B544", // rare highlight only
        success: "#34D399",
        error: "#F87171",
        pending: "#F5B544",
        ink: "#0B0908",
        coal: "#161211",
        panel: "#161211",
        panel2: "#1E1917",
        flame: {
          50: "#FFF4ED", 100: "#FFE6D5", 200: "#FED7AA", 300: "#FDBA74",
          400: "#FB923C", 500: "#F97316", 600: "#EA580C", 700: "#C2410C",
        },
      },
      fontFamily: {
        sans: ["var(--font-body)", "Inter", "ui-sans-system", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Noto Sans", "sans-serif"],
        display: ["var(--font-display)", "Plus Jakarta Sans", "var(--font-body)", "Inter", "sans-serif"],
      },
      // Cards 16px, buttons/inputs 12px, pills full.
      borderRadius: {
        none: "0", sm: "8px", DEFAULT: "12px", md: "12px", lg: "12px",
        xl: "16px", "2xl": "16px", "3xl": "20px", full: "999px",
      },
      // Small, soft, neutral shadows only — no coloured glow.
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,.35)",
        lift: "0 4px 14px rgba(0,0,0,.38)",
        pop: "0 8px 24px rgba(0,0,0,.42)",
        flame: "0 1px 2px rgba(0,0,0,.35)",
        ring: "0 0 0 3px rgba(249,115,22,.28)",
      },
      keyframes: {
        fadeUp: { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        popIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        drawerIn: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(0)" } },
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        rise: "fadeUp .3s ease-out both",
        pop: "popIn .18s ease-out both",
        drawer: "drawerIn .22s ease-out both",
        fade: "fadeIn .15s ease-out both",
      },
    },
  },
  plugins: [],
} satisfies Config;
