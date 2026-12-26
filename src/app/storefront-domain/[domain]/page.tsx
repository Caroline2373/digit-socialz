import type { Metadata } from "next";
import SellerStorefrontPage from "@/components/SellerStorefrontPage";
import { getStoreBySlug, getStoreByDomain } from "@/lib/seller-stores";
import { requireSection } from "@/lib/sections";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ domain: string }> }): Promise<Metadata> {
  const { domain } = await params;
  const store = await getStoreByDomain(decodeURIComponent(domain)).catch(() => null);
  const title = store ? store.name : "Store";
  return { title: { absolute: title }, description: store?.tagline || store?.description?.slice(0, 160) || title,
    robots: { index: false, follow: false },
    openGraph: { title, description: store?.tagline || title } };
}
export default async function Page({ params, searchParams }: {
  params: Promise<{ domain: string }>; searchParams: Promise<{ paid?: string }>;
}) {
  await requireSection("seller");
  const { domain } = await params; const { paid } = await searchParams;
  return <SellerStorefrontPage domain={decodeURIComponent(domain)} paidRef={paid} />;
}
