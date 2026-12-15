import Link from "next/link";
import { SITE_NAME, WHATSAPP_DISPLAY, WHATSAPP_NUMBER, publicProduct, whatsappLink } from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { listProducts, stockByVariant } from "@/lib/store";
import { getCurrentCustomer } from "@/lib/customer-auth";
import ProductCard from "@/components/ProductCard";
import ProductTile from "@/components/ProductTile";
import {
  ArrowRightIcon, BoltIcon, CheckIcon, GridIcon, HeadsetIcon, LockIcon,
  PackageIcon, ReceiptIcon, ShieldIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic"; // catalog + stock must be live (admin edits)

const FAQS = [
  { q: "How fast is delivery?", a: "Delivery is automatic. The moment your payment is confirmed, your account details are sent to your email address and shown on your order page — at any time of day or night. Delivery is by email + order page only." },
  { q: "Do I need an account to buy?", a: "Yes — sign in or register free to browse products and order. Your account keeps every purchase and delivered login in one place, ready to re-open anytime." },
  { q: "How do I pay?", a: "Securely with card or bank transfer via Paystack. We never see or store your card details." },
  { q: "What if my account stops working?", a: `Every product includes a replacement warranty for the period shown on its page. Message our WhatsApp support (${WHATSAPP_DISPLAY}) with your order ID and we will replace it free.` },
  { q: "I paid but didn't see my details. What now?", a: `Check the inbox (and spam folder) of your account email. You can also re-open the delivery anytime from My purchases, or on the Track Order page with your order ID + email. Still stuck? WhatsApp support (${WHATSAPP_DISPLAY}) can help.` },
  { q: "Are these shared or personal accounts?", a: "It depends on the product — each product page states exactly what you get (personal activation, your own profile, or login details) before you pay." },
];

export default async function Home() {
  const [products, stock, customer] = await Promise.all([
    listProducts(), stockByVariant(), getCurrentCustomer(),
  ]);
  const stockCount = (slug: string) => {
    const p = products.find((x) => x.slug === slug);
    if (!p) return 0;
    return p.variants.filter((v) => v.active).reduce((s, v) => s + (stock[v.id] ?? 0), 0);
  };
  const featured = [
    ...products.filter((p) => p.featured),
    ...products.filter((p) => !p.featured),
  ].slice(0, 8);
  const categories = [...new Set(products.map((p) => p.category))];
  const categoryCards = categories.map((name) => ({
    name,
    items: products.filter((p) => p.category === name),
  }));
  const inStockCount = products.filter((p) => stockCount(p.slug) > 0).length;
  const locked = !customer;

  const quickActions = [
    { href: "/shop", label: "Shop", icon: GridIcon },
    { href: "/account", label: "Purchases", icon: ReceiptIcon },
    { href: "/track", label: "Track order", icon: PackageIcon },
    { href: whatsappLink("Hi Digit Socialz! I need support."), label: "Support", icon: HeadsetIcon, external: true },
  ];


  // Structured data mirrors only what is rendered on this page (incl. the FAQ
  // below, verbatim) — no ratings, reviews or invented business details.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: `${SITE_URL}/icon.svg`,
        description:
          "Premium AI tools, CapCut Pro, design and streaming accounts at Nigerian prices, delivered instantly to your email and order page with replacement warranty.",
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          telephone: `+${WHATSAPP_NUMBER}`,
          url: whatsappLink("Hi Digit Socialz! I need support."),
          availableLanguage: ["en"],
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        url: SITE_URL,
        inLanguage: "en-GB",
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_URL}/#faq`,
        mainEntity: FAQS.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <div className="pt-4 sm:pt-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      {/* HERO */}
      <section className="grid items-stretch gap-4 lg:grid-cols-[1.05fr_.95fr] lg:gap-6">
        <div className="flex flex-col justify-center py-4 sm:py-8">
          <p className="inline-flex items-center gap-2.5 text-[11px] font-black uppercase tracking-[.22em] text-flame-400">
            <span className="h-[3px] w-7 rounded-full bg-gradient-to-r from-flame-500 to-amber-400" />
            Automated delivery · Open 24/7
            <span className="h-[3px] w-7 rounded-full bg-gradient-to-r from-amber-400 to-flame-500" />
          </p>
          <h1 className="mt-3 text-[38px] font-extrabold leading-[1.04] tracking-tight text-white sm:text-6xl">
            Premium accounts.
            <span className="block bg-gradient-to-r from-flame-400 via-flame-500 to-amber-400 bg-clip-text text-transparent">
              Delivered in seconds.
            </span>
          </h1>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-zinc-400 sm:text-lg">
            AI tools, CapCut Pro, design and streaming accounts at Nigerian prices.
            Sign in, pay securely, and your login lands in your email and purchases — instantly.
          </p>
          <div className="mt-7 flex flex-wrap gap-2.5">
            <Link href={locked ? "/signup?next=/shop" : "/shop"} className="btn-primary px-6 py-3.5 text-[15px]">
              {locked ? "Get started" : "Shop products"} <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <Link href="#how-it-works" className="btn-ghost px-6 py-3.5 text-[15px]">
              How it works <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-medium text-zinc-400">
            {["Instant email delivery", "Replacement warranty", "Paystack secure checkout"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <CheckIcon className="h-4 w-4 text-flame-400" /> {t}
              </li>
            ))}
          </ul>
        </div>

        {/* Gradient hero card */}
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-flame-700 via-flame-500 to-amber-500 p-6 shadow-glow sm:p-8">
          <span className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/20 blur-3xl" />
          <span className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-black/20 blur-3xl" />
          <div className="relative">
            <div className="flex items-center justify-between gap-3">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[.16em] text-white/85">
                <BoltIcon className="h-3.5 w-3.5" /> Instant delivery
              </p>
              <span className="rounded-full bg-black/20 px-3 py-1 text-[11px] font-bold text-white ring-1 ring-inset ring-white/25">
                {locked ? "Members only" : "You're in"}
              </span>
            </div>
            <p className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              {products.length} products
            </p>
            <p className="mt-1.5 text-sm font-medium text-white/85">
              {inStockCount} in stock right now · {categories.length} categories
            </p>
            <div className="mt-7 grid grid-cols-3 gap-2.5 text-center">
              {[
                ["24/7", "Auto delivery"],
                ["Email", "+ order page"],
                ["Warranty", "On every plan"],
              ].map(([big, small]) => (
                <div key={small} className="rounded-2xl bg-black/18 px-2 py-3 ring-1 ring-inset ring-white/20 backdrop-blur-sm">
                  <p className="text-sm font-extrabold text-white">{big}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-white/80">{small}</p>
                </div>
              ))}
            </div>
            <Link href={locked ? "/login?next=/shop" : "/shop"}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-extrabold text-zinc-950 shadow-card transition duration-300 hover:scale-[1.02] active:scale-95">
              {locked ? <><LockIcon className="h-4 w-4" /> Sign in to view products</> : <>Browse the shop <ArrowRightIcon className="h-4 w-4" /></>}
            </Link>
          </div>
        </div>
      </section>

      {/* QUICK ACTIONS */}
      <section className="mt-5 grid grid-cols-4 gap-2.5" aria-label="Quick actions">
        {quickActions.map(({ href, label, icon: Icon, external }) => {
          const cls = "group flex flex-col items-center gap-2 rounded-3xl border border-white/[.07] bg-panel px-2 py-4 text-center transition duration-300 hover:-translate-y-0.5 hover:border-flame-500/40 active:scale-[.97]";
          const inner = (
            <>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-flame-500/12 text-flame-400 ring-1 ring-inset ring-flame-500/20 transition duration-300 group-hover:bg-flame-500 group-hover:text-white">
                <Icon className="h-5 w-5" />
              </span>
              <span className="text-xs font-bold text-zinc-200">{label}</span>
            </>
          );
          return external ? (
            <a key={label} href={href} target="_blank" rel="noreferrer" className={cls}>{inner}</a>
          ) : (
            <Link key={label} href={href} className={cls}>{inner}</Link>
          );
        })}
      </section>

      {/* CREAM PANEL: categories + fresh listings */}
      <section className="mt-10 rounded-[2rem] bg-[#f6f0e4] px-4 py-8 text-zinc-950 shadow-card sm:px-7 sm:py-10">
        <p className="inline-flex items-center gap-2.5 text-[11px] font-black uppercase tracking-[.22em] text-flame-600">
          <span className="h-[3px] w-7 rounded-full bg-gradient-to-r from-flame-500 to-amber-400" />
          Browse by category
        </p>
        <h2 className="mt-3 max-w-xl text-[30px] font-extrabold leading-tight tracking-tight sm:text-4xl">
          Everything you need,{" "}
          <span className="bg-gradient-to-r from-flame-600 to-amber-500 bg-clip-text text-transparent">
            one account away.
          </span>
        </h2>

        {categoryCards.length > 0 && (
          <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {categoryCards.map(({ name, items }) => (
              <Link key={name} href={`/shop?cat=${encodeURIComponent(name)}`}
                className="group relative rounded-[1.6rem] bg-white p-4 pt-6 shadow-card ring-1 ring-black/[.04] transition duration-300 hover:-translate-y-1 hover:shadow-lift sm:p-5 sm:pt-7">
                <span className="absolute -top-0 left-4 flex -translate-y-1/2 sm:left-5">
                  {items.slice(0, 3).map((p, i) => (
                    <ProductTile key={p.slug} name={p.name} size="sm"
                      className={`h-9 w-9 rounded-full text-[11px] ring-2 ring-white ${i > 0 ? "-ml-2.5" : ""}`} />
                  ))}
                </span>
                <span className="flex items-start justify-between gap-2">
                  <span className="text-[15px] font-extrabold tracking-tight">{name}</span>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-zinc-950 text-white transition duration-300 group-hover:bg-flame-500">
                    <ArrowRightIcon className="h-3.5 w-3.5 -rotate-45 transition duration-300 group-hover:rotate-0" />
                  </span>
                </span>
                <span className="mt-1 line-clamp-1 block text-[13px] text-zinc-500">
                  {items.map((p) => p.name).slice(0, 3).join(" · ")}
                </span>
                <span className="mt-2.5 block text-xs font-extrabold text-flame-600">
                  {items.length} product{items.length === 1 ? "" : "s"}
                </span>
              </Link>
            ))}
          </div>
        )}

        <div className="mt-7 grid grid-cols-3 divide-x divide-black/[.07] rounded-[1.6rem] bg-white py-5 shadow-card ring-1 ring-black/[.04]">
          {[
            [String(products.length), "Products listed"],
            [String(inStockCount), "In stock now"],
            [String(categories.length), "Categories"],
          ].map(([big, small]) => (
            <div key={small} className="px-2 text-center">
              <p className="text-2xl font-extrabold tracking-tight sm:text-3xl">{big}</p>
              <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-zinc-500">{small}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-[24px] font-extrabold tracking-tight sm:text-3xl">Fresh listings</h2>
            <p className="mt-1 text-[13px] font-medium text-zinc-500">
              {locked ? "Sign in to see prices and buy." : "Live stock, delivered the moment you pay."}
            </p>
          </div>
          <Link href="/shop" className="inline-flex shrink-0 items-center gap-1 text-sm font-extrabold text-flame-600 transition hover:text-flame-500">
            See all <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>

        <div className="relative mt-4">
          <div className={`grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4 ${locked ? "pointer-events-none select-none" : ""}`}
            aria-hidden={locked}>
            {featured.map((p) => (
              <ProductCard key={p.slug} product={publicProduct(p)}
                stockCount={stockCount(p.slug)} locked={locked} />
            ))}
            {featured.length === 0 && (
              <div className="card col-span-full px-6 py-14 text-center">
                <p className="font-bold text-white">Products are being restocked</p>
                <p className="mt-1 text-sm text-zinc-500">Check back shortly, or ask us on WhatsApp.</p>
              </div>
            )}
          </div>
          {locked && featured.length > 0 && (
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center bg-gradient-to-t from-[#f6f0e4] via-[#f6f0e4]/90 to-transparent px-4 pb-2 pt-24 text-center">
              <span className="grid h-12 w-12 animate-floaty place-items-center rounded-full bg-gradient-to-br from-flame-500 to-amber-400 text-white shadow-glow">
                <LockIcon className="h-5 w-5" />
              </span>
              <p className="mt-3 text-lg font-extrabold tracking-tight text-zinc-950">Sign in to view products</p>
              <p className="mt-1 max-w-sm text-sm font-medium text-zinc-600">
                Prices, stock and checkout are for members. Registration is free and takes a minute.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <Link href="/signup?next=/shop" className="btn-primary px-6 py-3">Register free</Link>
                <Link href="/login?next=/shop" className="inline-flex items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-sm font-extrabold text-zinc-950 transition duration-300 hover:border-flame-500/60 active:scale-95">Log in</Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="mt-16 scroll-mt-32">
        <p className="eyebrow">How it works</p>
        <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Up and running in three steps</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            ["1", "Create your account", "Register free with your email — it keeps your purchases and delivered logins in one place."],
            ["2", "Pick a plan & pay", "Choose your product and duration, then pay securely by card or transfer via Paystack."],
            ["3", "Get it instantly", "Your login is delivered to your email, order page and My purchases — ready to copy."],
          ].map(([n, t, d]) => (
            <div key={n} className="group relative overflow-hidden rounded-[1.6rem] bg-gradient-to-br from-flame-700 via-flame-500 to-amber-500 p-6 shadow-glow transition duration-300 hover:-translate-y-1">
              <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/20 blur-2xl" />
              <p className="relative grid h-10 w-10 place-items-center rounded-full bg-black/25 text-sm font-black text-white ring-1 ring-inset ring-white/30">{n}</p>
              <p className="relative mt-4 font-extrabold tracking-tight text-white">{t}</p>
              <p className="relative mt-1.5 text-sm leading-relaxed text-white/85">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* TRUST */}
      <section className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="Why buy from Digit Socialz">
        {[
          { icon: BoltIcon, title: "Instant, automatic", desc: "No waiting on anyone. Payment confirmed = delivery sent, day or night." },
          { icon: ShieldIcon, title: "Warranty included", desc: "Free replacement if your account stops working within the warranty period." },
          { icon: LockIcon, title: "Secure checkout", desc: "Card and bank transfer through Paystack. We never see your card details." },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="card flex gap-4 p-5 transition duration-300 hover:border-flame-500/40">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-flame-500/12 text-flame-400 ring-1 ring-inset ring-flame-500/20">
              <Icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-extrabold text-white">{title}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-500">{desc}</p>
            </div>
          </div>
        ))}
      </section>

      {/* FAQ + CTA */}
      <section id="faq" className="mx-auto mt-16 max-w-3xl scroll-mt-32">
        <p className="eyebrow text-center">FAQ</p>
        <h2 className="mt-1.5 text-center text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Questions, answered</h2>
        <div className="card mt-7 divide-y divide-white/[.06] overflow-hidden">
          {FAQS.map((f) => (
            <details key={f.q} className="group px-5 py-4 transition hover:bg-white/[.02] sm:px-6">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-bold text-white sm:text-[15px]">
                {f.q}
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[.05] text-base font-normal leading-none text-flame-400 transition duration-300 group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">{f.a}</p>
            </details>
          ))}
        </div>

        <div className="relative mt-8 overflow-hidden rounded-[2rem] bg-gradient-to-br from-flame-700 via-flame-500 to-amber-500 px-6 py-10 text-center shadow-glow sm:px-10">
          <span className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full bg-white/20 blur-3xl" />
          <h3 className="relative text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Your next account is seconds away.</h3>
          <p className="relative mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/85">
            Register free, pick a plan, pay securely — delivery is automatic, day or night.
          </p>
          <div className="relative mt-6 flex flex-wrap justify-center gap-2.5">
            <Link href={locked ? "/signup?next=/shop" : "/shop"}
              className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-zinc-950 transition duration-300 hover:scale-[1.03] active:scale-95">
              {locked ? "Register free" : "Start shopping"} <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <a href={whatsappLink("Hi Digit Socialz! I have a question before buying.")} target="_blank" rel="noreferrer"
               className="inline-flex items-center rounded-full border border-white/40 px-6 py-3 text-sm font-bold text-white transition duration-300 hover:bg-white/10 active:scale-95">
              Ask on WhatsApp
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
