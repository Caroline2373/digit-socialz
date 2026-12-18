import { Suspense } from "react";
import Link from "next/link";
import { Skeleton, SkeletonRegion } from "@/components/Skeleton";
import {
  SITE_NAME,
  WHATSAPP_DISPLAY,
  WHATSAPP_NUMBER,
  formatKobo,
  minPrice,
  publicProduct,
  whatsappLink,
} from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { listProducts, stockByVariant } from "@/lib/store";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getWalletBalanceKobo, walletOwnerId } from "@/lib/wallet";
import type { Product } from "@/lib/types";
import ProductCard from "@/components/ProductCard";
import HeroSearch from "@/components/HeroSearch";
import PromoCarousel from "@/components/PromoCarousel";
import ProductLogo from "@/components/ProductLogo";
import {
  ArrowRightIcon,
  BoltIcon,
  EyeIcon,
  GridIcon,
  HeadsetIcon,
  LockIcon,
  MailIcon,
  PackageIcon,
  PlusIcon,
  ReceiptIcon,
  ShieldIcon,
  SparklesIcon,
  WalletIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic"; // catalog + stock must be live (admin edits)

/**
 * Home, two faces from one server data flow (products + stock +
 * customer in parallel; wallet balance only when signed in):
 *
 * Signed in — an app home: greeting, search, wallet card with the
 * real balance, circular quick actions, pill category tabs, promo
 * carousel, then real-catalogue shelves (featured flag, newest,
 * under ₦5,000 members-only).
 *
 * Signed out — a landing: themed hero panel (surface + hero-wash),
 * then themed raised sections with surface cards. Every colour
 * follows data-theme via tokens — no fixed dark/cream halves.
 * The locked shelf preview shows names and logos only — no prices,
 * no stock counts, no threshold leaks past the sign-in wall.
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
    a: `Raise a support ticket from the Contact page (or My support in your account) with your order ID — WhatsApp is there as a backup. Every plan carries a replacement warranty for the period stated on its product page, and we will swap the account at no extra cost.`,
  },
  {
    q: "I have paid, but I cannot find my details. Where should I look?",
    a: `Start with the inbox and spam folder of the email on your account. The same details are also saved under My purchases and on the Track Order page (order ID plus email). If they are still missing, raise a support ticket and we will sort it out.`,
  },
  {
    q: "Is the account mine alone, or shared with other people?",
    a: "It varies by product, and we say so plainly on each product page before you pay — personal activation on your own email, your own profile, or login details provided by us.",
  },
  {
    q: "Can I buy data and airtime here too?",
    a: "Yes. Signed-in customers can buy MTN, Airtel, Glo and 9mobile data bundles and airtime from the Data & airtime page, paid from the wallet. If a delivery fails, the wallet is refunded automatically.",
  },
  {
    q: "How does the wallet work?",
    a: "Top up once through Paystack, then pay for products, data and airtime from your balance without re-entering card details. It is store credit for Digit Socialz only, and every top-up and payment stays in your wallet history.",
  },
];

const CATEGORY_BLURBS: Record<string, string> = {
  "AI Tools": "Chat, writing and research assistants for everyday work.",
  Editing: "Video and photo editing accounts for creators.",
  Design: "Design tools for graphics, brands and social content.",
  Streaming: "Music and video plans for your own screen time.",
};
const CATEGORY_ICONS: Record<string, typeof SparklesIcon> = {
  "AI Tools": SparklesIcon,
  Editing: BoltIcon,
  Design: GridIcon,
  Streaming: EyeIcon,
};

const orangeBtn =
  "inline-flex min-h-12 max-w-full items-center justify-center gap-2 rounded-full bg-accent px-6 text-center text-[15px] font-bold text-on-accent transition-colors duration-150 hover:bg-accent-strong active:scale-[.98]";
const inverseBtn =
  "btn-inverse max-w-full px-6 text-center text-[15px] transition-opacity duration-150 hover:opacity-90";
const ghostBtn =
  "inline-flex min-h-12 max-w-full items-center justify-center gap-2 rounded-full border border-line bg-raised px-6 text-center text-[15px] font-bold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]";
const ghostInverseBtn =
  "inline-flex min-h-12 max-w-full items-center justify-center gap-2 rounded-full border border-on-inverse/30 px-6 text-center text-[15px] font-bold text-on-inverse transition-colors duration-150 hover:border-accent/70 active:scale-[.98]";

/** Home skeleton (hero/search + shelves) shown while catalogue,
 *  stock and session load. In-page Suspense rather than a root
 *  loading.tsx: the root fallback stays null on purpose (it caused
 *  a full-page skeleton flash/ghosting on every navigation). */
function HomeSkeleton() {
  return (
    <SkeletonRegion label="Loading home" className="pt-5 sm:pt-7">
      <Skeleton className="h-4 w-36 rounded-full" />
      <Skeleton className="mt-3 h-11 w-[28rem] max-w-full" />
      <Skeleton className="mt-3 h-4 w-80 max-w-full" />
      <Skeleton className="mt-6 h-12 rounded-full" />
      <div className="mt-6 flex gap-2 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-3 rounded-[20px] border border-line bg-surface p-3">
            <Skeleton className="aspect-[4/3] w-full sm:aspect-[16/10]" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-11 w-full rounded-full" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const [products, stock, customer] = await Promise.all([
    listProducts(),
    stockByVariant(),
    getCurrentCustomer(),
  ]);
  const locked = !customer;

  /* Real wallet balance for the signed-in card, via the same
     server helper the account/wallet pages use. Null (wallet not
     set up yet, or a lookup failure) renders a "being set up"
     state instead of a made-up figure; it never blocks the page. */
  const walletBalanceKobo = customer
    ? await getWalletBalanceKobo(walletOwnerId(customer)).catch((e) => {
        console.error(
          "[home] getWalletBalanceKobo failed:",
          e instanceof Error ? e.message : e,
        );
        return null;
      })
    : null;
  const firstName = customer?.name?.trim().split(/\s+/)[0];

  const stockCount = (slug: string) => {
    const p = products.find((x) => x.slug === slug);
    if (!p) return 0;
    return p.variants
      .filter((v) => v.active)
      .reduce((s, v) => s + (stock[v.id] ?? 0), 0);
  };
  const categories = [...new Set(products.map((p) => p.category))];
  const shopHref = (path: string) =>
    locked ? `/login?next=${encodeURIComponent(path)}&reason=signin` : path;

  // Real-catalogue sections. Featured = featured flag only (no
  // backfill). New = newest first: Product does not expose
  // createdAt on seed data, so fall back to reversed catalogue
  // order (listProducts returns position/created_at ascending).
  const featured = products.filter((p) => p.featured).slice(0, 4);
  const createdAt = (p: Product) =>
    (p as Product & { createdAt?: string }).createdAt ?? "";
  const newest = [...products]
    .sort((a, b) =>
      createdAt(a) || createdAt(b)
        ? createdAt(b).localeCompare(createdAt(a))
        : products.indexOf(b) - products.indexOf(a),
    )
    .filter((p) => !featured.some((x) => x.slug === p.slug))
    .slice(0, 4);
  const under5k = [...products]
    .filter((p) => minPrice(p) > 0 && minPrice(p) < 5000)
    .filter((p) => ![...featured, ...newest].some((x) => x.slug === p.slug))
    .sort((a, b) => minPrice(a) - minPrice(b))
    .slice(0, 4);
  const shelfPreview = featured.length > 0 ? featured : products.slice(0, 4);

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
          "Digit Socialz sells AI tool, video-editing, design and streaming accounts priced in naira and delivered automatically to the buyer's email and order page, with replacement warranty.",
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
      <section className="min-w-0 pt-10 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[clamp(1.5rem,6vw,1.75rem)] font-bold leading-tight tracking-tight text-cream">
              {title}
            </h2>
            <p className="mt-1 text-[15px] leading-relaxed text-muted">
              {sub}
            </p>
          </div>
          <Link
            href={shopHref(viewAllHref)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[15px] font-bold text-accent hover:text-accent-strong"
          >
            View all <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-4 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {items.map((p, i) => (
            <ProductCard
              key={p.slug}
              product={publicProduct(p)}
              stockCount={stockCount(p.slug)}
              locked={locked}
              className={i < 8 ? "stagger-item" : ""}
              style={
                i < 8
                  ? ({ "--stagger-delay": `${i * 30}ms` } as React.CSSProperties)
                  : undefined
              }
            />
          ))}
        </div>
      </section>
    ) : null;

  const faqSection = () => {
    return (
      <section
        id="faq"
        className="mx-auto min-w-0 max-w-3xl scroll-mt-32 pt-12 sm:pt-14"
      >
        <h2 className="font-display text-[clamp(1.5rem,6vw,1.75rem)] font-bold leading-tight tracking-tight text-cream">
          Questions, answered plainly
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          The questions buyers actually send us, answered plainly.
        </p>
        <div className="mt-5 divide-y divide-line rounded-[24px] border border-line bg-surface px-5">
          {FAQS.map((f) => (
            <details key={f.q} className="group">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3.5 text-[15px] font-bold text-cream">
                {f.q}
                <span
                  aria-hidden="true"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line bg-tile text-base font-normal leading-none text-accent transition-transform duration-200 group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-4 text-[15px] leading-relaxed text-muted">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </section>
    );
  };

  const jsonLdScript = (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
      }}
    />
  );

  /* ============================================================
     SIGNED IN — app home
     ============================================================ */
  if (!locked) {
    const quickActions = [
      { href: "/shop", label: "Shop", icon: GridIcon, external: false },
      { href: "/services", label: "Data", icon: BoltIcon, external: false },
      { href: "/account/wallet", label: "Top up", icon: PlusIcon, external: false },
      { href: "/account", label: "Purchases", icon: ReceiptIcon, external: false },
      { href: "/account/support", label: "Support", icon: HeadsetIcon, external: false },
    ];

    return (
      <div className="pb-4">
        {jsonLdScript}

        {/* Greeting + search */}
        <section className="pt-5 sm:pt-7">
          <p className="eyebrow text-[11px] font-bold uppercase tracking-[.2em] text-accent">
            Digit Socialz
          </p>
          <h1 className="mt-1 font-display text-[clamp(1.75rem,7vw,2.25rem)] font-bold leading-tight tracking-tight text-cream">
            Welcome back{firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
            Your shelf, wallet and deliveries — all in one place.
          </p>
          <HeroSearch locked={false} />
        </section>

        {/* Wallet card — real balance on a themed surface card */}
        <section
          aria-label="Wallet"
          className="mt-6 min-w-0 rounded-[24px] border border-line bg-surface p-5 text-cream sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-[.18em] text-muted">
              <WalletIcon className="h-4 w-4 shrink-0 text-accent" /> Wallet balance
            </p>
            <span className="shrink-0 rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-bold text-muted">
              Top up with Paystack
            </span>
          </div>
          <p
            className={`money mt-2 max-w-full truncate font-extrabold leading-none tracking-tight text-cream ${
              walletBalanceKobo === null
                ? "text-[clamp(1.625rem,7vw,1.875rem)]"
                : "text-[clamp(2rem,10vw,2.625rem)]"
            }`}
          >
            {walletBalanceKobo === null
              ? "Being set up"
              : formatKobo(walletBalanceKobo)}
          </p>
          <p className="mt-2 max-w-md text-[15px] leading-relaxed text-muted">
            {walletBalanceKobo === null
              ? "Wallet top-ups are on the way — Paystack checkout works as normal in the meantime."
              : "Top up ahead of time, then pay from your balance at checkout without re-entering card details."}
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href="/account/wallet" className={orangeBtn}>
              <PlusIcon className="h-4 w-4" /> Add money
            </Link>
            <Link href="/account/wallet#history" className={ghostBtn}>
              History
            </Link>
            <Link href="/services" className={ghostBtn}>
              Data &amp; airtime
            </Link>
          </div>
        </section>

        {/* Circular quick actions */}
        <nav aria-label="Quick actions" className="mt-6">
          <ul className="grid grid-cols-5 gap-1.5 sm:gap-4">
            {quickActions.map(({ href, label, icon: Icon, external }) => {
              const inner = (
                <>
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-line bg-surface text-accent transition-colors duration-150 group-hover:border-accent/60 sm:h-14 sm:w-14">
                    <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                  </span>
                  <span className="w-full truncate text-center text-xs font-semibold text-cream">
                    {label}
                  </span>
                </>
              );
              const cls =
                "group flex w-full min-w-0 flex-col items-center gap-2 py-1 active:scale-[.98]";
              return (
                <li key={label} className="min-w-0">
                  {external ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className={cls}
                    >
                      {inner}
                    </a>
                  ) : (
                    <Link href={href} className={cls}>
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Pill category tabs — snap-scrolling, icon + label */}
        {categories.length > 0 && (
          <nav
            aria-label="Browse by category"
            className="no-scrollbar mt-7 flex max-w-full snap-x gap-2 overflow-x-auto pb-1"
          >
            <Link
              href="/shop"
              className="chip shrink-0 snap-start gap-2 rounded-full border-line bg-inverse px-4 font-bold text-on-inverse shadow-none hover:text-on-inverse active:scale-[.98]"
            >
              <GridIcon className="h-4 w-4" /> All products
            </Link>
            {categories.map((c) => {
              const Icon = CATEGORY_ICONS[c] ?? PackageIcon;
              return (
                <Link
                  key={c}
                  href={`/shop?category=${encodeURIComponent(c)}`}
                  className="chip shrink-0 snap-start gap-2 rounded-full border-line bg-surface px-4 text-cream shadow-none hover:border-accent/60 hover:bg-raised active:scale-[.98]"
                >
                  <Icon className="h-4 w-4 text-accent" /> {c}
                </Link>
              );
            })}
          </nav>
        )}

        <PromoCarousel locked={false} />

        {products.length === 0 && (
          <div className="mt-10 rounded-[24px] border border-line bg-surface px-6 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-line bg-tile text-accent">
              <PackageIcon className="h-5 w-5" />
            </span>
            <p className="mt-4 font-display font-bold text-cream">
              The shelf is empty for a moment
            </p>
            <p className="mt-1 text-[15px] leading-relaxed text-muted">
              Restocking is under way — WhatsApp us and we will point you to
              the next drop.
            </p>
            <a
              href={whatsappLink(
                "Hello Digit Socialz, what is coming back in stock?",
              )}
              target="_blank"
              rel="noreferrer"
              className={`${ghostBtn} mt-5`}
            >
              Ask on WhatsApp
            </a>
          </div>
        )}

        {productSection(
          "Featured on the shelf",
          "Start with these plans.",
          featured,
          "/shop",
        )}
        {productSection(
          "New on the shelf",
          "The latest additions to the catalogue.",
          newest,
          "/shop",
        )}
        {productSection(
          "Under ₦5,000",
          "Plans that start below five thousand naira.",
          under5k,
          "/shop?sort=price-asc",
        )}

        <section aria-label="Data and airtime" className="mt-12 rounded-[24px] border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 max-w-xl">
              <p className="section-label">Data &amp; airtime</p>
              <h2 className="mt-1.5 font-display text-[clamp(1.25rem,5vw,1.5rem)] font-bold tracking-tight text-cream">Top up a phone from your wallet</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted">MTN, Airtel, Glo and 9mobile data plans, plus airtime — paid from your balance, refunded automatically if delivery fails.</p>
            </div>
            <Link href="/services" className={orangeBtn}>Buy data or airtime <ArrowRightIcon className="h-4 w-4" /></Link>
          </div>
        </section>

        {/* Trust strip */}
        <section
          aria-label="Why Digit Socialz"
          className="mt-12 grid gap-0 divide-y divide-line rounded-[24px] border border-line bg-surface px-5 py-2 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-2"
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
              title: "Support tickets, real people",
              body: "Raise a ticket on the site and a real person replies there and by email — WhatsApp is a backup. Replacement warranty on every plan.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="flex gap-3.5 py-4 sm:px-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-tile text-accent">
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-[15px] font-bold text-cream">
                  {title}
                </h2>
                <p className="mt-0.5 text-[15px] leading-relaxed text-muted">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </section>

        {faqSection()}

        {/* Closing panel */}
        <section className="pt-12 sm:pt-14">
          <div className="min-w-0 rounded-[24px] border border-line bg-raised px-5 py-8 sm:px-8">
            <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="min-w-0 max-w-xl">
                <h2 className="font-display text-[clamp(1.5rem,6vw,1.875rem)] font-bold leading-snug tracking-tight text-cream">
                  Need another tool for the week?
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">
                  Check the shelf, pay from your wallet or with Paystack, and
                  let the shop deliver while you get on with your day.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Link href="/shop" className={orangeBtn}>
                  Browse products <ArrowRightIcon className="h-4 w-4" />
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

  /* ============================================================
     SIGNED OUT — landing: themed hero, then raised sections
     ============================================================ */
  return (
    <div className="pb-4">
      {jsonLdScript}

      {/* HERO — themed surface panel with hero-wash in both themes */}
      <section className="hero-wash mt-4 max-w-full rounded-[28px] border border-line bg-surface px-5 py-8 text-cream sm:mt-6 sm:px-8 sm:py-12">
        <div className="grid min-w-0 gap-10 lg:grid-cols-[1.12fr_.88fr] lg:gap-12">
          <div className="min-w-0">
            <p className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[.18em] text-accent">
              <BoltIcon className="h-3.5 w-3.5" /> Premium accounts · Paid in
              naira
            </p>
            <h1 className="mt-4 max-w-2xl font-display text-[clamp(2.125rem,9vw,3.375rem)] font-bold leading-[1.06] tracking-tight text-cream">
              The tools you reach for,{" "}
              <span className="text-accent">paid in naira</span> and{" "}
              <span className="text-accent">delivered instantly</span>.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
              AI, editing, design and streaming accounts without the
              dollar-card headache. Pay by card or bank transfer through
              Paystack, and your login arrives by email and on your order
              page — automatically, day or night, with a replacement
              warranty on every plan.
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href="/signup?next=/shop" className={orangeBtn}>
                Get started <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <a href="#how-it-works" className={ghostBtn}>
                How it works
              </a>
            </div>

            <HeroSearch locked />

            {categories.length > 0 && (
              <nav
                aria-label="Browse by category"
                className="no-scrollbar mt-6 flex max-w-full snap-x gap-2 overflow-x-auto pb-1"
              >
                {categories.map((c) => {
                  const Icon = CATEGORY_ICONS[c] ?? PackageIcon;
                  return (
                    <Link
                      key={c}
                      href={shopHref(
                        `/shop?category=${encodeURIComponent(c)}`,
                      )}
                      className="inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border border-line bg-raised px-4 text-[13px] font-semibold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]"
                    >
                      <Icon className="h-4 w-4 text-accent" /> {c}
                    </Link>
                  );
                })}
                <Link
                  href={shopHref("/shop")}
                  className="inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border border-line bg-raised px-4 text-[13px] font-semibold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]"
                >
                  <GridIcon className="h-4 w-4 text-accent" /> All products
                </Link>
              </nav>
            )}
          </div>

          {/* Genuine numbers only, from the live catalogue */}
          <dl className="mt-7 grid max-w-full grid-cols-3 divide-x divide-line rounded-[20px] border border-line bg-raised px-2 py-4 lg:col-span-2">
            {[
              { n: String(products.length), l: "Products on the shelf" },
              { n: String(categories.length), l: "Categories to browse" },
              { n: "4", l: "Networks for data & airtime" },
            ].map((x) => (
              <div key={x.l} className="flex min-w-0 flex-col px-3 text-center sm:px-5">
                <dt className="order-2 mt-1 block text-xs leading-snug text-muted">{x.l}</dt>
                <dd className="order-1 font-display text-2xl font-bold tracking-tight text-cream">{x.n}</dd>
              </div>
            ))}
          </dl>
          {shelfPreview.length > 0 && (
            <ul aria-label="Product preview" className="mt-3 flex max-w-full gap-2 overflow-x-auto pb-1 no-scrollbar lg:col-span-2">
              {shelfPreview.map((p) => (
                <li key={p.slug} className="flex shrink-0 items-center gap-2.5 rounded-full border border-line bg-raised py-1.5 pl-1.5 pr-4">
                  <ProductLogo name={p.name} logoUrl={(p as Product & {logoUrl?: string|null}).logoUrl} size="sm" className="!h-8 !w-8" />
                  <span className="max-w-[10rem] truncate text-sm font-semibold text-cream">{p.name}</span>
                </li>
              ))}
            </ul>
          )}

          {/* What happens after you pay */}
          <aside className="min-w-0 self-start rounded-[24px] border border-line bg-raised p-5 sm:p-6 lg:mt-2">
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-accent">
              After you pay
            </p>
            <h2 className="mt-2 font-display text-[clamp(1.25rem,5vw,1.375rem)] font-bold leading-snug tracking-tight text-cream">
              Your login lands in two places, and stays there
            </h2>
            <ul className="mt-5 space-y-4">
              {[
                {
                  icon: MailIcon,
                  title: "Your email inbox",
                  body: "Delivery is sent to the email on your account the moment payment is confirmed.",
                },
                {
                  icon: ReceiptIcon,
                  title: "Your order page",
                  body: "The same details stay under My purchases, ready to re-open and copy anytime.",
                },
                {
                  icon: ShieldIcon,
                  title: "Replacement warranty",
                  body: "If access stops working inside the period on the product page, we swap it free.",
                },
              ].map(({ icon: Icon, title, body }) => (
                <li key={title} className="flex gap-3.5">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-[15px] font-bold text-cream">
                      {title}
                    </span>
                    <span className="mt-0.5 block text-[15px] leading-relaxed text-muted">
                      {body}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex items-start gap-3 border-t border-line pt-5">
              <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <p className="min-w-0 text-[15px] leading-relaxed text-muted">
                Prices and stock open after a free sign-in, so every delivery
                is tied to an account you control.{" "}
                <Link
                  href="/signup?next=/shop"
                  className="font-bold text-accent hover:text-accent-strong"
                >
                  Create your account
                </Link>
              </p>
            </div>
          </aside>
        </div>
      </section>

      {/* RAISED SECTIONS — themed raised panel, surface cards inside */}
      <div className="mt-6 max-w-full rounded-[28px] border border-line bg-raised px-4 py-10 text-cream sm:px-6 sm:py-12">
        <div className="min-w-0 sm:px-2">
          {/* Category cards — real catalogue categories + counts */}
          {categories.length > 0 && (
            <section aria-label="Shop by category" className="pb-12 sm:pb-14">
              <p className="text-[11px] font-bold uppercase tracking-[.2em] text-accent">Shop by category</p>
              <h2 className="mt-2 font-display text-[clamp(1.75rem,7vw,2.25rem)] font-bold leading-tight tracking-tight text-cream">Find your kind of tool</h2>
              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {categories.map((c) => {
                  const Icon = CATEGORY_ICONS[c] ?? PackageIcon;
                  const count = products.filter((p) => p.category === c).length;
                  return (
                    <Link key={c} href={shopHref(`/shop?category=${encodeURIComponent(c)}`)} className="group min-w-0 rounded-[24px] border border-line bg-surface p-5 transition-colors duration-150 hover:border-accent/60 active:scale-[.99]">
                      <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-tile text-accent"><Icon className="h-5 w-5" /></span>
                      <span className="mt-4 block font-display text-base font-bold text-cream">{c}</span>
                      <span className="mt-1 block text-[15px] leading-relaxed text-muted">{CATEGORY_BLURBS[c] ?? "Accounts and plans, delivered automatically after payment."}</span>
                      <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-accent">{count} {count === 1 ? "product" : "products"} <ArrowRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" /></span>
                    </Link>
                  );
                })}
                <Link href={shopHref("/services")} className="group min-w-0 rounded-[24px] border border-line bg-surface p-5 transition-colors duration-150 hover:border-accent/60 active:scale-[.99]">
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-tile text-accent"><BoltIcon className="h-5 w-5" /></span>
                  <span className="mt-4 block font-display text-base font-bold text-cream">Data &amp; airtime</span>
                  <span className="mt-1 block text-[15px] leading-relaxed text-muted">MTN, Airtel, Glo and 9mobile top-ups from your wallet.</span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-accent">Top up a phone <ArrowRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" /></span>
                </Link>
              </div>
            </section>
          )}

          {/* How it works */}
          <section id="how-it-works" className="scroll-mt-32">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 max-w-xl">
                <p className="text-[11px] font-bold uppercase tracking-[.2em] text-accent">
                  How it works
                </p>
                <h2 className="mt-2 font-display text-[clamp(1.75rem,7vw,2.25rem)] font-bold leading-tight tracking-tight text-cream">
                  From payment to login, without chasing anybody
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-muted sm:text-base">
                  No “send proof of payment” dance and nobody to chase. The shop itself hands over your details.
                </p>
              </div>
              <Link href="/signup?next=/shop" className={inverseBtn}>
                Start shopping <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: GridIcon,
                  step: "Step one",
                  title: "Browse and choose a plan",
                  body: "Create a free account, open the shelf, compare durations and warranty, and add the plan you want to your bag.",
                },
                {
                  icon: ReceiptIcon,
                  step: "Step two",
                  title: "You pay in naira",
                  body: "Choose a product and duration, then pay by card or bank transfer through Paystack — or from your wallet balance.",
                },
                {
                  icon: BoltIcon,
                  step: "Step three",
                  title: "The shop delivers itself",
                  body: "As soon as payment is confirmed, stock is allocated to you automatically — at any hour, including weekends.",
                },
                {
                  icon: MailIcon,
                  step: "Step four",
                  title: "Your details stay saved",
                  body: "The login lands in your email and on your order page, and remains under My purchases whenever you need it again.",
                },
              ].map(({ icon: Icon, step, title, body }) => (
                <div
                  key={title}
                  className="min-w-0 rounded-[24px] border border-line bg-surface p-5"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-tile text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="mt-4 text-[11px] font-bold uppercase tracking-[.16em] text-faint">
                    {step}
                  </p>
                  <h3 className="mt-1 font-display text-base font-bold text-cream">
                    {title}
                  </h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted">
                    {body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Inverse contrast card + illustrative orders */}
          <section className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col rounded-[24px] border border-line bg-inverse p-6 text-on-inverse sm:p-7">
              <span className="grid h-11 w-11 place-items-center rounded-full border border-on-inverse/20 text-on-inverse">
                <WalletIcon className="h-5 w-5" />
              </span>
              <p className="mt-4 text-[11px] font-bold uppercase tracking-[.18em] text-on-inverse/75">
                Digit Socialz wallet
              </p>
              <h3 className="mt-2 font-display text-[clamp(1.5rem,6vw,1.625rem)] font-bold leading-snug tracking-tight">
                Keep a balance ready for the next top-up
              </h3>
              <p className="mt-2 max-w-md text-[15px] leading-relaxed text-on-inverse/75">
                Fund your wallet once through Paystack, then pay for orders
                from your balance at checkout — handy when a plan is about
                to expire and you need the replacement fast.
              </p>
              <div className="mt-auto flex flex-wrap gap-2.5 pt-6">
                <Link href="/signup?next=/account/wallet" className={orangeBtn}>
                  Create account
                </Link>
                <Link
                  href="/login?next=/account/wallet"
                  className={ghostInverseBtn}
                >
                  Log in
                </Link>
              </div>
            </div>

            <div className="min-w-0 rounded-[24px] border border-line bg-surface p-6 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-[clamp(1.25rem,5vw,1.375rem)] font-bold tracking-tight text-cream">
                    Orders, at a glance
                  </h3>
                  <p className="mt-1 max-w-sm text-[15px] leading-relaxed text-muted">
                    A preview of the statuses you will see — your real orders
                    appear here after sign-in.
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted">
                  Illustrative
                </span>
              </div>
              <ul className="mt-4 divide-y divide-line">
                {[
                  {
                    icon: SparklesIcon,
                    title: "AI tools plan",
                    sub: "Login saved to your purchases",
                    status: "Delivered",
                    pill: "border-success/40 bg-success/10 text-success",
                  },
                  {
                    icon: BoltIcon,
                    title: "Video editing plan",
                    sub: "Payment confirmed",
                    status: "Paid",
                    pill: "border-success/30 bg-success/5 text-success",
                  },
                  {
                    icon: EyeIcon,
                    title: "Streaming plan",
                    sub: "Waiting for payment confirmation",
                    status: "Pending payment",
                    pill: "border-pending/40 bg-pending/10 text-pending",
                  },
                ].map(({ icon: Icon, title, sub, status, pill }) => (
                  <li key={title} className="flex min-w-0 items-center gap-3.5 py-3.5">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-tile text-accent">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[15px] font-bold text-cream">
                        {title}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {sub}
                      </span>
                    </span>
                    <span
                      className={`min-w-0 max-w-[42%] shrink truncate rounded-full border px-2.5 py-1 text-[11px] font-bold ${pill}`}
                    >
                      {status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Locked shelf preview — names and logos only */}
          {products.length === 0 ? (
            <div className="mt-10 rounded-[24px] border border-line bg-surface px-6 py-14 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-line bg-tile text-accent">
                <PackageIcon className="h-5 w-5" />
              </span>
              <p className="mt-4 font-display font-bold text-cream">
                The shelf is empty for a moment
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[15px] leading-relaxed text-muted">
                Restocking is under way — WhatsApp us and we will point you
                to the next drop.
              </p>
              <a
                href={whatsappLink(
                  "Hello Digit Socialz, what is coming back in stock?",
                )}
                target="_blank"
                rel="noreferrer"
                className={`${inverseBtn} mt-5`}
              >
                Ask on WhatsApp
              </a>
            </div>
          ) : (
            productSection(
              "On the shelf right now",
              "Names are public. Prices and stock open after a free sign-in.",
              shelfPreview,
              "/shop",
            )
          )}

          {products.length > 0 && (
            <section className="mt-6 flex min-w-0 flex-col items-start gap-4 rounded-[24px] border border-line bg-surface p-5 sm:flex-row sm:items-center sm:p-6">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-accent/40 bg-tile text-accent">
                <LockIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-bold text-cream">
                  Sign in to see prices
                </h2>
                <p className="mt-0.5 text-[15px] leading-relaxed text-muted">
                  Registration is free, and your account doubles as the
                  drawer where every delivered login is kept.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Link href="/signup?next=/shop" className={inverseBtn}>
                  Create free account
                </Link>
                <Link
                  href="/login?next=/shop"
                  className={ghostBtn}
                >
                  Log in
                </Link>
              </div>
            </section>
          )}

          {/* Public VTU: data & airtime are open to every account */}
          <section className="pt-12 sm:pt-14" aria-label="Data and airtime">
            <div className="min-w-0 rounded-[24px] border border-line bg-surface p-5 sm:p-8">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.16em] text-accent">
                <BoltIcon className="h-3.5 w-3.5" /> Data &amp; airtime
              </p>
              <h2 className="mt-2 font-display text-[clamp(1.5rem,6vw,1.875rem)] font-bold leading-snug tracking-tight text-cream">
                Top up data and airtime from the same wallet
              </h2>
              <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
                MTN, Airtel, Glo and 9mobile data bundles and airtime, paid
                from your Digit Socialz wallet and delivered in seconds.
                If a delivery ever fails, your wallet is refunded
                automatically.
              </p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link href="/signup?next=/services" className={orangeBtn}>
                  Buy data &amp; airtime <ArrowRightIcon className="h-4 w-4" />
                </Link>
                <Link href="/login?next=/services" className={ghostBtn}>
                  Log in
                </Link>
              </div>
            </div>
          </section>

          {/* Guarantees — promises we control, not invented praise */}
          <section className="pt-12 sm:pt-14">
            <h2 className="font-display text-[clamp(1.5rem,6vw,1.75rem)] font-bold leading-tight tracking-tight text-cream">
              What you are promised on every order
            </h2>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
              We would rather make promises we control than display praise we
              cannot prove. These apply to every product in the shop.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                {
                  icon: ShieldIcon,
                  title: "Replacement warranty",
                  body: "If access stops working inside the warranty period printed on the product page, we replace the account free. Raise a support ticket with your order ID and we take it from there.",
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
                  title: "A person on your ticket",
                  body: "Support is a real conversation on your ticket, in your account and by email — with WhatsApp as a backup. Bring your order ID and we can see exactly what you bought.",
                },
              ].map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="flex min-w-0 gap-3.5 rounded-[24px] border border-line bg-surface p-5"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-tile text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-cream">
                      {title}
                    </h3>
                    <p className="mt-1 text-[15px] leading-relaxed text-muted">
                      {body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {faqSection()}

          {/* Closing */}
          <section className="mt-12 flex min-w-0 flex-col items-start justify-between gap-6 rounded-[24px] border border-line bg-surface p-6 sm:p-8 lg:flex-row lg:items-center">
            <div className="min-w-0 max-w-xl">
              <h2 className="font-display text-[clamp(1.5rem,6vw,1.875rem)] font-bold leading-snug tracking-tight text-cream">
                Still paying dollar prices for tools you use every day?
              </h2>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                Open a free account, check the naira price on the shelf, and
                let the shop deliver while you get on with your day.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/signup?next=/shop" className={inverseBtn}>
                Start shopping <ArrowRightIcon className="h-4 w-4" />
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
          </section>
        </div>
      </div>
    </div>
  );
}
