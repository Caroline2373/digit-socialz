import Link from "next/link";
import { notFound } from "next/navigation";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { getProduct, listProducts, stockByVariant } from "@/lib/store";
import ProductBuyBox from "@/components/ProductBuyBox";
import ProductCard from "@/components/ProductCard";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await getProduct(slug); // inactive products 404
  if (!found) notFound();
  const product = { ...found, variants: found.variants.filter((v) => v.active) };
  const [stockMap, all] = await Promise.all([stockByVariant(), listProducts()]);
  const stock = Object.fromEntries(product.variants.map((v) => [v.id, stockMap[v.id] ?? 0]));
  const related = all.filter((p) => p.slug !== slug && p.category === product.category).slice(0, 3);
  const fallback = related.length ? related : all.filter((p) => p.slug !== slug).slice(0, 3);

  return (
    <div className="py-8">
      <Link href="/shop" className="text-sm font-semibold text-violet-300">← Back to shop</Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div>
          <div className={`relative grid h-64 place-items-center rounded-3xl bg-gradient-to-br ${product.gradient} sm:h-80`}>
            <span className="text-9xl drop-shadow-2xl">{product.emoji}</span>
            {product.badge && <span className="absolute left-4 top-4 rounded-full bg-black/50 px-3 py-1 text-xs font-bold uppercase">{product.badge}</span>}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            {[["⭐", `${product.rating}/5 rating`], ["🛒", `${product.sales.toLocaleString()} sold`], ["🛡️", `${product.warrantyDays}-day warranty`]].map(([e, t]) => (
              <div key={t} className="card p-3"><p className="text-lg">{e}</p><p className="text-xs font-semibold text-white/70">{t}</p></div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-violet-300">{product.category}</p>
          <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">{product.name}</h1>
          <p className="mt-2 text-white/65">{product.tagline}</p>
          <div className="mt-5"><ProductBuyBox product={product} stock={stock} /></div>
          <a target="_blank" href={whatsappLink(`Hi! I have a question about ${product.name}.`)}
             className="mt-3 block text-center text-sm font-semibold text-emerald-300">💬 Ask on WhatsApp ({WHATSAPP_DISPLAY}) before buying</a>
        </div>
      </div>

      <section className="mt-12 grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-xl font-extrabold">About this product</h2>
          <p className="mt-3 leading-relaxed text-white/70">{product.description}</p>
          <h3 className="mt-5 font-bold">What you get</h3>
          <ul className="mt-2 space-y-1.5 text-white/70">
            {product.features.map((f) => <li key={f}>✅ {f}</li>)}
          </ul>
        </div>
        <div className="card p-6">
          <h2 className="text-xl font-extrabold">Delivery & warranty</h2>
          <ul className="mt-3 space-y-2.5 leading-relaxed text-white/70">
            <li>⚡ <b className="text-white">Instant email delivery</b> — {product.deliveryNote} Also shown on your order page after payment. Delivery is by email + order page only.</li>
            <li>🛡️ <b className="text-white">{product.warrantyDays}-day replacement warranty</b> — if it stops working within the warranty period, we replace it free. Just send your order ID to our WhatsApp support ({WHATSAPP_DISPLAY}).</li>
            <li>🔒 <b className="text-white">Secure checkout</b> — card or bank transfer through Paystack.</li>
            <li>📦 <b className="text-white">Track anytime</b> — view your delivery again on the Track Order page with your order ID + email.</li>
          </ul>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-extrabold">You may also like</h2>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fallback.map((p) => (
            <ProductCard key={p.slug} product={p} inStock={p.variants.some((v) => (stockMap[v.id] ?? 0) > 0)} />
          ))}
        </div>
      </section>
    </div>
  );
}
