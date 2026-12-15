import { Suspense } from "react";
import { listProducts, stockByVariant } from "@/lib/store";
import { requireCustomer } from "@/lib/customer-auth";
import ShopClient from "@/components/ShopClient";
import { publicProduct } from "@/lib/data";

export const dynamic = "force-dynamic"; // admin edits must show immediately
export const metadata = {
  title: "The Shelf — Accounts in Naira",
  description:
    "Browse premium AI tools, CapCut Pro, design and streaming accounts at naira prices. Members see live prices and stock, pay with Paystack and get instant delivery.",
  alternates: { canonical: "/shop" },
  // Sign-in wall: nothing here is crawlable, so keep it out of the index.
  robots: { index: false, follow: true },
};

export default async function ShopPage() {
  await requireCustomer("/shop"); // sign-in wall: browsing is members-only
  const [products, stock] = await Promise.all([
    listProducts(),
    stockByVariant(),
  ]);
  const stockBySlug = Object.fromEntries(
    products.map((p) => [
      p.slug,
      p.variants
        .filter((v) => v.active)
        .reduce((s, v) => s + (stock[v.id] ?? 0), 0),
    ]),
  );
  return (
    <Suspense
      fallback={
        <div className="skeleton-enter pt-8" role="status" aria-busy="true" aria-label="Loading shop">
          <div className="skeleton h-9 w-72 max-w-full rounded-[14px]" />
          <div className="skeleton mt-5 h-12 rounded-[14px]" />
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="card space-y-3 rounded-[20px] border-line bg-surface p-3 shadow-none"
              >
                <div className="skeleton aspect-[16/10] w-full rounded-[14px]" />
                <div className="skeleton h-4 w-3/4" />
                <div className="skeleton h-6 w-20" />
                <div className="skeleton h-11 w-full rounded-[14px]" />
              </div>
            ))}
          </div>
        </div>
      }
    >
      <ShopClient
        products={products.map(publicProduct)}
        stockBySlug={stockBySlug}
      />
    </Suspense>
  );
}
