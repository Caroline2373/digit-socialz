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
import { smmStatus } from "@/lib/smm";
import { getSections, sectionVisible } from "@/lib/sections";
import {
  ArrowRightIcon,
  BoltIcon,
  EyeIcon,
  GridIcon,
  HeadsetIcon,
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
    a: "Automatically after payment is confirmed. Your details are sent to your account email and saved on your order page. We deliver by email and order page only, never by WhatsApp.",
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

const orangeBtn = "btn-primary max-w-full px-6 text-center text-sm";
const inverseBtn =
  "btn-inverse max-w-full px-6 text-center text-sm transition-opacity duration-150 hover:opacity-90";
const ghostBtn =
  "inline-flex min-h-12 max-w-full items-center justify-center gap-2 rounded-lg border border-line bg-raised px-6 text-center text-sm font-bold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]";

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
          <div key={i} className="space-y-3 rounded-xl border border-line bg-surface p-3">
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
  const [sections, productsVisible, customer, boostRaw] = await Promise.all([
    getSections(),
    sectionVisible("products"),
    getCurrentCustomer(),
    smmStatus().then((s) => s.enabled).catch(() => false),
  ]);
  const boostEnabled = boostRaw && sections.boost;
  // Products on hold: no catalogue fetch/render at all for
  // customers/guests (admin preview still sees the shelf).
  const [products, stock] = productsVisible
    ? await Promise.all([listProducts(), stockByVariant()])
    : [[], {} as Record<string, number>];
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
        alternateName: ["digitsocialz", "DigitSocialz"],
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
        alternateName: "digitsocialz",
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
      <section className="min-w-0 pt-9 sm:pt-11">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line/70 pb-3">
          <div className="min-w-0">
            <h2 className="ds-section-pill font-display">
              {title}
            </h2>
            {sub ? (
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {sub}
              </p>
            ) : null}
          </div>
          <Link
            href={shopHref(viewAllHref)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-bold text-accent hover:text-accent-strong"
          >
            View all <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-5 grid min-w-0 grid-cols-2 items-stretch gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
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
        <h2 className="font-display text-2xl font-bold leading-tight tracking-tight text-cream">
          Questions
        </h2>
        <div className="mt-5 divide-y divide-line rounded-xl border border-line bg-surface px-5">
          {(sections.products ? FAQS : FAQS.filter((f) => /data and airtime|wallet|payment methods/i.test(f.q))).map((f) => (
            <details key={f.q} className="group">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3.5 text-sm font-bold text-cream">
                {f.q}
                <span
                  aria-hidden="true"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line bg-tile text-base font-normal leading-none text-accent transition-transform duration-200 group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-4 text-sm leading-relaxed text-muted">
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
    /* Batch 3: max 4 quick actions in one row at 320px (was 5-6,
       two rows, Purchases truncating). Purchases/support stay in
       the bottom nav/More, drawer and support float. */
    const quickActions = [
      ...(sections.products ? [{ href: "/shop", label: "Shop", icon: GridIcon, external: false }] : []),
      ...(sections.vtu ? [{ href: "/services", label: "Data", icon: BoltIcon, external: false }] : []),
      ...(boostEnabled
        ? [{ href: "/boost", label: "Boost", icon: SparklesIcon, external: false }]
        : [{ href: "/account/purchases", label: "Purchases", icon: ReceiptIcon, external: false }]),
      { href: "/account/wallet", label: "Wallet", icon: WalletIcon, external: false },
    ];

    return (
      <div className="pb-4">
        {jsonLdScript}

        {/* Greeting + search */}
        <section className="pt-5 sm:pt-7">
          <h1 className="font-display text-2xl font-bold leading-tight tracking-tight text-cream">
            Welcome back{firstName ? `, ${firstName}` : ""}
          </h1>
          {sections.products && <HeroSearch locked={false} />}
        </section>

        {/* Wallet card — real balance on a themed surface card */}
        <section
          aria-label="Wallet"
          className="hero-card wallet-card mt-6 min-w-0 text-cream"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="wallet-label">
              <WalletIcon className="h-4 w-4 shrink-0 text-accent" /> Wallet balance</p>
          </div>
          <p
            className="wallet-balance money mt-3 max-w-full truncate"
          >
            {walletBalanceKobo === null
              ? "Being set up"
              : formatKobo(walletBalanceKobo)}
          </p>
          {walletBalanceKobo === null ? (
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
              Top-ups are on the way — Paystack checkout works as normal.
            </p>
          ) : null}
          <div className="wallet-actions wallet-actions-2">
            <Link href="/account/wallet" className={orangeBtn}>
              <PlusIcon className="h-4 w-4" /> Add money
            </Link>
            <Link href="/account/wallet#history" className="wallet-secondary">
              History
            </Link>
          </div>
        </section>

        {/* Dashboard stat cards */}
        <section aria-label="Dashboard" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Link href="/account/wallet" className="ds-stat ds-stat-navy">
            <span>Wallet balance</span>
            <b className="money">{walletBalanceKobo === null ? "—" : formatKobo(walletBalanceKobo)}</b>
            <small>Add fund anytime</small>
          </Link>
          {sections.vtu && (
          <Link href="/services" className="ds-stat ds-stat-purple">
            <span>Data &amp; airtime</span><b>Top up</b><small>All networks, instant</small>
          </Link>)}
          {boostEnabled && (
          <Link href="/boost" className="ds-stat ds-stat-orange">
            <span>Boost</span><b>Grow</b><small>Followers, likes &amp; views</small>
          </Link>)}
          <Link href="/account/purchases" className="ds-stat ds-stat-teal">
            <span>My orders</span><b>History</b><small>Deliveries stay saved</small>
          </Link>
        </section>

        {/* Service rows, catalogue-first */}
        <section aria-label="Services" className="mt-10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1">
            <h2 className="ds-section-pill font-display">Services</h2>
          </div>
          {sections.vtu && (
          <Link href="/services" className="ds-row">
            <span className="ds-row-icon"><BoltIcon className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-base font-bold text-cream">Data &amp; airtime — all networks</span>
              <span className="mt-0.5 block text-sm text-muted">MTN, Airtel, Glo and 9mobile plans at final prices, paid from your wallet.</span>
              <span className="mt-1 block text-sm font-semibold text-success">Available now</span>
            </span>
            <span className="btn-primary shrink-0 !px-4">Buy now</span>
          </Link>)}
          {boostEnabled && (
          <Link href="/boost" className="ds-row">
            <span className="ds-row-icon"><SparklesIcon className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-base font-bold text-cream">Boost — followers, likes &amp; views</span>
              <span className="mt-0.5 block text-sm text-muted">Instagram, TikTok, YouTube, X, Facebook and Telegram. Public link only.</span>
              <span className="mt-1 block text-sm font-semibold text-success">Available now</span>
            </span>
            <span className="btn-primary shrink-0 !px-4">Boost now</span>
          </Link>)}
          {sections.products && (
          <Link href="/shop" className="ds-row">
            <span className="ds-row-icon"><GridIcon className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-base font-bold text-cream">Premium accounts &amp; tools</span>
              <span className="mt-0.5 block text-sm text-muted">AI, editing, design and streaming accounts with stock and prices on every row.</span>
              <span className="mt-1 block text-sm font-semibold text-success">In stock</span>
            </span>
            <span className="btn-primary shrink-0 !px-4">View all</span>
          </Link>)}
        </section>

        {/* Circular quick actions */}
        <nav aria-label="Quick actions" className="pro-quick mt-6">
          <ul className="grid grid-cols-4 gap-1.5 sm:gap-4">
            {quickActions.map(({ href, label, icon: Icon, external }) => {
              const inner = (
                <>
                  <span className="icon-tile h-12 w-12 transition-transform duration-150 group-hover:scale-105 sm:h-14 sm:w-14">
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
            className="pro-chip-rail no-scrollbar mt-7 flex max-w-full snap-x gap-2 overflow-x-auto"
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

        {sections.products && products.length === 0 && (
          <div className="mt-10 rounded-xl border border-line bg-surface px-6 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
              <PackageIcon className="h-5 w-5" />
            </span>
            <p className="mt-4 font-display font-bold text-cream">
              The shelf is empty for a moment
            </p>
            <p className="mt-1 text-sm leading-relaxed text-muted">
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
          "",
          featured,
          "/shop",
        )}
        {productSection(
          "New on the shelf",
          "",
          newest,
          "/shop",
        )}
        {productSection(
          "Under ₦5,000",
          "",
          under5k,
          "/shop?sort=price-asc",
        )}

        {sections.vtu && (
        <section aria-label="Data and airtime" className="mt-12 pro-panel border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 max-w-xl">
              <h2 className="font-display text-2xl font-bold tracking-tight text-cream">Data &amp; airtime</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">MTN, Airtel, Glo and 9mobile data plans, plus airtime — paid from your balance, refunded automatically if delivery fails.</p>
            </div>
            <Link href="/services" className={orangeBtn}>Buy data or airtime <ArrowRightIcon className="h-4 w-4" /></Link>
          </div>
        </section>
        )}

        {boostEnabled && (
          <section aria-label="Boost" className="mt-6 pro-panel border border-accent/40 bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 max-w-xl">
                <h2 className="font-display text-2xl font-bold tracking-tight text-cream">Boost — followers, likes &amp; views</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">Boost Instagram, TikTok, YouTube, X, Facebook and Telegram from your wallet — public link only, never your password.</p>
              </div>
              <Link href="/boost" className="btn-ghost max-w-full px-6 text-center text-sm">Open Boost <ArrowRightIcon className="h-4 w-4" /></Link>
            </div>
          </section>
        )}

        {/* Trust strip */}
        <section
          aria-label="Why Digit Socialz"
          className="mt-12 grid gap-0 divide-y divide-line rounded-xl border border-line bg-surface px-5 py-2 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-2"
        >
          {[
            {
              icon: BoltIcon,
              title: "Automatic delivery",
              body: "Sent to your email and order page automatically after payment is confirmed.",
            },
            {
              icon: ShieldIcon,
              title: "Secure Paystack payment",
              body: "Card or bank transfer in naira. Your card details go to Paystack, never to us.",
            },
            {
              icon: HeadsetIcon,
              title: "Support by ticket",
              body: "Raise a ticket on the site and replies come there and by email — WhatsApp is a backup.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="flex gap-3.5 py-4 sm:px-4">
              <span className="icon-tile h-11 w-11">
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-cream">
                  {title}
                </h2>
                <p className="mt-0.5 text-sm leading-relaxed text-muted">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </section>

        {faqSection()}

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
      <section className="hero-card pro-hero mt-4 max-w-full text-cream shadow-pop sm:mt-6">
        <div className="grid min-w-0 gap-10 lg:grid-cols-[1.12fr_.88fr] lg:gap-12">
          <div className="min-w-0">
            <h1 className="max-w-2xl font-display text-2xl font-bold leading-[1.06] tracking-tight text-cream">
              {sections.products ? (<>
              The tools you reach for,{" "}
              <span className="text-accent">paid in naira</span> and{" "}
              <span className="text-accent">delivered automatically after payment</span>.
              </>) : (<>
              Data, airtime and Boost,{" "}
              <span className="text-accent">paid in naira</span> from{" "}
              <span className="text-accent">one wallet</span>.
              </>)}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
              {sections.products
                ? "AI, editing, design and streaming accounts without the dollar-card headache. Pay through Paystack and your login arrives by email and on your order page."
                : "Top up MTN, Airtel, Glo and 9mobile data and airtime, and grow your social accounts with Boost — paid from your wallet, refunded automatically if a delivery fails."}
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href={sections.products ? "/signup?next=/shop" : "/signup?next=/services"} className={orangeBtn}>
                Get started <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <a href="#how-it-works" className={ghostBtn}>
                How it works
              </a>
            </div>

            <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5"><BoltIcon className="h-4 w-4 text-accent" /> Automatic delivery</span>
              <span className="inline-flex items-center gap-1.5"><ShieldIcon className="h-4 w-4 text-accent" /> Secure Paystack payment</span>
              <span className="inline-flex items-center gap-1.5"><HeadsetIcon className="h-4 w-4 text-accent" /> Support by ticket</span>
            </p>
          </div>

          {/* What happens after you pay */}
          <aside className="min-w-0 self-start rounded-xl border border-line bg-raised p-5 sm:p-6 lg:mt-2">
            <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-cream">
              Your login lands in two places, and stays there
            </h2>
            <ul className="mt-5 space-y-4">
              {[
                {
                  icon: MailIcon,
                  title: "Your email inbox",
                  body: "Delivery is sent to the email on your account automatically after payment is confirmed.",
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
                    <span className="block font-display text-sm font-bold text-cream">
                      {title}
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-muted">
                      {body}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </section>

      {/* Service rows preview — sign in to buy, no prices for guests */}
      <section aria-label="Services" className="mt-6 space-y-3">
        <h2 className="ds-section-pill font-display">Services</h2>
        {sections.vtu && (
        <Link href="/signup?next=/services" className="ds-row">
          <span className="ds-row-icon"><BoltIcon className="h-6 w-6" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-base font-bold text-cream">Data &amp; airtime — all networks</span>
            <span className="mt-0.5 block text-sm text-muted">Top up any phone from one wallet. Sign in to see plans and final prices.</span>
          </span>
          <span className="btn-primary shrink-0 !px-4">Get started</span>
        </Link>)}
        {sections.boost && (
        <Link href="/signup?next=/boost" className="ds-row">
          <span className="ds-row-icon"><SparklesIcon className="h-6 w-6" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-base font-bold text-cream">Boost — followers, likes &amp; views</span>
            <span className="mt-0.5 block text-sm text-muted">Grow your social accounts from your wallet. Public link only, never your password.</span>
          </span>
          <span className="btn-primary shrink-0 !px-4">Get started</span>
        </Link>)}
      </section>

      {/* RAISED SECTIONS — themed raised panel, surface cards inside */}
      <div className="mt-6 max-w-full rounded-xl border border-line bg-raised px-4 py-10 text-cream sm:px-6 sm:py-12">
        <div className="min-w-0 sm:px-2">
          {/* Category cards — real catalogue categories + counts */}
          {categories.length > 0 && (
            <section id="categories" aria-label="Shop by category" className="scroll-mt-24 pb-12 sm:pb-14">
              <h2 className="font-display text-2xl font-bold leading-tight tracking-tight text-cream">Find your kind of tool</h2>
              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {categories.map((c) => {
                  const Icon = CATEGORY_ICONS[c] ?? PackageIcon;
                  const count = products.filter((p) => p.category === c).length;
                  return (
                    <Link key={c} href={shopHref(`/shop?category=${encodeURIComponent(c)}`)} className="group min-w-0 rounded-xl border border-line bg-surface p-5 transition-colors duration-150 hover:border-accent/60 active:scale-[.99]">
                      <span className="icon-tile h-11 w-11"><Icon className="h-5 w-5" /></span>
                      <span className="mt-4 block font-display text-base font-bold text-cream">{c}</span>
                      <span className="mt-1 block text-sm leading-relaxed text-muted">{CATEGORY_BLURBS[c] ?? "Accounts and plans, delivered automatically after payment."}</span>
                      <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-accent">{count} {count === 1 ? "product" : "products"} <ArrowRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" /></span>
                    </Link>
                  );
                })}
                <Link href={shopHref("/services")} className="group min-w-0 rounded-xl border border-line bg-surface p-5 transition-colors duration-150 hover:border-accent/60 active:scale-[.99]">
                  <span className="icon-tile h-11 w-11"><BoltIcon className="h-5 w-5" /></span>
                  <span className="mt-4 block font-display text-base font-bold text-cream">Data &amp; airtime</span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted">MTN, Airtel, Glo and 9mobile top-ups from your wallet.</span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-accent">Top up a phone <ArrowRightIcon className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" /></span>
                </Link>
              </div>
            </section>
          )}

          {/* How it works */}
          {sections.products && (
          <section id="how-it-works" className="scroll-mt-32">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 max-w-xl">
                <h2 className="font-display text-2xl font-bold leading-tight tracking-tight text-cream">
                  From payment to login, without chasing anybody
                </h2>
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: GridIcon,
                  title: "Browse and choose a plan",
                  body: "Create a free account, open the shelf, compare durations and warranty, and add the plan you want to your bag.",
                },
                {
                  icon: ReceiptIcon,
                  title: "You pay in naira",
                  body: "Choose a product and duration, then pay by card or bank transfer through Paystack — or from your wallet balance.",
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
                  className="min-w-0 rounded-xl border border-line bg-surface p-5"
                >
                  <span className="icon-tile h-11 w-11">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 font-display text-base font-bold text-cream">
                    {title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    {body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          )}
          <section className="mt-3">
            <div className="flex min-w-0 flex-col rounded-xl border border-line bg-inverse p-6 text-on-inverse sm:p-7">
              <span className="grid h-11 w-11 place-items-center rounded-full border border-on-inverse/20 text-on-inverse">
                <WalletIcon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-display text-2xl font-bold leading-snug tracking-tight">
                Keep a balance ready for the next top-up
              </h3>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-on-inverse/75">
                Fund your wallet once through Paystack, then pay for orders
                from your balance at checkout — handy when a plan is about
                to expire and you need the replacement fast.
              </p>
              <div className="mt-auto flex flex-wrap gap-2.5 pt-6">
                <Link href="/signup?next=/account/wallet" className={orangeBtn}>
                  Create account
                </Link>
              </div>
            </div>

          </section>

          {/* Locked shelf preview — names and logos only */}
          {sections.products && (products.length === 0 ? (
            <div className="mt-10 rounded-xl border border-line bg-surface px-6 py-14 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
                <PackageIcon className="h-5 w-5" />
              </span>
              <p className="mt-4 font-display font-bold text-cream">
                The shelf is empty for a moment
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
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
          ))}

          {/* Public VTU: data & airtime are open to every account */}
          {sections.vtu && (
          <section className="pt-12 sm:pt-14" aria-label="Data and airtime">
            <div className="min-w-0 rounded-xl border border-line bg-surface p-5 sm:p-8">
              <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-cream">
                Top up data and airtime from the same wallet
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                MTN, Airtel, Glo and 9mobile data bundles and airtime, paid
                from your wallet. If a delivery fails, your wallet is
                refunded automatically.
              </p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link href="/signup?next=/services" className={orangeBtn}>
                  Buy data &amp; airtime <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </section>
          )}
          {sections.boost && (
          <section className="pt-6" aria-label="Boost">
            <div className="min-w-0 rounded-xl border border-accent/40 bg-surface p-5 sm:p-8">
              <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-cream">
                Boost — followers, likes &amp; views
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
                Grow Instagram, TikTok, YouTube, X, Facebook and Telegram from your wallet — public link only, never your password.
              </p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link href="/signup?next=/boost" className={orangeBtn}>
                  Open Boost <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </section>
          )}

          {/* Guarantees — promises we control, not invented praise */}
          <section className="pt-12 sm:pt-14">
            <h2 className="font-display text-2xl font-bold leading-tight tracking-tight text-cream">
              What you are promised on every order
            </h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                {
                  icon: ShieldIcon,
                  title: "Replacement warranty",
                  body: "If access stops working inside the warranty period printed on the product page, we replace the account free. Raise a support ticket with your order ID and we take it from there.",
                },
                {
                  icon: BoltIcon,
                  title: "Automatic delivery",
                  body: "Delivery is automated after payment is confirmed — no waiting for office hours.",
                },
                {
                  icon: ReceiptIcon,
                  title: "A paper trail you can re-open",
                  body: "Every purchase, plan and delivered login stays in your account history, with a copy button beside each delivery — no digging through old chats.",
                },
                {
                  icon: HeadsetIcon,
                  title: "Support by ticket",
                  body: "Raise a ticket in your account and replies come there and by email — with WhatsApp as a backup. Include your order ID.",
                },
              ].map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="flex min-w-0 gap-3.5 rounded-xl border border-line bg-surface p-5"
                >
                  <span className="icon-tile h-11 w-11">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-cream">
                      {title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">
                      {body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {faqSection()}

          {/* Closing */}
          <section className="mt-12 flex min-w-0 flex-col items-start justify-between gap-6 rounded-xl border border-line bg-surface p-6 sm:p-8 lg:flex-row lg:items-center">
            <div className="min-w-0 max-w-xl">
              <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-cream">
                {sections.products ? "Still paying dollar prices for tools you use every day?" : "Ready to top up and grow?"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {sections.products
                  ? "Open a free account, check the naira price on the shelf, and let the shop deliver while you get on with your day."
                  : "Open a free account, fund your wallet once, and buy data, airtime and Boost in seconds."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link href={sections.products ? "/signup?next=/shop" : "/signup?next=/services"} className={inverseBtn}>
                {sections.products ? "Start shopping" : "Get started"} <ArrowRightIcon className="h-4 w-4" />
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
