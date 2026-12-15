import Link from "next/link";
import { WHATSAPP_DISPLAY, formatNgn, minPrice, publicProduct, whatsappLink } from "@/lib/data";
import { listProducts, stockByVariant } from "@/lib/store";
import ProductCard from "@/components/ProductCard";
import ProductTile from "@/components/ProductTile";
import {
  ArrowRightIcon, BoltIcon, CheckIcon, LockIcon, MailIcon, ShieldIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic"; // catalog + stock must be live (admin edits)

const FAQS = [
  { q: "How fast is delivery?", a: "Delivery is automatic. The moment your payment is confirmed, your account details are sent to your email address and shown on your order page — at any time of day or night. Delivery is by email + order page only." },
  { q: "How do I pay?", a: "Securely with card or bank transfer via Paystack. We never see or store your card details." },
  { q: "Do I need an account to buy?", a: "No — guest checkout works. Creating a free account lets you see your full order history and re-open past deliveries anytime from your account page." },
  { q: "What if my account stops working?", a: `Every product includes a replacement warranty for the period shown on its page. Message our WhatsApp support (${WHATSAPP_DISPLAY}) with your order ID and we will replace it free.` },
  { q: "I paid but didn't see my details. What now?", a: `Check the inbox (and spam folder) of the email you paid with. You can also re-open the delivery anytime from your account, or on the Track Order page with your order ID + email. Still stuck? WhatsApp support (${WHATSAPP_DISPLAY}) can help.` },
  { q: "Are these shared or personal accounts?", a: "It depends on the product — each product page states exactly what you get (personal activation, your own profile, or login details) before you pay." },
];

const TRUST = [
  { icon: BoltIcon, title: "Instant delivery", desc: "Automatic email + order-page delivery after payment, 24/7." },
  { icon: ShieldIcon, title: "Warranty included", desc: "Free replacement if your account stops working in the warranty period." },
  { icon: LockIcon, title: "Secure payment", desc: "Card and bank transfer through Paystack." },
  { icon: MailIcon, title: "Order history", desc: "Create an account to re-open past orders and deliveries anytime." },
];

export default async function Home() {
  const [products, stock] = await Promise.all([listProducts(), stockByVariant()]);
  const inStock = (slug: string) => {
    const p = products.find((x) => x.slug === slug)!;
    return p.variants.some((v) => v.active && (stock[v.id] ?? 0) > 0);
  };
  // Featured products lead; the rest follow in catalog order.
  const featured = [
    ...products.filter((p) => p.featured),
    ...products.filter((p) => !p.featured),
  ].slice(0, 6);
  const categories = [...new Set(products.map((p) => p.category))].map((name) => ({
    name,
    count: products.filter((p) => p.category === name).length,
    examples: products.filter((p) => p.category === name).map((p) => p.name).slice(0, 3).join(" · "),
  }));

  return (
    <div>
      {/* HERO */}
      <section className="grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:py-20">
        <div>
          <p className="eyebrow">Automated delivery · Open 24/7</p>
          <h1 className="mt-3 text-4xl font-bold leading-[1.08] tracking-tight text-zinc-950 sm:text-5xl">
            Premium accounts at Nigerian prices, delivered in seconds.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-zinc-500 sm:text-lg">
            AI tools, CapCut Pro, design and streaming accounts. Pay with card or transfer —
            your login is delivered to your email and order page automatically.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/shop" className="btn-accent px-6 py-3">
              Shop products <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link href="/account" className="btn-ghost px-6 py-3">My orders</Link>
          </div>
          <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-600">
            {["Instant email delivery", "Replacement warranty", "Paystack secure checkout"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <CheckIcon className="h-4 w-4 text-emerald-700" /> {t}
              </li>
            ))}
          </ul>
        </div>

        {/* Live catalog preview */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
            <p className="text-sm font-semibold text-zinc-950">Available now</p>
            <Link href="/shop" className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
              View all <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>
          <ul className="divide-y divide-zinc-100">
            {featured.slice(0, 4).map((p) => (
              <li key={p.slug}>
                <Link href={`/product/${p.slug}`} className="flex items-center gap-3.5 px-5 py-3.5 transition hover:bg-zinc-50">
                  <ProductTile name={p.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-zinc-950">{p.name}</span>
                    <span className="block text-xs text-zinc-500">
                      {p.category} · {inStock(p.slug) ? "In stock" : "Sold out"}
                    </span>
                  </span>
                  <span className="text-sm font-bold text-zinc-950">{formatNgn(minPrice(p))}</span>
                </Link>
              </li>
            ))}
            {featured.length === 0 && (
              <li className="px-5 py-8 text-center text-sm text-zinc-500">Products are being restocked — check back shortly.</li>
            )}
          </ul>
          <p className="border-t border-zinc-100 bg-zinc-50 px-5 py-3 text-xs leading-relaxed text-zinc-500">
            Prices in naira, set by the store. Delivery goes to your email + order page only;
            WhatsApp ({WHATSAPP_DISPLAY}) is for support.
          </p>
        </div>
      </section>

      {/* TRUST */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Why buy from Digit Socialz">
        {TRUST.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="card p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <Icon className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-zinc-950">{title}</p>
            <p className="mt-1 text-sm leading-relaxed text-zinc-500">{desc}</p>
          </div>
        ))}
      </section>

      {/* CATEGORIES */}
      {categories.length > 0 && (
        <section className="mt-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Categories</p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950">Browse by category</h2>
            </div>
            <Link href="/shop" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-700">
              All products <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {categories.map((c) => (
              <Link key={c.name} href={`/shop?cat=${encodeURIComponent(c.name)}`}
                className="card group p-5 transition hover:border-zinc-300">
                <p className="font-semibold text-zinc-950">{c.name}</p>
                <p className="mt-1 line-clamp-1 text-sm text-zinc-500">{c.examples}</p>
                <p className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
                  {c.count} product{c.count === 1 ? "" : "s"}
                  <ArrowRightIcon className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* FEATURED */}
      <section className="mt-16">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Catalog</p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-950">Featured products</h2>
          </div>
          <Link href="/shop" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-700">
            View all <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
          {featured.map((p) => <ProductCard key={p.slug} product={publicProduct(p)} inStock={inStock(p.slug)} />)}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mt-20">
        <p className="eyebrow text-center">How it works</p>
        <h2 className="mt-1.5 text-center text-2xl font-bold tracking-tight text-zinc-950">Three steps, under a minute</h2>
        <div className="mx-auto mt-7 grid max-w-4xl gap-3 sm:grid-cols-3">
          {[
            ["1", "Pick your plan", "Choose the product and duration that fits your budget."],
            ["2", "Pay securely", "Card or bank transfer via Paystack. Guest checkout or with an account."],
            ["3", "Get it instantly", "Your login is delivered to your email and shown on your order page, ready to copy."],
          ].map(([n, t, d]) => (
            <div key={n} className="card p-6">
              <p className="grid h-9 w-9 place-items-center rounded-full bg-zinc-950 text-sm font-bold text-white">{n}</p>
              <p className="mt-3.5 font-semibold text-zinc-950">{t}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-500">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto mt-20 max-w-3xl">
        <p className="eyebrow text-center">FAQ</p>
        <h2 className="mt-1.5 text-center text-2xl font-bold tracking-tight text-zinc-950">Frequently asked questions</h2>
        <div className="card mt-7 divide-y divide-zinc-100 overflow-hidden">
          {FAQS.map((f) => (
            <details key={f.q} className="group px-5 py-4 sm:px-6">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-semibold text-zinc-950 sm:text-[15px]">
                {f.q}
                <span className="text-lg font-normal leading-none text-zinc-400 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-500">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-8 rounded-3xl bg-emerald-800 px-6 py-10 text-center sm:px-10">
          <h3 className="text-2xl font-bold tracking-tight text-white">Ready when you are.</h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-emerald-100">
            Pick a plan, pay securely, and your account is delivered automatically — day or night.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/shop" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50">
              Start shopping <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <a href={whatsappLink("Hi Digit Socialz! I have a question before buying.")} target="_blank" rel="noreferrer"
               className="inline-flex items-center rounded-xl border border-emerald-300/50 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700">
              Ask on WhatsApp
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
