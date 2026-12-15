import Link from "next/link";
import {
  SITE_NAME,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
  minPrice,
  publicProduct,
  whatsappLink,
} from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { listProducts, stockByVariant } from "@/lib/store";
import { getCurrentCustomer } from "@/lib/customer-auth";
import type { Product } from "@/lib/types";
import ProductCard from "@/components/ProductCard";
import HeroSearch from "@/components/HeroSearch";
import {
  ArrowRightIcon,
  BoltIcon,
  EyeIcon,
  GridIcon,
  HeadsetIcon,
  LockIcon,
  MailIcon,
  PackageIcon,
  ReceiptIcon,
  ShieldIcon,
  SparklesIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic"; // catalog + stock must be live (admin edits)

/**
 * Premium-fintech home (Slice B): subtle orange-to-dark hero panel
 * with search + main action, horizontal category chips, trust
 * strip, then real-catalogue sections — Popular right now
 * (featured flag only), New (newest first), Under \u20a65,000
 * (cheapest active variant). Signed-out visitors get a locked
 * preview with NO prices anywhere (the under-\u20a65,000 section is
 * members-only so its threshold never leaks past the wall);
 * delivery/guarantee/FAQ content is unchanged.
 */

const FAQS = [
  {
    q: "How soon will I get my login after paying?",
    a: "Straight away. Our system sends your details to your account email and saves them on your order page the moment Paystack confirms your payment — morning, afternoon or 2 a.m. We deliver by email and order page only, never by WhatsApp.",
  },
  {
    q: "Why do I need an account before I can see prices?",
    a: "Your free account is where your purchases live. It keeps every delivered login in one place so you can re-open it months later, and it means your delivery always goes to an email address you control.",
  },
  {
    q: "Which payment methods do you accept?",
    a: "Card and bank transfer through Paystack, in naira. Your card details go to Paystack, not to us — we never see or store them.",
  },
  {
    q: "What happens if the account stops working early?",
    a: `Message us on WhatsApp (${WHATSAPP_DISPLAY}) with your order ID. Every plan carries a replacement warranty for the period stated on its product page, and we will swap the account at no extra cost.`,
  },
  {
    q: "I have paid, but I cannot find my details. Where should I look?",
    a: `Start with the inbox and spam folder of the email on your account. The same details are also saved under My purchases and on the Track Order page (order ID plus email). If they are still missing, WhatsApp support on ${WHATSAPP_DISPLAY} will sort it out.`,
  },
  {
    q: "Is the account mine alone, or shared with other people?",
    a: "It varies by product, and we say so plainly on each product page before you pay — personal activation on your own email, your own profile, or login details provided by us.",
  },
];

const CATEGORY_ICONS: Record<string, typeof SparklesIcon> = {
  "AI Tools": SparklesIcon,
  Editing: BoltIcon,
  Design: GridIcon,
  Streaming: EyeIcon,
};

const primaryBtn =
  "btn-primary rounded-[12px] px-6 py-3.5 text-[15px] shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98]";
const ghostBtn =
  "btn-secondary btn-ghost rounded-[12px] border-[#2A2320] bg-[#161211] px-6 py-3.5 text-[15px] font-bold text-[#F7F2EE] shadow-none hover:border-[#F97316]/60 hover:bg-[#1E1917] active:scale-[.98]";

export default async function Home() {
  const [products, stock, customer] = await Promise.all([
    listProducts(),
    stockByVariant(),
    getCurrentCustomer(),
  ]);
  const stockCount = (slug: string) => {
    const p = products.find((x) => x.slug === slug);
    if (!p) return 0;
    return p.variants
      .filter((v) => v.active)
      .reduce((s, v) => s + (stock[v.id] ?? 0), 0);
  };
  const categories = [...new Set(products.map((p) => p.category))];
  const locked = !customer;
  const shopHref = (path: string) =>
    locked ? `/login?next=${encodeURIComponent(path)}&reason=signin` : path;

  // Real-catalogue sections. Popular = featured flag only (no
  // backfill). New = newest first: Product does not expose
  // createdAt yet, so fall back to reversed catalogue order
  // (listProducts returns position/created_at ascending).
  const popular = products.filter((p) => p.featured).slice(0, 4);
  const createdAt = (p: Product) =>
    (p as Product & { createdAt?: string }).createdAt ?? "";
  const newest = [...products]
    .sort((a, b) =>
      createdAt(a) || createdAt(b)
        ? createdAt(b).localeCompare(createdAt(a))
        : products.indexOf(b) - products.indexOf(a),
    )
    .filter((p) => !popular.some((x) => x.slug === p.slug))
    .slice(0, 4);
  const under5k = [...products]
    .filter((p) => minPrice(p) > 0 && minPrice(p) < 5000)
    .sort((a, b) => minPrice(a) - minPrice(b))
    .slice(0, 4);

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
          "Digit Socialz sells AI tool, video-editing, design and streaming accounts to customers in Nigeria, priced in naira and delivered automatically to the buyer's email and order page, with replacement warranty.",
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          telephone: `+${WHATSAPP_NUMBER}`,
          url: whatsappLink("Hello Digit Socialz, I need some help."),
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

  const productSection = (
    title: string,
    sub: string,
    items: Product[],
    viewAllHref: string,
  ) =>
    items.length > 0 ? (
      <section className="pt-10 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="section-title font-display text-[24px] font-bold leading-tight tracking-tight text-[#F7F2EE] sm:text-[28px]">
              {title}
            </h2>
            <p className="mt-1 text-sm text-[#B8ABA3]">{sub}</p>
          </div>
          <Link
            href={shopHref(viewAllHref)}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-[#F97316] hover:text-[#FDBA74]"
          >
            View all <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {items.map((p) => (
            <ProductCard
              key={p.slug}
              product={publicProduct(p)}
              stockCount={stockCount(p.slug)}
              locked={locked}
            />
          ))}
        </div>
      </section>
    ) : null;

  return (
    <div className="pb-4">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      {/* HERO — subtle orange-to-dark panel, no big orange block */}
      <section className="mt-4 overflow-hidden rounded-[16px] border border-[#2A2320] bg-gradient-to-br from-[#2A1A0E] via-[#161211] to-[#0B0908] px-5 py-8 sm:mt-6 sm:px-8 sm:py-12">
        <p className="eyebrow text-[11px] font-bold uppercase tracking-[.2em] text-[#F5B544]">
          Digit Socialz · Nigeria
        </p>
        <h1 className="mt-3 max-w-2xl font-display text-[34px] font-bold leading-[1.08] tracking-tight text-[#F7F2EE] sm:text-5xl">
          Premium tools, paid in naira,{" "}
          <span className="text-[#F97316]">delivered instantly.</span>
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[#B8ABA3] sm:text-base">
          AI, editing, design and streaming accounts without the dollar-card
          headache. Pay with Paystack and your login arrives by email and on
          your order page — automatically, day or night.
        </p>

        <HeroSearch locked={locked} />

        <div className="mt-5 flex flex-wrap gap-2.5">
          <Link
            href={locked ? "/signup?next=/shop" : "/shop"}
            className={primaryBtn}
          >
            {locked ? "Create free account" : "Browse products"}{" "}
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <a
            href={whatsappLink("Hello Digit Socialz, I have a question.")}
            target="_blank"
            rel="noreferrer"
            className={ghostBtn}
          >
            <HeadsetIcon className="h-4 w-4 text-[#F97316]" /> Ask on WhatsApp
          </a>
        </div>
      </section>

      {/* CATEGORY CHIPS — horizontal scroll, icon + label */}
      {categories.length > 0 && (
        <nav
          aria-label="Browse by category"
          className="no-scrollbar -mx-3.5 mt-5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0"
        >
          {categories.map((c) => {
            const Icon = CATEGORY_ICONS[c] ?? PackageIcon;
            return (
              <Link
                key={c}
                href={shopHref(`/shop?category=${encodeURIComponent(c)}`)}
                className="chip gap-2 rounded-full border-[#2A2320] bg-[#161211] px-4 text-[#F7F2EE] shadow-none hover:border-[#F97316]/60 hover:bg-[#1E1917] active:scale-[.98]"
              >
                <Icon className="h-4 w-4 text-[#F97316]" /> {c}
              </Link>
            );
          })}
          <Link
            href={shopHref("/shop")}
            className="chip gap-2 rounded-full border-[#2A2320] bg-[#161211] px-4 text-[#F7F2EE] shadow-none hover:border-[#F97316]/60 hover:bg-[#1E1917] active:scale-[.98]"
          >
            <GridIcon className="h-4 w-4 text-[#F97316]" /> All products
          </Link>
        </nav>
      )}

      {/* TRUST STRIP */}
      <section
        aria-label="Why Digit Socialz"
        className="card mt-5 grid gap-0 divide-y divide-[#2A2320] rounded-[16px] border-[#2A2320] [background:#161211] px-5 py-2 shadow-none sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-2"
      >
        {[
          {
            icon: BoltIcon,
            title: "Instant delivery",
            body: "Sent to your email and order page the moment payment is confirmed.",
          },
          {
            icon: ShieldIcon,
            title: "Secure Paystack payment",
            body: "Card or bank transfer in naira. Your card details go to Paystack, never to us.",
          },
          {
            icon: HeadsetIcon,
            title: "24/7 support",
            body: `A real person on WhatsApp at ${WHATSAPP_DISPLAY}, with replacement warranty on every plan.`,
          },
        ].map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex gap-3.5 py-4 sm:px-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-[#2A2320] bg-[#1E1917] text-[#F97316]">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold text-[#F7F2EE]">
                {title}
              </h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-[#B8ABA3]">
                {body}
              </p>
            </div>
          </div>
        ))}
      </section>

      {products.length === 0 && (
        <div className="card mt-10 rounded-[16px] border-[#2A2320] [background:#161211] px-6 py-14 text-center shadow-none">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] border border-[#2A2320] bg-[#1E1917] text-[#F97316]">
            <PackageIcon className="h-5 w-5" />
          </span>
          <p className="mt-4 font-display font-bold text-[#F7F2EE]">
            The shelf is empty for a moment
          </p>
          <p className="mt-1 text-sm text-[#B8ABA3]">
            Restocking is under way — WhatsApp us and we will point you to the
            next drop.
          </p>
          <a
            href={whatsappLink("Hello Digit Socialz, what is coming back in stock?")}
            target="_blank"
            rel="noreferrer"
            className={`${ghostBtn} mt-5`}
          >
            Ask on WhatsApp
          </a>
        </div>
      )}

      {productSection(
        "Popular right now",
        locked
          ? "Names are public. Prices open after a free sign-in."
          : "The featured picks on the shelf today.",
        popular,
        "/shop",
      )}

      {locked && products.length > 0 && (
        <section className="card mt-6 flex flex-col items-start gap-4 rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none sm:flex-row sm:items-center sm:p-6">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[12px] border border-[#F97316]/40 bg-[#1E1917] text-[#F97316]">
            <LockIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-[#F7F2EE]">
              Sign in to see prices
            </h2>
            <p className="mt-0.5 text-sm leading-relaxed text-[#B8ABA3]">
              Registration is free, and your account doubles as the drawer
              where every delivered login is kept.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/signup?next=/shop" className={primaryBtn}>
              Create free account
            </Link>
            <Link href="/login?next=/shop" className={ghostBtn}>
              Log in
            </Link>
          </div>
        </section>
      )}

      {productSection(
        "New on the shelf",
        "The latest additions to the catalogue.",
        newest,
        "/shop",
      )}

      {/* Members-only: the threshold itself is price information. */}
      {!locked &&
        productSection(
          "Under \u20a65,000",
          "Plans that start below five thousand naira.",
          under5k,
          "/shop",
        )}

      {/* HOW DELIVERY WORKS */}
      <section id="delivery" className="scroll-mt-32 pt-12 sm:pt-14">
        <h2 className="section-title font-display text-[24px] font-bold leading-tight tracking-tight text-[#F7F2EE] sm:text-[28px]">
          From payment to login, without chasing anybody
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#B8ABA3]">
          There is no seller to wait for and no &ldquo;send proof of
          payment&rdquo; dance. The shop itself hands over your details.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            {
              icon: ReceiptIcon,
              title: "You pay in naira",
              body: "Choose a product and duration, then pay by card or bank transfer through Paystack — or from your wallet.",
            },
            {
              icon: BoltIcon,
              title: "The shop delivers itself",
              body: "As soon as payment is confirmed, stock is allocated to you automatically — at any hour, including weekends.",
            },
            {
              icon: MailIcon,
              title: "Your details stay saved",
              body: "The login lands in your email and on your order page, and remains under My purchases whenever you need it again.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div
              key={title}
              className="card rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none"
            >
              <span className="grid h-11 w-11 place-items-center rounded-[12px] border border-[#2A2320] bg-[#1E1917] text-[#F97316]">
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 font-display text-base font-bold text-[#F7F2EE]">
                {title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#B8ABA3]">
                {body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* GUARANTEES — honest promises instead of invented reviews */}
      <section className="pt-12 sm:pt-14">
        <h2 className="section-title font-display text-[24px] font-bold leading-tight tracking-tight text-[#F7F2EE] sm:text-[28px]">
          What you are promised on every order
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#B8ABA3]">
          We would rather make promises we control than display praise we
          cannot prove. These apply to every product in the shop.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {[
            {
              icon: ShieldIcon,
              title: "Replacement warranty",
              body: "If access stops working inside the warranty period printed on the product page, we replace the account free. Send your order ID on WhatsApp and we take it from there.",
            },
            {
              icon: BoltIcon,
              title: "Delivery that does not sleep",
              body: "Fulfilment is automated, so a 2 a.m. payment gets the same instant delivery as a midday one. No waiting for office hours.",
            },
            {
              icon: ReceiptIcon,
              title: "A paper trail you can re-open",
              body: "Every purchase, plan and delivered login stays in your account history, with a copy button beside each delivery — no digging through old chats.",
            },
            {
              icon: HeadsetIcon,
              title: "A person on WhatsApp",
              body: `Support is a real conversation at ${WHATSAPP_DISPLAY}, not a ticket queue. Bring your order ID and we can see exactly what you bought.`,
            },
          ].map(({ icon: Icon, title, body }) => (
            <div
              key={title}
              className="card flex gap-3.5 rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-[#2A2320] bg-[#1E1917] text-[#F97316]">
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[#F7F2EE]">
                  {title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[#B8ABA3]">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-32 pt-12 sm:pt-14">
        <h2 className="section-title font-display text-[24px] font-bold leading-tight tracking-tight text-[#F7F2EE] sm:text-[28px]">
          Before you ask us on WhatsApp
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#B8ABA3]">
          The questions buyers actually send us, answered plainly.
        </p>
        <div className="mt-5 divide-y divide-[#2A2320] rounded-[16px] border border-[#2A2320] bg-[#161211] px-5">
          {FAQS.map((f) => (
            <details key={f.q} className="group">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3.5 text-[15px] font-bold text-[#F7F2EE]">
                {f.q}
                <span
                  aria-hidden="true"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] border border-[#2A2320] bg-[#1E1917] text-base font-normal leading-none text-[#F97316]"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-4 text-sm leading-relaxed text-[#B8ABA3]">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* CLOSING PANEL */}
      <section className="pt-12 sm:pt-14">
        <div className="rounded-[16px] border border-[#2A2320] bg-gradient-to-br from-[#2A1A0E] via-[#161211] to-[#0B0908] px-5 py-8 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-[#F7F2EE] sm:text-3xl">
                Still paying dollar prices for tools you use every day?
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-[#B8ABA3]">
                Open a free account, check the naira price on the shelf, and
                let the shop deliver while you get on with your day.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href={locked ? "/signup?next=/shop" : "/shop"}
                className={primaryBtn}
              >
                {locked ? "Create free account" : "Browse products"}{" "}
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <a
                href={whatsappLink(
                  "Hello Digit Socialz, I want to ask about a product.",
                )}
                target="_blank"
                rel="noreferrer"
                className={ghostBtn}
              >
                Ask on WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
