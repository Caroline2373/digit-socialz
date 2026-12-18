import type { Metadata } from "next";
import SellerStorefrontPage from "@/components/SellerStorefrontPage";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function Page({ params, searchParams }: {
  params: Promise<{ domain: string }>; searchParams: Promise<{ paid?: string }>;
}) {
  const { domain } = await params; const { paid } = await searchParams;
  return <SellerStorefrontPage domain={decodeURIComponent(domain)} paidRef={paid} />;
}
