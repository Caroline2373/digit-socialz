import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  // Words in comments/code ("filter", "shadow") otherwise make
  // Tailwind emit those utilities into the CSS even though no
  // element uses them. Block them: compiled CSS must contain zero
  // filter/backdrop/shadow rules (Chrome Android safety, round 3).
  blocklist: ["filter", "backdrop-filter", "shadow"],
  theme: {
    extend: {
      colors: {
        ink: "#080706",
        coal: "#100e0c",
        panel: "#171310",
        panel2: "#1e1915",
        flame: {
          50: "#fff4ed", 100: "#ffe6d5", 200: "#feccaa", 300: "#fda674",
          400: "#fb7c3c", 500: "#f95d16", 600: "#ea430c", 700: "#c2320c",
        },
      },
      fontFamily: {
        sans: ["var(--font-body)","DM Sans", "ui-sans-system", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["var(--font-display)","Space Grotesk", "var(--font-body)", "sans-serif"],
      },
      // Originality redesign: deliberately sharper corner system
      // (8–14px) instead of the previous soft 24–32px rounding.
      // Round 4: smaller radius scale (large-radius clipping on
      // many cards/tiles is extra Chrome Android raster work).
      borderRadius: {
        none: "0", sm: "4px", DEFAULT: "8px", md: "6px", lg: "8px",
        xl: "8px", "2xl": "10px", "3xl": "10px", full: "999px",
      },
      // Flat design: no box-shadow utilities defined or used;
      // globals.css also forces box-shadow:none as a safety net.
      // No custom animations: drawer/fade removed round 4.
      // (animate-spin is Tailwind's default, used for loaders.)
    },
  },
  plugins: [],
} satisfies Config;
