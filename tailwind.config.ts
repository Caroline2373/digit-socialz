import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { ink: "#070812", panel: "#10101f", line: "rgba(255,255,255,.08)" },
    fontFamily: { sans: ["Inter","system-ui","sans-serif"] },
  }},
  plugins: [],
} satisfies Config;
