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
/* Module-level cache: bag -> checkout (and back) reuses the last
   catalogue instantly, then refreshes in the background so prices
   stay current. Concurrent mounts share one request. */
let cached: Product[] | null = null;
let inFlight: Promise<Product[]> | null = null;
function loadCatalog(): Promise<Product[]> {
  inFlight ??= fetchWithTimeout("/api/products")
    .then((r) => r.json())
    .then((j) => { cached = (j.products ?? []) as Product[]; return cached as Product[]; })
    .catch(() => cached ?? [])
    
    .then((p) => { inFlight = null; return p; });
  return inFlight;
}
export function useCatalog() {
  const [products, setProducts] = useState<Product[] | null>(cached);
  useEffect(() => {
    let live = true;
    loadCatalog().then((p) => { if (live) setProducts(p); });
    return () => { live = false; };
  }, []);
  return {
    products,
    loading: products === null,
    findVariant: (variantId: string) =>
      products ? findVariantIn(products, variantId) : null,
  };
}
