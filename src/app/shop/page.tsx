import { Suspense } from "react";
import { pageMetadata } from "@/lib/page-metadata";
import { listProducts, stockByVariant } from "@/lib/store";
import { requireCustomer } from "@/lib/customer-auth";
import ShopClient from "@/components/ShopClient";
import { publicProduct } from "@/lib/data";
import { requireSection } from "@/lib/sections";

export const dynamic = "force-dynamic"; // admin edits must show immediately
export const metadata = pageMetadata({
  title: "The Shelf — Accounts in Naira",
  description:
    "Browse premium AI tools, CapCut Pro, design and streaming accounts at naira prices. Members see live prices and stock, pay with Paystack and get delivery automatically after payment.",
  path: "/shop",
  index: false,
});

export default async function ShopPage() {
  await requireSection("products");
  // Start catalogue + stock immediately, in parallel with the
  // sign-in check, instead of serialising auth -> products -> stock.
  const dataPromise = Promise.all([listProducts(), stockByVariant()]);
  dataPromise.catch(() => {}); // guest redirect must not leak a rejection
  await requireCustomer("/shop"); // sign-in wall: browsing is members-only
  const [products, stock] = await dataPromise;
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
        <div
          className="skeleton-enter pt-5 sm:pt-7"
          role="status"
          aria-busy="true"
          aria-label="Loading shop"
        >
          <div className="skeleton h-4 w-32 rounded-full" />
          <div className="skeleton mt-2 h-9 w-72 max-w-full rounded-lg" />
          <div className="skeleton mt-5 h-12 rounded-full" />
          <div className="mt-4 flex gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-11 w-28 rounded-full" />
            ))}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="space-y-3 rounded-[24px] border border-line bg-surface p-3"
              >
                <div className="skeleton aspect-[4/3] w-full rounded-lg sm:aspect-[16/10]" />
                <div className="skeleton h-4 w-3/4" />
                <div className="skeleton h-6 w-20" />
                <div className="skeleton h-11 w-full rounded-full" />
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
