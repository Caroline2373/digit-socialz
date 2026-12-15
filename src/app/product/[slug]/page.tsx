import Link from "next/link";
import { notFound } from "next/navigation";
import { WHATSAPP_DISPLAY, publicProduct, whatsappLink } from "@/lib/data";
import { getProduct, listProducts, stockByVariant } from "@/lib/store";
import { requireCustomer } from "@/lib/customer-auth";
import ProductBuyBox from "@/components/ProductBuyBox";
import ProductCard from "@/components/ProductCard";
import ProductTile, { solidFor } from "@/components/ProductTile";
import {
  BoltIcon,
  CheckIcon,
  LockIcon,
  PackageIcon,
  ShieldIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProduct(slug).catch(() => undefined);
  if (!product)
    return { title: "Product", robots: { index: false, follow: true } };
  const description = `${product.tagline} Instant delivery to your email and order page after secure Paystack payment, with replacement warranty. Sign in to see prices and buy.`;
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
  await requireCustomer(`/product/${slug}`); // sign-in wall
  const found = await getProduct(slug); // inactive products 404
  if (!found) notFound();
  const product = {
    ...publicProduct(found),
    variants: found.variants.filter((v) => v.active),
  };
  const [stockMap, all] = await Promise.all([stockByVariant(), listProducts()]);
  const stock = Object.fromEntries(
    product.variants.map((v) => [v.id, stockMap[v.id] ?? 0]),
  );
  const totalStock = Object.values(stock).reduce((s, n) => s + n, 0);
  const related = all
    .filter((p) => p.slug !== slug && p.category === product.category)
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
      <nav className="text-[13px] text-zinc-500" aria-label="Breadcrumb">
        <Link
          href="/shop"
          className="font-semibold transition hover:text-flame-300"
        >
          Shop
        </Link>
        <span className="mx-2 text-zinc-700">/</span>
        <Link
          href={`/shop?cat=${encodeURIComponent(product.category)}`}
          className="font-semibold transition hover:text-flame-300"
        >
          {product.category}
        </Link>
        <span className="mx-2 text-zinc-700">/</span>
        <span className="font-semibold text-zinc-200">{product.name}</span>
      </nav>

      <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:gap-8">
        <div>
          <div
            className={`relative grid h-60 place-items-center rounded-xl border border-white/[.08] sm:h-80 ${solidFor(product.name)}`}
          >
            <ProductTile
              name={product.name}
              size="lg"
              className="relative h-28 w-28 bg-black/35 text-5xl border border-white/30"
            />
            {product.badge && (
              <span className="absolute left-4 top-4 rounded-lg bg-black/45 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white border border-white/30">
                {product.badge}
              </span>
            )}
            {totalStock > 0 && (
              <span className="instant-pill absolute right-4 top-4 bg-black/35 text-white border-white/30">
                <BoltIcon className="h-3 w-3" /> Instant · {totalStock} in stock
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2.5 text-center">
            {[
              { icon: BoltIcon, label: "Instant delivery" },
              {
                icon: ShieldIcon,
                label: `${product.warrantyDays}-day warranty`,
              },
              { icon: LockIcon, label: "Secure checkout" },
            ].map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="card px-2 py-3.5 transition duration-300 hover:border-flame-500/40"
              >
                <Icon className="mx-auto h-5 w-5 text-flame-400" />
                <p className="mt-1.5 text-xs font-bold text-zinc-300">
                  {label}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="eyebrow">{product.category}</p>
          <h1 className="mt-1.5 text-[32px] font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
            {product.name}
          </h1>
          <p className="mt-2 leading-relaxed text-zinc-400">
            {product.tagline}
          </p>
          <div className="mt-5">
            <ProductBuyBox product={product} stock={stock} />
          </div>
          <a
            target="_blank"
            rel="noreferrer"
            href={whatsappLink(`Hi! I have a question about ${product.name}.`)}
            className="mt-3.5 block text-center text-sm font-bold text-flame-400 transition hover:text-flame-300"
          >
            Ask on WhatsApp ({WHATSAPP_DISPLAY}) before buying
          </a>
        </div>
      </div>

      <section className="mt-10 grid gap-3.5 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-lg font-extrabold tracking-tight text-white">
            About this product
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            {product.description}
          </p>
          {product.features.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-extrabold text-white">
                What you get
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-zinc-400">
                {product.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />{" "}
                    {f}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card p-6">
          <h2 className="text-lg font-extrabold tracking-tight text-white">
            Delivery &amp; warranty
          </h2>
          <ul className="mt-3 space-y-3.5 text-sm leading-relaxed text-zinc-400">
            <li className="flex gap-2.5">
              <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />
              <span>
                <b className="font-bold text-white">Instant delivery</b> —{" "}
                {product.deliveryNote} Also shown on your order page and in My
                purchases. Delivery is by email + order page only.
              </span>
            </li>
            <li className="flex gap-2.5">
              <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />
              <span>
                <b className="font-bold text-white">
                  {product.warrantyDays}-day replacement warranty
                </b>{" "}
                — if it stops working within the warranty period, we replace it
                free. Send your order ID to WhatsApp support ({WHATSAPP_DISPLAY}
                ).
              </span>
            </li>
            <li className="flex gap-2.5">
              <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />
              <span>
                <b className="font-bold text-white">Secure checkout</b> — card
                or bank transfer through Paystack.
              </span>
            </li>
            <li className="flex gap-2.5">
              <PackageIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />
              <span>
                <b className="font-bold text-white">Track anytime</b> — view
                your delivery again from My purchases, or on the Track Order
                page with your order ID + email.
              </span>
            </li>
          </ul>
        </div>
      </section>

      {fallback.length > 0 && (
        <section className="mt-12">
          <h2 className="text-[22px] font-extrabold tracking-tight text-white">
            You may also like
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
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
