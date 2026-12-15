import { Suspense } from "react";
import { listProducts, stockByVariant } from "@/lib/store";
import ShopClient from "@/components/ShopClient";
import { publicProduct } from "@/lib/data";

export const dynamic = "force-dynamic"; // admin edits must show immediately

export default async function ShopPage() {
  const [products, stock] = await Promise.all([listProducts(), stockByVariant()]);
  const stockBySlug = Object.fromEntries(
    products.map((p) => [p.slug, p.variants.some((v) => v.active && (stock[v.id] ?? 0) > 0)])
  );
  return <Suspense><ShopClient products={products.map(publicProduct)} stockBySlug={stockBySlug} /></Suspense>;
}
