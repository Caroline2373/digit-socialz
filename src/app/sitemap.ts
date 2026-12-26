import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { getSections } from "@/lib/sections";

export const dynamic = "force-dynamic";

/**
 * Public, indexable pages only. The shop and product pages sit behind the
 * sign-in wall, so they are deliberately excluded.
 *
 * Batch 5 (audit 25): lastModified is a fixed, honest content date
 * per page — NOT `new Date()`. Stamping every URL "modified right
 * now" on every crawl teaches search engines to ignore the dates.
 * When a page's visible content materially changes, update its
 * date here in the same commit.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const sections = await getSections().catch(() => null);
  const pages: {
    path: string;
    lastModified: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }[] = [
    // Home + sell + contact/legal copy changed in the 2026-12-20
    // audit batches (declutter, wallet-refund legal copy, /sell
    // canonical fix).
    { path: "/", lastModified: "2026-12-20", changeFrequency: "daily", priority: 1 },
    { path: "/sell", lastModified: "2026-12-20", changeFrequency: "weekly", priority: 0.9 },
    { path: "/about", lastModified: "2026-12-20", changeFrequency: "monthly", priority: 0.8 },
    { path: "/contact", lastModified: "2026-12-20", changeFrequency: "monthly", priority: 0.8 },
    { path: "/refund-policy", lastModified: "2026-12-20", changeFrequency: "monthly", priority: 0.5 },
    { path: "/privacy", lastModified: "2026-12-20", changeFrequency: "yearly", priority: 0.4 },
    { path: "/terms", lastModified: "2026-12-20", changeFrequency: "yearly", priority: 0.4 },
    // Auth pages last materially changed in the 2026-12-18 SEO/UX
    // rounds (incl. /track own canonical via its layout).
    { path: "/signup", lastModified: "2026-12-18", changeFrequency: "monthly", priority: 0.7 },
    { path: "/login", lastModified: "2026-12-18", changeFrequency: "monthly", priority: 0.6 },
    { path: "/track", lastModified: "2026-12-18", changeFrequency: "monthly", priority: 0.6 },
  ];

  const visible = pages.filter(({ path }) =>
    (path !== "/sell" || sections?.seller !== false) &&
    (path !== "/contact" || sections?.support !== false));
  return visible.map(({ path, lastModified, changeFrequency, priority }) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(`${lastModified}T00:00:00Z`),
    changeFrequency,
    priority,
  }));
}
