import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WHATSAPP_DISPLAY, publicProduct, whatsappLink } from "@/lib/data";
import { getProduct, listProducts, stockByVariant } from "@/lib/store";
import { requireCustomer } from "@/lib/customer-auth";
import { requireSection } from "@/lib/sections";
import ProductBuyBox from "@/components/ProductBuyBox";
import ProductCard from "@/components/ProductCard";
import ProductLogo from "@/components/ProductLogo";
import {
  BoltIcon,
  CheckIcon,
  ShieldIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic";

// One product fetch per request, shared by generateMetadata + page.
const loadProduct = cache((slug: string) => getProduct(slug));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await loadProduct(slug).catch(() => undefined);
  if (!product)
    return { title: "Product", robots: { index: false, follow: true } };
  const description = `${product.tagline} Delivered automatically to your email and order page after payment, with replacement warranty.`;
  return {
    title: product.name,
    description,
    alternates: { canonical: `/product/${product.slug}` },
    openGraph: { title: product.name, description, type: "website" as const },
    // Sign-in wall: prices/stock are members-only, so keep product pages unindexed.
    robots: { index: false, follow: true },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await requireSection("products");
  // Product + stock + catalogue start immediately, in parallel with
  // the sign-in check (was auth -> product -> stock/catalogue).
  const dataPromise = Promise.all([
    loadProduct(slug), stockByVariant(), listProducts(),
  ]);
  dataPromise.catch(() => {}); // guest redirect must not leak a rejection
  await requireCustomer(`/product/${slug}`); // sign-in wall
  const [found, stockMap, all] = await dataPromise;
  if (!found) notFound(); // inactive products 404
  const product = {
    ...publicProduct(found),
    variants: found.variants.filter((v) => v.active),
  };
  const stock = Object.fromEntries(
    product.variants.map((v) => [v.id, stockMap[v.id] ?? 0]),
  );
  const totalStock = Object.values(stock).reduce((s, n) => s + n, 0);
  const related = all
    .filter((p) => p.slug !== slug && p.category === product.category)
    .sort((a, b) => Number(b.featured) - Number(a.featured))
    .slice(0, 4);
  const fallback = related.length
    ? related
    : all.filter((p) => p.slug !== slug).slice(0, 4);
  const stockCount = (p: (typeof all)[number]) =>
    p.variants
      .filter((v) => v.active)
      .reduce((s, v) => s + (stockMap[v.id] ?? 0), 0);

  return (
    <div className="pt-5 sm:pt-7">
      <nav className="text-xs text-muted" aria-label="Breadcrumb">
        <Link
          href="/shop"
          className="inline-flex min-h-11 items-center font-semibold hover:text-accent-strong"
        >
          Shop
        </Link>
        <span className="mx-2 text-line">/</span>
        <Link
          href={`/shop?category=${encodeURIComponent(product.category)}`}
          className="inline-flex min-h-11 items-center font-semibold hover:text-accent-strong"
        >
          {product.category}
        </Link>
        <span className="mx-2 text-line">/</span>
        <span aria-current="page" className="inline-block max-w-[42vw] truncate align-bottom font-semibold text-cream">{product.name}</span>
      </nav>

      <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:gap-8">
        <div>
          <div
            className="relative grid aspect-[16/9] w-full place-items-center overflow-hidden rounded-xl border border-line bg-raised sm:aspect-[4/3]"
          >
            <ProductLogo name={product.name} logoUrl={product.logoUrl} size="xl" />
            {product.badge && (
              <span className="badge absolute left-4 top-4 rounded-full border border-line bg-base/80 px-3 py-1 text-xs font-bold uppercase tracking-wide text-cream">
                {product.badge}
              </span>
            )}
            {totalStock > 0 ? (
              <span className="badge absolute bottom-4 left-4 inline-flex items-center gap-1 rounded-full border border-success/40 bg-base/80 px-3 py-1 text-xs font-bold uppercase tracking-wide text-success">
                {totalStock} in stock
              </span>
            ) : (
              <span className="badge absolute bottom-4 left-4 rounded-full border border-line bg-base/80 px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted">
                Sold out
              </span>
            )}
          </div>
        </div>

        <div>
          <h1 className="font-display text-2xl font-bold leading-tight tracking-tight text-cream sm:text-[32px]">
            {product.name}
          </h1>
          <p className="mt-2 leading-relaxed text-muted">
            {product.tagline}
          </p>
          <div className="mt-5">
            <ProductBuyBox product={product} stock={stock} />
          </div>
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center text-sm font-bold">
            <Link href="/contact" className="inline-flex min-h-11 items-center text-accent hover:text-accent-strong">Ask support before buying</Link>
            <a target="_blank" rel="noreferrer" href={whatsappLink(`Hi! I have a question about ${product.name}.`)} className="inline-flex min-h-11 items-center text-muted hover:text-accent-strong">WhatsApp ({WHATSAPP_DISPLAY})</a>
          </div>
        </div>
      </div>

      <section className="mt-10 grid gap-3.5 lg:grid-cols-2">
        <div className="card rounded-xl border-line bg-surface p-6 shadow-none">
          <h2 className="section-title font-display text-lg font-bold tracking-tight text-cream">
            About this product
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {product.description || product.tagline || "Digital product delivered to your email and order page after payment."}
          </p>
          {product.features.length > 0 && (
            <>
              <h3 className="mt-5 font-display text-sm font-bold text-cream">
                What you get
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-muted">
                {product.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />{" "}
                    {f}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card rounded-xl border-line bg-surface p-6 shadow-none">
          <h2 className="section-title font-display text-lg font-bold tracking-tight text-cream">
            Delivery &amp; warranty
          </h2>
          <ul className="mt-3 space-y-3.5 text-sm leading-relaxed text-muted">
            <li className="flex gap-2.5">
              <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                <b className="font-bold text-cream">Automatic delivery</b> —{" "}
                {product.deliveryNote || "delivered to your email and order page after payment."}
              </span>
            </li>
            <li className="flex gap-2.5">
              <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                <b className="font-bold text-cream">
                  {product.warrantyDays}-day replacement warranty
                </b>{" "}
                — if it stops working within the warranty period, raise a
                support ticket with your order ID for a free replacement.
              </span>
            </li>
          </ul>
        </div>
      </section>

      {fallback.length > 0 && (
        <section className="mt-12">
          <h2 className="section-title font-display text-2xl font-bold tracking-tight text-cream">
            You may also like
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {fallback.map((p) => (
              <ProductCard
                key={p.slug}
                product={publicProduct(p)}
                stockCount={stockCount(p)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
