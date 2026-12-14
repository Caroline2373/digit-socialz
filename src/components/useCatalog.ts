"use client";
import { useEffect, useState } from "react";
import type { Product } from "@/lib/types";
import { findVariantIn } from "@/lib/data";

/**
 * Live catalog for client pages (cart/checkout): fetches /api/products
 * so admin product/price edits are reflected immediately, instead of
 * baking prices into the client bundle.
 */
export function useCatalog() {
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/products")
      .then((r) => r.json())
      .then((j) => { if (live) setProducts(j.products ?? []); })
      .catch(() => { if (live) setProducts([]); });
    return () => { live = false; };
  }, []);
  return {
    products,
    loading: products === null,
    findVariant: (variantId: string) =>
      products ? findVariantIn(products, variantId) : null,
  };
}
