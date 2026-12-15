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
      <nav className="text-[13px] text-[#B8ABA3]" aria-label="Breadcrumb">
        <Link
          href="/shop"
          className="inline-flex min-h-11 items-center font-semibold hover:text-[#FDBA74]"
        >
          Shop
        </Link>
        <span className="mx-2 text-[#2A2320]">/</span>
        <Link
          href={`/shop?category=${encodeURIComponent(product.category)}`}
          className="inline-flex min-h-11 items-center font-semibold hover:text-[#FDBA74]"
        >
          {product.category}
        </Link>
        <span className="mx-2 text-[#2A2320]">/</span>
        <span className="font-semibold text-[#F7F2EE]">{product.name}</span>
      </nav>

      <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:gap-8">
        <div>
          <div
            className={`relative grid aspect-[16/10] w-full place-items-center overflow-hidden rounded-[16px] border border-[#2A2320] sm:aspect-[4/3] ${solidFor(product.name)}`}
          >
            <ProductTile
              name={product.name}
              size="lg"
              className="relative h-28 w-28 rounded-[16px] border-[#2A2320] bg-[#0B0908] text-5xl"
            />
            {product.featured && (
              <span className="badge absolute left-4 top-4 rounded-full border border-[#F5B544]/40 bg-[#0B0908]/80 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#F5B544]">
                Popular
              </span>
            )}
            {product.badge && !product.featured && (
              <span className="badge absolute left-4 top-4 rounded-full border border-[#2A2320] bg-[#0B0908]/80 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#F7F2EE]">
                {product.badge}
              </span>
            )}
            {totalStock > 0 ? (
              <span className="badge absolute bottom-4 left-4 inline-flex items-center gap-1 rounded-full border border-[#34D399]/40 bg-[#0B0908]/80 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#34D399]">
                <BoltIcon className="h-3 w-3" /> Instant delivery · {totalStock}{" "}
                in stock
              </span>
            ) : (
              <span className="badge absolute bottom-4 left-4 rounded-full border border-[#2A2320] bg-[#0B0908]/80 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#B8ABA3]">
                Sold out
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
                className="card rounded-[16px] border-[#2A2320] [background:#161211] px-2 py-3.5 shadow-none"
              >
                <Icon className="mx-auto h-5 w-5 text-[#F97316]" />
                <p className="mt-1.5 text-xs font-bold text-[#F7F2EE]">
                  {label}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="eyebrow text-[11px] font-bold uppercase tracking-[.2em] text-[#F5B544]">{product.category}</p>
          <h1 className="mt-1.5 font-display text-[32px] font-bold leading-tight tracking-tight text-[#F7F2EE] sm:text-4xl">
            {product.name}
          </h1>
          <p className="mt-2 leading-relaxed text-[#B8ABA3]">
            {product.tagline}
          </p>
          <div className="mt-5">
            <ProductBuyBox product={product} stock={stock} />
          </div>
          <a
            target="_blank"
            rel="noreferrer"
            href={whatsappLink(`Hi! I have a question about ${product.name}.`)}
            className="mt-3.5 flex min-h-11 items-center justify-center text-center text-sm font-bold text-[#F97316] hover:text-[#FDBA74]"
          >
            Ask on WhatsApp ({WHATSAPP_DISPLAY}) before buying
          </a>
        </div>
      </div>

      <section className="mt-10 grid gap-3.5 lg:grid-cols-2">
        <div className="card rounded-[16px] border-[#2A2320] [background:#161211] p-6 shadow-none">
          <h2 className="section-title font-display text-lg font-bold tracking-tight text-[#F7F2EE]">
            About this product
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#B8ABA3]">
            {product.description}
          </p>
          {product.features.length > 0 && (
            <>
              <h3 className="mt-5 font-display text-sm font-bold text-[#F7F2EE]">
                What you get
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm text-[#B8ABA3]">
                {product.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />{" "}
                    {f}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card rounded-[16px] border-[#2A2320] [background:#161211] p-6 shadow-none">
          <h2 className="section-title font-display text-lg font-bold tracking-tight text-[#F7F2EE]">
            Delivery &amp; warranty
          </h2>
          <ul className="mt-3 space-y-3.5 text-sm leading-relaxed text-[#B8ABA3]">
            <li className="flex gap-2.5">
              <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
              <span>
                <b className="font-bold text-[#F7F2EE]">Instant delivery</b> —{" "}
                {product.deliveryNote} Also shown on your order page and in My
                purchases. Delivery is by email + order page only.
              </span>
            </li>
            <li className="flex gap-2.5">
              <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
              <span>
                <b className="font-bold text-[#F7F2EE]">
                  {product.warrantyDays}-day replacement warranty
                </b>{" "}
                — if it stops working within the warranty period, we replace it
                free. Send your order ID to WhatsApp support ({WHATSAPP_DISPLAY}
                ).
              </span>
            </li>
            <li className="flex gap-2.5">
              <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
              <span>
                <b className="font-bold text-[#F7F2EE]">Secure checkout</b> — card
                or bank transfer through Paystack.
              </span>
            </li>
            <li className="flex gap-2.5">
              <PackageIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />
              <span>
                <b className="font-bold text-[#F7F2EE]">Track anytime</b> — view
                your delivery again from My purchases, or on the Track Order
                page with your order ID + email.
              </span>
            </li>
          </ul>
        </div>
      </section>

      {fallback.length > 0 && (
        <section className="mt-12">
          <h2 className="section-title font-display text-[22px] font-bold tracking-tight text-[#F7F2EE]">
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
