import { bumpStoreCounter, getStoreByDomain, getStoreBySlug, listVisibleSellerProducts, publicSellerStore, SellerSetupPendingError } from "@/lib/seller-stores";
import StorefrontClient from "./StorefrontClient";

export default async function SellerStorefrontPage({ slug, domain, paidRef }: {
  slug?: string; domain?: string; paidRef?: string;
}) {
  let store = null;
  try { store = domain ? await getStoreByDomain(domain) : await getStoreBySlug(slug ?? ""); }
  catch (e) {
    if (e instanceof SellerSetupPendingError)
      return <div className="mx-auto max-w-xl px-4 py-20 text-center"><h1 className="text-2xl font-black">Store opening soon</h1><p className="mt-2 text-muted">This store is being set up. Please check back shortly.</p></div>;
    throw e;
  }
  if (!store || store.status === "suspended")
    return <div className="mx-auto max-w-xl px-4 py-20 text-center"><h1 className="text-2xl font-black">Store not found</h1><p className="mt-2 text-muted">This store does not exist or is not available right now.</p></div>;
  // Pending/rejected: products and orders stay hidden until approval.
  if (store.status !== "active")
    return <div className="mx-auto max-w-xl px-4 py-20 text-center"><h1 className="text-2xl font-black">Store opening soon</h1><p className="mt-2 text-muted">{store.name} is under review and will open once approved. Please check back shortly.</p></div>;
  const products = await listVisibleSellerProducts(store).catch(() => []);
  bumpStoreCounter(store.id, "view");
  return <StorefrontClient store={publicSellerStore(store) as never} products={products} paidRef={paidRef} />;
}
