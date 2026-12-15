import Link from "next/link";
import { notFound } from "next/navigation";
import { WHATSAPP_DISPLAY, publicProduct, whatsappLink } from "@/lib/data";
import { getProduct, listProducts, stockByVariant } from "@/lib/store";
import ProductBuyBox from "@/components/ProductBuyBox";
import ProductCard from "@/components/ProductCard";
import ProductTile, { tintFor } from "@/components/ProductTile";
import { BoltIcon, CheckIcon, LockIcon, PackageIcon, ShieldIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getProduct(slug); // inactive products 404
  if (!found) notFound();
  const product = { ...publicProduct(found), variants: found.variants.filter((v) => v.active) };
  const [stockMap, all] = await Promise.all([stockByVariant(), listProducts()]);
  const stock = Object.fromEntries(product.variants.map((v) => [v.id, stockMap[v.id] ?? 0]));
  const related = all.filter((p) => p.slug !== slug && p.category === product.category).slice(0, 3);
  const fallback = related.length ? related : all.filter((p) => p.slug !== slug).slice(0, 3);

  return (
    <div className="py-8 sm:py-10">
      <nav className="text-sm text-zinc-500" aria-label="Breadcrumb">
        <Link href="/shop" className="font-medium transition hover:text-zinc-950">Shop</Link>
        <span className="mx-2 text-zinc-300">/</span>
        <Link href={`/shop?cat=${encodeURIComponent(product.category)}`} className="font-medium transition hover:text-zinc-950">{product.category}</Link>
        <span className="mx-2 text-zinc-300">/</span>
        <span className="font-medium text-zinc-950">{product.name}</span>
      </nav>

      <div className="mt-5 grid gap-8 lg:grid-cols-2">
        <div>
          <div className={`relative grid h-64 place-items-center rounded-3xl border border-zinc-200/60 sm:h-80 ${tintFor(product.name).split(" ")[0]}`}>
            <ProductTile name={product.name} size="lg" className="h-28 w-28 bg-white/70 text-5xl shadow-sm" />
            {product.badge && (
              <span className="absolute left-4 top-4 rounded-full bg-zinc-950 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                {product.badge}
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 text-center">
            {[
              { icon: BoltIcon, label: "Instant delivery" },
              { icon: ShieldIcon, label: `${product.warrantyDays}-day warranty` },
              { icon: LockIcon, label: "Secure checkout" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="card px-2 py-3.5">
                <Icon className="mx-auto h-5 w-5 text-emerald-700" />
                <p className="mt-1.5 text-xs font-semibold text-zinc-700">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="eyebrow">{product.category}</p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-zinc-950 sm:text-4xl">{product.name}</h1>
          <p className="mt-2.5 leading-relaxed text-zinc-500">{product.tagline}</p>
          <div className="mt-6"><ProductBuyBox product={product} stock={stock} /></div>
          <a target="_blank" rel="noreferrer" href={whatsappLink(`Hi! I have a question about ${product.name}.`)}
             className="mt-3.5 block text-center text-sm font-semibold text-emerald-700 transition hover:text-emerald-800">
            Ask on WhatsApp ({WHATSAPP_DISPLAY}) before buying
          </a>
        </div>
      </div>

      <section className="mt-12 grid gap-4 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-lg font-bold tracking-tight text-zinc-950">About this product</h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600">{product.description}</p>
          {product.features.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold text-zinc-950">What you get</h3>
              <ul className="mt-2.5 space-y-2 text-sm text-zinc-600">
                {product.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> {f}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="card p-6">
          <h2 className="text-lg font-bold tracking-tight text-zinc-950">Delivery &amp; warranty</h2>
          <ul className="mt-3 space-y-3.5 text-sm leading-relaxed text-zinc-600">
            <li className="flex gap-2.5">
              <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span><b className="font-semibold text-zinc-950">Instant delivery</b> — {product.deliveryNote} Also shown on your order page and in your account. Delivery is by email + order page only.</span>
            </li>
            <li className="flex gap-2.5">
              <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span><b className="font-semibold text-zinc-950">{product.warrantyDays}-day replacement warranty</b> — if it stops working within the warranty period, we replace it free. Send your order ID to WhatsApp support ({WHATSAPP_DISPLAY}).</span>
            </li>
            <li className="flex gap-2.5">
              <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span><b className="font-semibold text-zinc-950">Secure checkout</b> — card or bank transfer through Paystack.</span>
            </li>
            <li className="flex gap-2.5">
              <PackageIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span><b className="font-semibold text-zinc-950">Track anytime</b> — view your delivery again from your account, or on the Track Order page with your order ID + email.</span>
            </li>
          </ul>
        </div>
      </section>

      {fallback.length > 0 && (
        <section className="mt-14">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-950">You may also like</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
            {fallback.map((p) => (
              <ProductCard key={p.slug} product={publicProduct(p)} inStock={p.variants.some((v) => (stockMap[v.id] ?? 0) > 0)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
