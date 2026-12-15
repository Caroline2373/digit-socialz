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
        sans: ["var(--font-inter)","Inter", "ui-sans-system", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 10px 30px rgba(0,0,0,.28)",
        glow: "0 12px 40px rgba(249,93,22,.30)",
        lift: "0 18px 44px rgba(0,0,0,.45)",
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
