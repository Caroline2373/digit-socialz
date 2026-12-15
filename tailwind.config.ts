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
        "line-strong": "#3D332E",
        cream: "#F7F2EE",
        muted: "#B8ABA3",
        faint: "#8D7F77", // large text / labels only
        accent: "#F97316",
        "accent-strong": "#EA580C",
        "on-accent": "#1A0E04",
        success: "#34D399",
        "on-success": "#06251B",
        error: "#F87171",
        pending: "#F5B544", // status only, never a highlight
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
      // Cards 20px, buttons/inputs 14px, pills full.
      borderRadius: {
        none: "0", sm: "10px", DEFAULT: "14px", md: "14px", lg: "14px",
        xl: "20px", "2xl": "20px", "3xl": "20px", full: "999px",
      },
      // Small, soft, neutral shadows only — no coloured glow.
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,.35)",
        lift: "0 2px 8px rgba(0,0,0,.38)",
        pop: "0 4px 16px rgba(0,0,0,.42)",
        flame: "0 1px 2px rgba(0,0,0,.35)",
        ring: "0 0 0 3px rgba(249,115,22,.28)",
      },
    },
  },
  plugins: [],
} satisfies Config;
