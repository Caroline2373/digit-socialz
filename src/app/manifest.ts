import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/data";

/** Web app manifest: installable shell, brand colours, icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description:
      "Premium accounts, data and airtime priced in naira, delivered automatically.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0B0908",
    theme_color: "#0B0908",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
