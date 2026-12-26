import type { Metadata } from "next";
import SellerStorefrontPage from "@/components/SellerStorefrontPage";
import { getStoreBySlug, getStoreByDomain } from "@/lib/seller-stores";
import { requireSection } from "@/lib/sections";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getStoreBySlug(slug).catch(() => null);
  const title = store ? store.name : "Store";
  return { title: { absolute: title }, description: store?.tagline || store?.description?.slice(0, 160) || title,
    robots: { index: false, follow: false },
    openGraph: { title, description: store?.tagline || title } };
}
export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ paid?: string }>;
}) {
  await requireSection("seller");
  const { slug } = await params; const { paid } = await searchParams;
  return <SellerStorefrontPage slug={slug} paidRef={paid} />;
}
