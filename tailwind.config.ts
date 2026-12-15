import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  // Lively restore: gradients/shadows/animations are back. Only
  // backdrop blur stays blocklisted — blurring scrolling content
  // under sticky chrome was a proven Chrome Android ghosting
  // culprit and must never return.
  blocklist: ["backdrop-filter", "blur", "filter"],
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
      // Lively restore: generous radius again (cards 16-24px).
      borderRadius: {
        none: "0", sm: "6px", DEFAULT: "10px", md: "10px", lg: "12px",
        xl: "16px", "2xl": "20px", "3xl": "24px", full: "999px",
      },
      // Moderate soft shadows (not the old hard offset everywhere).
      boxShadow: {
        card: "0 10px 30px -12px rgba(0,0,0,.65)",
        lift: "0 18px 40px -14px rgba(0,0,0,.75)",
        flame: "0 10px 26px -10px rgba(249,93,22,.55)",
        pop: "0 16px 44px -16px rgba(0,0,0,.8)",
      },
      keyframes: {
        fadeUp: { from: { opacity: "0", transform: "translateY(10px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        popIn: { from: { opacity: "0", transform: "scale(.96)" }, to: { opacity: "1", transform: "scale(1)" } },
        drawerIn: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(0)" } },
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
      },
      animation: {
        rise: "fadeUp .45s cubic-bezier(.22,.8,.32,1) both",
        pop: "popIn .28s cubic-bezier(.22,.8,.32,1) both",
        drawer: "drawerIn .26s cubic-bezier(.22,.8,.32,1) both",
        fade: "fadeIn .22s ease both",
      },
    },
  },
  plugins: [],
} satisfies Config;
