/**
 * Intentionally no root-level skeleton: route-level loading.tsx files cover
 * shop/product/account/wallet/cart/checkout/admin/track/order, and a root
 * fallback caused a full-page skeleton flash (and ghosting on low-end
 * Android) on every navigation. Returning null keeps navigation instant.
 * (Kept as a file rather than deleted so snapshot pushes can sync it.)
 */
export default function Loading() {
  return null;
}
