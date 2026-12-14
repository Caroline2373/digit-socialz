import Link from "next/link";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { listProducts, stockByVariant } from "@/lib/store";
import ProductCard from "@/components/ProductCard";

export const dynamic = "force-dynamic"; // catalog + stock must be live (admin edits)

const REVIEWS = [
  { name: "Chiamaka O. — Lagos", text: "Paid for CapCut Pro at 11pm and the login landed instantly. No waiting for anybody to reply on WhatsApp. This is how it should be.", stars: 5 },
  { name: "Tunde A. — Abuja", text: "My Canva Pro had an issue after two weeks, they replaced it same day under warranty. Legit seller, I've bought 4 times now.", stars: 5 },
  { name: "Blessing E. — Port Harcourt", text: "ChatGPT Plus for half what I was paying before, delivered in under a minute. Already told my whole content team.", stars: 5 },
];

const FAQS = [
  { q: "How fast is delivery?", a: "Instant. The moment your payment is confirmed, your account is delivered to your email address and shown on your order page — usually under 60 seconds, any time of day or night. (Delivery is by email + order page only.)" },
  { q: "How do I pay?", a: "Securely with card or bank transfer via Paystack. We never see or store your card details." },
  { q: "What if my account stops working?", a: `Every product includes a replacement warranty for the period shown on its page. Message our WhatsApp support (${WHATSAPP_DISPLAY}) with your order ID and we replace it free.` },
  { q: "I paid but didn't see my details. What now?", a: `Check your email inbox (and spam folder) — delivery goes to the email you paid with. You can also view it anytime on the Track Order page with your order ID + email. Still stuck? WhatsApp support (${WHATSAPP_DISPLAY}) replies fast.` },
  { q: "Are these shared or personal accounts?", a: "It depends on the product — the product page states exactly what you get (personal activation, your own profile, or login details) before you pay." },
];

const CATEGORY_META: Record<string, { emoji: string; desc: string }> = {
  "AI Tools": { emoji: "🤖", desc: "ChatGPT, Claude, Gemini" },
  Editing: { emoji: "✂️", desc: "CapCut Pro & more" },
  Design: { emoji: "🎨", desc: "Canva, Adobe CC" },
  Streaming: { emoji: "🍿", desc: "Netflix, Spotify, YouTube" },
};

export default async function Home() {
  const [products, stock] = await Promise.all([listProducts(), stockByVariant()]); // active only; admin-managed
  const inStock = (slug: string) => {
    const p = products.find((x) => x.slug === slug)!;
    return p.variants.some((v) => v.active && (stock[v.id] ?? 0) > 0);
  };
  // Featured products lead; fill with best sellers by sales.
  const featured = products.filter((p) => p.featured).sort((a, b) => b.sales - a.sales);
  const rest = products.filter((p) => !p.featured).sort((a, b) => b.sales - a.sales);
  const bestSellers = [...featured, ...rest].slice(0, 6);
  const categories = [...new Set(products.map((p) => p.category))].map((name) => ({
    name,
    emoji: CATEGORY_META[name]?.emoji ?? "🛍️",
    desc: CATEGORY_META[name]?.desc ?? products.filter((p) => p.category === name).map((p) => p.name).slice(0, 3).join(", "),
  }));
  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden py-14 text-center sm:py-20">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(600px_300px_at_50%_0%,rgba(124,58,237,.35),transparent)]" />
        <p className="mx-auto w-fit rounded-full border border-violet-400/40 bg-violet-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-violet-200">
          ⚡ Automated delivery · 24/7
        </p>
        <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
          Premium accounts at <span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent">Nigerian prices</span>, delivered in seconds.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-white/65 sm:text-lg">
          ChatGPT Plus, CapCut Pro, Canva Pro, Netflix & more. Pay with card or transfer — your account is delivered to your email instantly. No waiting, no stories.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/shop" className="btn-primary px-7 py-3.5 text-base">Shop Best Sellers →</Link>
          <Link href="/track" className="btn-ghost px-7 py-3.5 text-base">Track My Order</Link>
        </div>
        <div className="mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3 text-center">
          {[["20,000+", "Orders delivered"], ["< 60 sec", "Average delivery"], ["4.8/5", "Customer rating"]].map(([n, l]) => (
            <div key={l} className="card px-2 py-4"><p className="text-xl font-extrabold sm:text-2xl">{n}</p><p className="text-xs text-white/55">{l}</p></div>
          ))}
        </div>
      </section>

      {/* TRUST BADGES */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["⚡", "Instant Email Delivery", "Automatic, 24/7"], ["🛡️", "Warranty Included", "Free replacement"], ["🔒", "Secure Payment", "Card & transfer via Paystack"], ["💬", "WhatsApp Support", WHATSAPP_DISPLAY]].map(([e, t, d]) => (
          <div key={t} className="card p-4 text-center"><p className="text-2xl">{e}</p><p className="mt-1 text-sm font-bold">{t}</p><p className="text-xs text-white/55">{d}</p></div>
        ))}
      </section>

      {/* CATEGORIES */}
      <section className="mt-14">
        <h2 className="text-2xl font-extrabold sm:text-3xl">Browse by category</h2>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {categories.map((c) => (
            <Link key={c.name} href={`/shop?cat=${encodeURIComponent(c.name)}`} className="card p-5 transition hover:border-violet-400/50">
              <p className="text-3xl">{c.emoji}</p><p className="mt-2 font-bold">{c.name}</p><p className="text-sm text-white/55">{c.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* BEST SELLERS */}
      <section className="mt-14">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-extrabold sm:text-3xl">🔥 Best sellers</h2>
          <Link href="/shop" className="text-sm font-semibold text-violet-300">View all →</Link>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bestSellers.map((p) => <ProductCard key={p.slug} product={p} inStock={inStock(p.slug)} />)}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mt-16">
        <h2 className="text-center text-2xl font-extrabold sm:text-3xl">How it works</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[["1", "Pick your plan", "Choose the product and duration that fits your budget."], ["2", "Pay securely", "Card or bank transfer via Paystack — takes under a minute."], ["3", "Get it instantly", "Your account is delivered to your email and shown on your order page. Start using it immediately."]].map(([n, t, d]) => (
            <div key={n} className="card p-6 text-center">
              <p className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600 text-lg font-extrabold">{n}</p>
              <p className="mt-3 font-bold">{t}</p><p className="mt-1 text-sm text-white/60">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* REVIEWS */}
      <section className="mt-16">
        <h2 className="text-center text-2xl font-extrabold sm:text-3xl">What buyers say</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {REVIEWS.map((r) => (
            <figure key={r.name} className="card p-6">
              <p className="text-amber-300">{"★".repeat(r.stars)}</p>
              <blockquote className="mt-2 text-sm leading-relaxed text-white/75">“{r.text}”</blockquote>
              <figcaption className="mt-3 text-sm font-bold">{r.name}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto mt-16 max-w-3xl">
        <h2 className="text-center text-2xl font-extrabold sm:text-3xl">Frequently asked questions</h2>
        <div className="mt-6 space-y-3">
          {FAQS.map((f) => (
            <details key={f.q} className="card p-5">
              <summary className="cursor-pointer font-bold">{f.q}</summary>
              <p className="mt-2 text-sm leading-relaxed text-white/65">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-10 rounded-3xl bg-gradient-to-r from-violet-700 to-fuchsia-700 p-8 text-center">
          <h3 className="text-2xl font-extrabold">Ready to upgrade?</h3>
          <p className="mt-1 text-white/85">Join thousands of Nigerians already enjoying premium for less.</p>
          <Link href="/shop" className="mt-5 inline-block rounded-xl bg-white px-7 py-3 font-bold text-violet-800 transition hover:scale-[1.03]">Start Shopping →</Link>
        </div>
      </section>
    </div>
  );
}
