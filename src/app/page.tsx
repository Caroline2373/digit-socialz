import Link from "next/link";
import {
  SITE_NAME,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
  publicProduct,
  whatsappLink,
} from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { listProducts, stockByVariant } from "@/lib/store";
import { getCurrentCustomer } from "@/lib/customer-auth";
import ProductCard from "@/components/ProductCard";
import ProductTile from "@/components/ProductTile";
import HeroSearch from "@/components/HeroSearch";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  HeadsetIcon,
  LockIcon,
  MailIcon,
  ReceiptIcon,
  ShieldIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic"; // catalog + stock must be live (admin edits)

/**
 * Originality redesign — home page structure (deliberately unlike the
 * competitor reference): search-led hero → real-numbers trust strip →
 * alternating category rows → delivery timeline (plain list) → shelf
 * preview → guarantees → plain accordion FAQ → closing panel.
 * No floating hero card, marquee, tabbed blocks, tile/bento grids,
 * comparison table, numbered step cards or numbered FAQ.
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

const CATEGORY_COPY: Record<
  string,
  { heading: string; body: string; points: string[] }
> = {
  "AI Tools": {
    heading: "AI assistants for work that cannot wait",
    body: "Writing, research, code and images move faster with the paid tiers — higher limits, better models and priority access when the free queues are long. Pick a duration that matches the job, from a single month to a full year.",
    points: [
      "Higher usage limits than free plans",
      "Plans in naira, no dollar card needed",
      "Login saved in your purchases for re-use",
    ],
  },
  Editing: {
    heading: "Editing tools that keep up with your timeline",
    body: "Premium effects, clean exports without watermarks and AI shortcuts for captions and backgrounds. Whether you cut videos for clients or for your own page, the pro features are ready the moment your payment clears.",
    points: [
      "Watermark-free, high-resolution exports",
      "Works across phone and computer",
      "Replacement cover if access drops early",
    ],
  },
  Design: {
    heading: "Design software without the monthly sting",
    body: "Templates, stock assets, brand kits and the full creative suites, priced for Nigerian creators and small teams. Several options activate on your own email, so your files and projects stay yours.",
    points: [
      "Premium templates and asset libraries",
      "Options that activate on your own email",
      "Durations from one month upwards",
    ],
  },
  Streaming: {
    heading: "Films and music, minus the ad breaks",
    body: "Ad-free streaming in the quality your screen deserves, with your own profile where the product allows it. Pay in naira, sign in, and press play — no foreign card, no waiting for a seller to wake up.",
    points: [
      "Ad-free playback and offline downloads",
      "Your own profile on supported products",
      "Delivered automatically, day or night",
    ],
  },
};

function categoryCopy(name: string) {
  return (
    CATEGORY_COPY[name] ?? {
      heading: `${name}, ready when you are`,
      body: "Browse the current shelf, choose a duration that suits your budget, and receive your login automatically after payment — with warranty cover on every plan.",
      points: [
        "Naira pricing via Paystack",
        "Automatic delivery after payment",
        "Replacement warranty included",
      ],
    }
  );
}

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
  const featured = [
    ...products.filter((p) => p.featured),
    ...products.filter((p) => !p.featured),
  ].slice(0, 8);
  const categories = [...new Set(products.map((p) => p.category))];
  const categoryRows = categories.map((name) => ({
    name,
    items: products.filter((p) => p.category === name),
  }));
  const inStockCount = products.filter((p) => stockCount(p.slug) > 0).length;
  const locked = !customer;
  const shopHref = (path: string) =>
    locked ? `/login?next=${encodeURIComponent(path)}&reason=signin` : path;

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

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />

      {/* SEARCH-LED HERO — full-width, original geometric backdrop */}
      <section className="relative -mx-3.5 overflow-hidden border-b border-white/[.07] bg-gradient-to-b from-[#1d1108] via-[#120c07] to-transparent px-3.5 pb-12 pt-10 sm:-mx-6 sm:px-6 sm:pb-16 sm:pt-14">
        <div className="mx-auto max-w-3xl">
          <p className="text-[11px] font-black uppercase tracking-[.22em] text-flame-400">
            Digit Socialz · Nigeria
          </p>
          <h1 className="mt-3 text-[36px] font-bold leading-[1.08] text-white sm:text-6xl">
            The tools you already use,{" "}
            <span className="bg-gradient-to-r from-flame-400 via-flame-500 to-amber-400 bg-clip-text text-transparent">
              without the dollar-card headache.
            </span>
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-zinc-400 sm:text-lg">
            Search for the AI, editing, design or streaming account you need.
            Pay in naira, and your login arrives by email before you have put
            your phone down.
          </p>

          <HeroSearch locked={locked} />

          {categories.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold text-zinc-400">
                Popular shelves:
              </span>
              {categories.map((c) => (
                <Link
                  key={c}
                  href={shopHref(`/shop?cat=${encodeURIComponent(c)}`)}
                  className="chip"
                >
                  {c}
                </Link>
              ))}
            </div>
          )}

          <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-medium text-zinc-400">
            {[
              "Automatic delivery after payment",
              "Replacement warranty on every plan",
              "Paystack card & transfer",
            ].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <CheckIcon className="h-4 w-4 text-flame-400" /> {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* TRUST STRIP — live numbers only */}
      <section
        aria-label="Digit Socialz at a glance"
        className="border-b border-[#26201a] py-7"
      >
        <dl className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
          {[
            [String(products.length), "Products on the shelf"],
            [String(inStockCount), "In stock right now"],
            [String(categories.length), "Shelves to browse"],
            ["24/7", "Automatic delivery"],
          ].map(([big, small]) => (
            <div key={small} className="border-l-2 border-[#bf6026] pl-4">
              <dt className="order-2 mt-1 block text-[13px] font-medium text-zinc-400">
                {small}
              </dt>
              <dd className="font-display text-3xl font-bold text-white sm:text-4xl">
                {big}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[13px] font-medium text-zinc-400">
          Every order is covered by a replacement warranty, and a human answers
          on WhatsApp at{" "}
          <a
            href={whatsappLink("Hello Digit Socialz, I have a question.")}
            target="_blank"
            rel="noreferrer"
            className="font-bold text-flame-300 underline underline-offset-4 hover:text-flame-200"
          >
            {WHATSAPP_DISPLAY}
          </a>{" "}
          if anything goes wrong.
        </p>
      </section>

      {/* ALTERNATING CATEGORY ROWS */}
      <section id="categories" className="scroll-mt-32 py-12 sm:py-16">
        <h2 className="max-w-xl text-[28px] font-bold leading-tight text-white sm:text-4xl">
          Four shelves, stocked for how Nigerians actually work and unwind
        </h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-zinc-400">
          Each shelf below is live: the names and stock counts come straight
          from the shop, and prices open up once you sign in.
        </p>

        <div className="mt-10 space-y-12 sm:space-y-16">
          {categoryRows.map(({ name, items }, i) => {
            const copy = categoryCopy(name);
            const flip = i % 2 === 1;
            const rowInStock = items.filter(
              (p) => stockCount(p.slug) > 0,
            ).length;
            return (
              <article
                key={name}
                className="grid items-center gap-6 lg:grid-cols-2 lg:gap-12"
              >
                {/* Original visual panel: diagonal hatch + product initial tiles */}
                <div
                  className={`relative rounded-3xl border border-white/[.07] bg-gradient-to-br from-panel2 to-panel p-6 shadow-card sm:p-8 ${flip ? "lg:order-2" : ""}`}
                >
                  <div className="relative">
                    <p className="text-[11px] font-black uppercase tracking-[.2em] text-flame-400">
                      {name}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-3">
                      {items.slice(0, 6).map((p) => (
                        <span
                          key={p.slug}
                          className="flex items-center gap-2.5 rounded-lg border border-[#332a21] bg-[#080706] py-2 pl-2 pr-3.5"
                        >
                          <ProductTile name={p.name} size="sm" />
                          <span className="text-sm font-bold text-white">
                            {p.name}
                          </span>
                        </span>
                      ))}
                      {items.length === 0 && (
                        <span className="text-sm font-medium text-zinc-400">
                          Restocking — check back shortly.
                        </span>
                      )}
                    </div>
                    <p className="mt-5 text-[13px] font-semibold text-zinc-400">
                      {items.length} product{items.length === 1 ? "" : "s"}{" "}
                      listed · {rowInStock} in stock now
                    </p>
                  </div>
                </div>

                <div className={flip ? "lg:order-1" : ""}>
                  <h3 className="text-2xl font-bold leading-snug text-white sm:text-[28px]">
                    {copy.heading}
                  </h3>
                  <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-zinc-400">
                    {copy.body}
                  </p>
                  <ul className="mt-4 space-y-2 text-sm font-medium text-zinc-300">
                    {copy.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />{" "}
                        {pt}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={shopHref(`/shop?cat=${encodeURIComponent(name)}`)}
                    className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-flame-300 underline decoration-[#934a1e] decoration-2 underline-offset-8 hover:text-flame-200"
                  >
                    Browse the {name} shelf{" "}
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </article>
            );
          })}
          {categoryRows.length === 0 && (
            <p className="card px-6 py-12 text-center text-sm font-medium text-zinc-400">
              The shelves are being restocked. Ask us on WhatsApp and we will
              tell you what is coming.
            </p>
          )}
        </div>
      </section>

      {/* DELIVERY TIMELINE — plain list, no numbered cards */}
      <section
        id="delivery"
        className="scroll-mt-32 border-y border-[#26201a] py-12 sm:py-16"
      >
        <h2 className="text-[28px] font-bold leading-tight text-white sm:text-4xl">
          From payment to login, without chasing anybody
        </h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-zinc-400">
          There is no seller to wait for and no “send proof of payment” dance.
          The shop itself hands over your details.
        </p>
        <div className="mt-9 grid gap-8 md:grid-cols-3 md:gap-6">
          {[
            {
              icon: ReceiptIcon,
              title: "You pay in naira",
              body: "Choose a product and duration, then pay by card or bank transfer through Paystack. Your receipt comes from Paystack; your login comes from us.",
            },
            {
              icon: BoltIcon,
              title: "The shop delivers itself",
              body: "As soon as payment is confirmed, stock is allocated to you automatically — at any hour, including weekends and public holidays.",
            },
            {
              icon: MailIcon,
              title: "Your details stay saved",
              body: "The login lands in your email and on your order page, and it remains under My purchases whenever you need to copy it again.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="relative border-t border-[#332a21] pt-6">
              <span
                className="absolute -top-[7px] left-0 h-3.5 w-3.5 rotate-45 bg-flame-500"
                aria-hidden="true"
              />
              <Icon className="h-6 w-6 text-flame-400" />
              <h3 className="mt-3 text-lg font-bold text-white">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                {body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* SHELF PREVIEW */}
      <section className="py-12 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[28px] font-bold leading-tight text-white sm:text-4xl">
              On the shelf right now
            </h2>
            <p className="mt-2 text-[15px] text-zinc-400">
              {locked
                ? "Names and stock are public. Prices wait behind a free sign-in."
                : "Live stock — what you see is what can be delivered today."}
            </p>
          </div>
          <Link
            href={shopHref("/shop")}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-flame-300 underline decoration-[#934a1e] decoration-2 underline-offset-8 hover:text-flame-200"
          >
            Open the full shop <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>

        <div className="relative mt-7">
          <div
            className={`grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 ${locked ? "pointer-events-none select-none" : ""}`}
            aria-hidden={locked}
          >
            {featured.map((p) => (
              <ProductCard
                key={p.slug}
                product={publicProduct(p)}
                stockCount={stockCount(p.slug)}
                locked={locked}
              />
            ))}
            {featured.length === 0 && (
              <div className="card col-span-full px-6 py-14 text-center">
                <p className="font-bold text-white">
                  The shelf is empty for a moment
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  Restocking is under way — WhatsApp us and we will point you to
                  the next drop.
                </p>
              </div>
            )}
          </div>
          {locked && featured.length > 0 && (
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center bg-ink px-4 pb-2 pt-10 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-lg bg-flame-600 text-white">
                <LockIcon className="h-5 w-5" />
              </span>
              <p className="mt-3 font-display text-lg font-bold text-white">
                Sign in to see prices
              </p>
              <p className="mt-1 max-w-sm text-sm font-medium text-zinc-400">
                Registration is free, and your account doubles as the drawer
                where every delivered login is kept.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <Link
                  href="/signup?next=/shop"
                  className="btn-primary px-6 py-3"
                >
                  Create free account
                </Link>
                <Link href="/login?next=/shop" className="btn-ghost px-6 py-3">
                  Log in
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* GUARANTEES — honest promises instead of invented reviews */}
      <section className="border-y border-[#26201a] py-12 sm:py-16">
        <h2 className="max-w-xl text-[28px] font-bold leading-tight text-white sm:text-4xl">
          What you are promised on every order
        </h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-zinc-400">
          We would rather make promises we control than display praise we cannot
          prove. These four apply to every product in the shop.
        </p>
        <div className="mt-9 grid gap-x-10 gap-y-8 sm:grid-cols-2">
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
            <div key={title} className="flex gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-[#673416] bg-[#241309] text-flame-400">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-white">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* PLAIN ACCORDION FAQ */}
      <section
        id="faq"
        className="mx-auto max-w-3xl scroll-mt-32 py-12 sm:py-16"
      >
        <h2 className="text-[28px] font-bold leading-tight text-white sm:text-4xl">
          Before you ask us on WhatsApp
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">
          The questions buyers actually send us, answered plainly.
        </p>
        <div className="mt-8 divide-y divide-[#2a231c] border-y border-[#2a231c]">
          {FAQS.map((f) => (
            <details key={f.q} className="group py-1">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3 text-[15px] font-bold text-white">
                {f.q}
                <span
                  aria-hidden="true"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[#3d332a] text-base font-normal leading-none text-flame-400"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-4 text-sm leading-relaxed text-zinc-400">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* CLOSING PANEL */}
      <section className="pb-4">
        <div className="rounded-3xl border border-flame-500/30 bg-gradient-to-br from-[#241309] to-panel px-6 py-10 shadow-card sm:px-10">
          <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="text-2xl font-bold leading-snug text-white sm:text-3xl">
                Still paying dollar prices for tools you use every day?
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">
                Open a free account, check the naira price on the shelf, and let
                the shop deliver while you get on with your day.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href={locked ? "/signup?next=/shop" : "/shop"}
                className="btn-primary px-6 py-3.5"
              >
                {locked ? "Create free account" : "Browse the shelf"}{" "}
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <a
                href={whatsappLink(
                  "Hello Digit Socialz, I want to ask about a product.",
                )}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost px-6 py-3.5"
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
