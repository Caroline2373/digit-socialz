import type { Metadata } from "next";
import { requireCustomer } from "@/lib/customer-auth";
import SellerDashboard from "@/components/SellerDashboard";
import { requireSection } from "@/lib/sections";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My store", robots: { index: false, follow: false } };
export default async function Page() {
  await requireSection("seller");
  await requireCustomer("/account/store");
  return <SellerDashboard />;
}
