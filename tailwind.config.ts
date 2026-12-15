import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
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
      // Hard offset shadows (print-like) instead of soft blurred glows.
      boxShadow: {
        card: "4px 4px 0 rgba(0,0,0,.45)",
        glow: "5px 5px 0 rgba(194,50,12,.55)",
        lift: "7px 7px 0 rgba(0,0,0,.55)",
        inset: "inset 0 1px 0 rgba(255,255,255,.05)",
      },
      keyframes: {
        // NOTE: no transform here. A retained transform (animation fill
        // "both") makes the wrapper a containing block for fixed
        // descendants, collapsing the full-screen auth shell to a
        // zero-height strip — login/signup rendered invisibly.
        pageIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        fadeIn: { from: { opacity: "0" }, to: { opacity: "1" } },
        drawerIn: {
          from: { transform: "translateX(-103%)" },
          to: { transform: "translateX(0)" },
        },
        popIn: {
          from: { opacity: "0", transform: "translateY(8px) scale(.985)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        floaty: {
          "0%,100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
      },
      animation: {
        page: "pageIn .45s cubic-bezier(.22,1,.36,1) both",
        fade: "fadeIn .25s ease both",
        drawer: "drawerIn .34s cubic-bezier(.22,1,.36,1) both",
        pop: "popIn .4s cubic-bezier(.22,1,.36,1) both",
        floaty: "floaty 5s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
