import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { ink: "#18181b", paper: "#f6f6f4", accent: "#047857" },
    fontFamily: { sans: ["Inter","ui-sans-system","system-ui","sans-serif"] },
  }},
  plugins: [],
} satisfies Config;
