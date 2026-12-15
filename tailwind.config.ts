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
      borderRadius: {
        none: "0", sm: "6px", DEFAULT: "10px", md: "8px", lg: "10px",
        xl: "12px", "2xl": "14px", "3xl": "14px", full: "999px",
      },
      // Flat design: no box-shadow utilities defined or used;
      // globals.css also forces box-shadow:none as a safety net.
      // Only fade + drawer remain (desktop; killed on phones in
      // globals.css). Page/pop/float animations removed round 2 —
      // transform/opacity layers ghosted on low-end Android.
      keyframes: {
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        drawerIn: {
          from: { transform: "translateX(-103%)" },
          to: { transform: "translateX(0)" },
        },
      },
      animation: {
        fade: "fadeIn .25s ease both",
        drawer: "drawerIn .34s cubic-bezier(.22,1,.36,1) both",
      },
    },
  },
  plugins: [],
} satisfies Config;
