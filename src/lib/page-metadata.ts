import type { Metadata } from "next";
import { SITE_NAME } from "./data";

/**
 * Per-page metadata with matching Open Graph + Twitter cards, so
 * sharing any public page shows that page's own title/description
 * (the root opengraph-image still supplies the share image).
 */
export function pageMetadata(input: {
  title: string;
  description: string;
  path: string;
  index?: boolean;
}): Metadata {
  const fullTitle = `${input.title} · ${SITE_NAME}`;
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    ...(input.index === false
      ? { robots: { index: false, follow: true } }
      : {}),
    openGraph: {
      type: "website",
      locale: "en_GB",
      url: input.path,
      siteName: SITE_NAME,
      title: fullTitle,
      description: input.description,
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: input.description,
    },
  };
}
