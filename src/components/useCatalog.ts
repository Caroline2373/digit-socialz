"use client";
import { useEffect, useState } from "react";
import type { Product } from "@/lib/types";
import { findVariantIn } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";

/**
 * Live catalogue for signed-in client pages (bag/checkout): fetches
 * /api/products (sign-in required) so admin product/price edits are
 * reflected immediately, instead of baking prices into the bundle.
 */
export function useCatalog() {
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    let live = true;
    fetchWithTimeout("/api/products")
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
