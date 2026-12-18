import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Robots: private paths are deliberately NOT listed — naming
 * the admin/support/account routes here would advertise them
 * to every crawler. Those pages carry noindex metadata and
 * sit behind sign-in, which is the real protection.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
