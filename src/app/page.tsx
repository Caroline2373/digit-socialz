import { Suspense } from "react";
import Link from "next/link";
import { Skeleton, SkeletonRegion } from "@/components/Skeleton";
import { SITE_NAME, TELEGRAM_SUPPORT_USERNAME, formatKobo, minPrice, telegramSupportLink } from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { listProducts, stockByVariant } from "@/lib/store";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getWalletBalanceKobo, walletOwnerId } from "@/lib/wallet";
import { smmStatus } from "@/lib/smm";
import { smsStatus } from "@/lib/sms-verification";
import { getSections, sectionVisible } from "@/lib/sections";
import { ArrowRightIcon, BoltIcon, GridIcon, HeadsetIcon, PackageIcon, ReceiptIcon, ShieldIcon, SparklesIcon, WalletIcon } from "@/components/icons";
import ProductLogo from "@/components/ProductLogo";

export const dynamic = "force-dynamic";
export const metadata = { alternates: { canonical: "/" } };

/* Design v28: catalogue-first structure — banner, dashboard stat
   cards (signed in), then one section per category with spacious
   rows (icon, title, stock/availability, price, action), how-to-buy
   panel and FAQ. Identity/copy original, exact logo in header.
   Launch state: Products hidden, Data & airtime + Boost front.
   Guests see rows with no prices; buying requires sign-in. */

const FAQS = [
  { q: "What is Digit Socialz?", a: "Digit Socialz (digitsocialz.com.ng) is an online service for data and airtime top-ups and social media Boost, paid from a wallet in naira, with support by ticket and Telegram. Its brand line is Connected to Everything." },
  { q: "How soon will I get my delivery after paying?", a: "Automatically after payment is confirmed. Data and airtime go straight to the phone number; Boost starts on the public link you gave; product logins are sent to your account email and saved on your order page." },
  { q: "Which payment methods do you accept?", a: "Card and bank transfer through Paystack, in naira, or your Digit Socialz wallet balance. Your card details go to Paystack, not to us." },
  { q: "How does the wallet work?", a: "Top up once through Paystack, then pay for data, airtime, Boost and products from your balance. Every top-up and payment stays in your wallet history, and a failed delivery is refunded to the wallet automatically." },
  { q: "What if something goes wrong with my order?", a: "Raise a support ticket from the Contact page with your order ID — Telegram chat is also available." },
];

function HomeSkeleton() {
  return (
    <SkeletonRegion label="Loading home" className="pt-5">
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="mt-6 space-y-3">{[0,1,2,3].map(i=><Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>
    </SkeletonRegion>
  );
}
export default function Home(){return <Suspense fallback={<HomeSkeleton/>}><HomeContent/></Suspense>;}

async function HomeContent(){
  const [sections, productsVisible, customer, boostRaw, smsRaw] = await Promise.all([
    getSections(), sectionVisible("products"), getCurrentCustomer(),
    smmStatus().then(s=>s.enabled).catch(()=>false),
    smsStatus().then(s=>s.enabled).catch(()=>false),
  ]);
  const boostEnabled = boostRaw && sections.boost;
  const smsEnabled = smsRaw && sections.sms;
  const [products, stock] = productsVisible ? await Promise.all([listProducts(), stockByVariant()]) : [[], {} as Record<string,number>];
  const locked = !customer;
  const walletBalanceKobo = customer ? await getWalletBalanceKobo(walletOwnerId(customer)).catch(()=>null) : null;
  const firstName = customer?.name?.trim().split(/\s+/)[0];
  const gate = (path:string)=> locked ? `/login?next=${encodeURIComponent(path)}&reason=signin` : path;
  const stockCount=(slug:string)=>{const p=products.find(x=>x.slug===slug);return p?p.variants.filter(v=>v.active).reduce((s,v)=>s+(stock[v.id]??0),0):0;};
  const categories=[...new Set(products.map(p=>p.category))];

  const jsonLd={"@context":"https://schema.org","@graph":[
    {"@type":"Organization","@id":`${SITE_URL}/#organization`,name:SITE_NAME,alternateName:["digitsocialz","digitsocialz.com.ng"],slogan:"Connected to Everything.",description:"Digit Socialz is an online service for data and airtime top-ups and social media Boost, paid from a wallet in naira, with support by ticket and Telegram.",url:SITE_URL,logo:`${SITE_URL}/icon-512.png`,image:`${SITE_URL}/icon-512.png`,
     contactPoint:{"@type":"ContactPoint",contactType:"customer support",url:telegramSupportLink("Hello Digit Socialz, I need some help."),availableLanguage:["en"]}},
    {"@type":"WebSite","@id":`${SITE_URL}/#website`,name:SITE_NAME,alternateName:"digitsocialz",description:"Data, airtime and social media Boost from one wallet, paid in naira.",url:SITE_URL,inLanguage:"en-GB",publisher:{"@id":`${SITE_URL}/#organization`}},
    {"@type":"FAQPage","@id":`${SITE_URL}/#faq`,mainEntity:FAQS.map(f=>({"@type":"Question",name:f.q,acceptedAnswer:{"@type":"Answer",text:f.a}}))},
  ]};

  const sectionHead=(title:string,href?:string)=>(
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="ds-section-pill font-display">{title}</h2>
      {href && <Link href={gate(href)} className="ds-view-all">View All <ArrowRightIcon className="h-4 w-4"/></Link>}
    </div>
  );
  const row=(href:string,icon:React.ReactNode,title:string,sub:string,meta:string,action:string)=>(
    <Link key={title} href={gate(href)} className="ds-row">
      <span className="ds-row-icon">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base font-bold text-cream">{title}</span>
        <span className="mt-0.5 block text-sm leading-relaxed text-muted">{sub}</span>
        <span className="mt-1 block text-sm font-semibold text-success">{meta}</span>
      </span>
      <span className="btn-primary shrink-0 !px-5">{action}</span>
    </Link>
  );

  return (
    <div className="pb-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonLd).replace(/</g,"\\u003c")}}/>

      {/* Banner */}
      <section className="ds-banner mt-4 sm:mt-6">
        <div className="min-w-0 max-w-2xl">
          <p className="ds-banner-eyebrow">{locked ? "Welcome to Digit Socialz" : `Welcome back${firstName?`, ${firstName}`:""}`}</p>
          <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
            Digit Socialz — data, airtime and Boost from one wallet.
          </h1>
          <p className="mt-2 text-sm leading-relaxed opacity-90 sm:text-base">Digit Socialz (digitsocialz.com.ng) is an online service for data and airtime top-ups and social media Boost. Fund your wallet once, then buy in seconds at final prices in naira, with support by ticket and Telegram.</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href={locked?"/signup":gate(sections.vtu?"/services":"/boost")} className="btn-primary !px-6">{locked?"Create free account":"Buy now"} <ArrowRightIcon className="h-4 w-4"/></Link>
            <Link href={gate("/account/wallet")} className="ds-banner-ghost"><WalletIcon className="h-4 w-4"/> Add fund</Link>
          </div>
        </div>
      </section>

      {/* Dashboard stat cards */}
      {!locked && (
        <section aria-label="Dashboard" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Link href="/account/wallet" className="ds-stat ds-stat-navy"><span className="ds-stat-icon"><WalletIcon/></span><span>Wallet balance</span><b className="money">{walletBalanceKobo===null?"—":formatKobo(walletBalanceKobo)}</b><small>Add fund anytime</small></Link>
          <Link href="/account/purchases" className="ds-stat ds-stat-purple"><span className="ds-stat-icon"><ReceiptIcon/></span><span>Total orders</span><b>History</b><small>Deliveries stay saved</small></Link>
          {sections.vtu && <Link href="/services" className="ds-stat ds-stat-orange"><span className="ds-stat-icon"><BoltIcon/></span><span>Data &amp; airtime</span><b>Top up</b><small>All networks, instant</small></Link>}
          {boostEnabled && <Link href="/boost" className="ds-stat ds-stat-teal"><span className="ds-stat-icon"><SparklesIcon/></span><span>Boost</span><b>Grow</b><small>Followers, likes &amp; views</small></Link>}
        </section>
      )}

      {/* Data & airtime category */}
      {sections.vtu && (
        <section aria-label="Data and airtime" className="mt-10 space-y-3">
          {sectionHead("Data & Airtime","/services")}
          {["MTN","Airtel","Glo","9mobile"].map(n=>row("/services",<BoltIcon className="h-6 w-6"/>,`${n} data & airtime`,`${n} data bundles and airtime top-up, paid from your wallet.`,locked?"Sign in to see plans and final prices":"Available now — instant delivery",locked?"Login":"Buy now"))}
        </section>
      )}

      {/* Boost category */}
      {sections.boost && (
        <section aria-label="Boost" className="mt-10 space-y-3">
          {sectionHead("Boost","/boost")}
          {["Instagram","TikTok","YouTube","X / Twitter","Facebook","Telegram"].map(n=>row("/boost",<SparklesIcon className="h-6 w-6"/>,`${n} boost`,`Followers, likes and views for ${n}. Public link only, never your password.`,locked?"Sign in to see services and final prices":"Available now",locked?"Login":"Boost now"))}
        </section>
      )}

      {smsEnabled && (
        <section aria-label="SMS verification" className="mt-10 space-y-3">
          {sectionHead("SMS verification","/sms-verification")}
          {row("/sms-verification",<HeadsetIcon className="h-6 w-6"/>,"Verification numbers","Pick a country and service, get a number, receive your code here.",locked?"Sign in to see final prices":"Available now",locked?"Login":"Get number")}
        </section>
      )}

      {/* Product categories (only when admin turns Products on) */}
      {sections.products && categories.map(cat=>(
        <section key={cat} aria-label={cat} className="mt-10 space-y-3">
          {sectionHead(cat,`/shop?category=${encodeURIComponent(cat)}`)}
          {products.filter(p=>p.category===cat).slice(0,5).map(p=>{
            const n=stockCount(p.slug); const price=minPrice(p);
            return (
              <Link key={p.slug} href={gate(`/product/${p.slug}`)} className="ds-row">
                <span className="ds-row-icon overflow-hidden"><ProductLogo name={p.name} logoUrl={p.logoUrl} size="sm"/></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-base font-bold text-cream">{p.name}</span>
                  {!locked && <span className="mt-0.5 block text-sm text-muted">In Stock: {n} qty.{price>0?` · Per Quantity: ₦${price.toLocaleString("en-GB")}`:""}</span>}
                  <span className={`mt-1 block text-sm font-semibold ${!locked&&n===0?"text-error":"text-success"}`}>{locked?"Sign in to see price and stock":n>0?"Available now":"Out of stock"}</span>
                </span>
                <span className={`shrink-0 !px-5 ${!locked&&n===0?"btn-secondary":"btn-primary"}`}>{locked?"Login":n>0?"View account":"Out of stock"}</span>
              </Link>
            );
          })}
        </section>
      ))}
      {sections.products && products.length===0 && (
        <section className="mt-10 space-y-3">{sectionHead("Products")}
          <div className="ds-row"><span className="ds-row-icon"><PackageIcon className="h-6 w-6"/></span>
          <span className="min-w-0 flex-1"><span className="block font-display text-base font-bold text-cream">Restocking</span>
          <span className="mt-0.5 block text-sm text-muted">New stock is on the way — message support and we will point you to the next drop.</span></span></div>
        </section>
      )}

      {/* How to buy */}
      <section aria-label="How to buy" className="mt-12 pro-panel border border-line bg-surface">
        <h2 className="ds-section-pill font-display">How to Buy</h2>
        <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["1. Create account","Register free and sign in — your purchases and deliveries live in your account."],
            ["2. Add fund","Top up your wallet by card or bank transfer through Paystack."],
            ["3. Choose a service","Pick data, airtime, Boost or a product and confirm with your transaction PIN."],
            ["4. Instant delivery","Delivery is automatic. Anything saved stays under My purchases and your email."],
          ].map(([t,b])=>(
            <li key={t} className="min-w-0 rounded-2xl border border-line bg-raised p-5">
              <h3 className="font-display text-base font-bold text-cream">{t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{b}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5"><BoltIcon className="h-4 w-4 text-accent"/> Automatic delivery</span>
          <span className="inline-flex items-center gap-1.5"><ShieldIcon className="h-4 w-4 text-accent"/> Secure Paystack payment</span>
          <span className="inline-flex items-center gap-1.5"><ReceiptIcon className="h-4 w-4 text-accent"/> Order history saved</span>
          <span className="inline-flex items-center gap-1.5"><HeadsetIcon className="h-4 w-4 text-accent"/> Support by ticket</span>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto mt-12 min-w-0 max-w-3xl scroll-mt-32">
        <h2 className="ds-section-pill font-display">Questions &amp; Answers</h2>
        <div className="mt-5 divide-y divide-line rounded-2xl border border-line bg-surface px-5">
          {FAQS.map(f=>(
            <details key={f.q} className="group">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-3.5 text-sm font-bold text-cream">{f.q}
                <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line bg-tile text-base font-normal leading-none text-accent transition-transform duration-200 group-open:rotate-45">+</span>
              </summary>
              <p className="max-w-2xl pb-4 text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-5 text-center text-sm text-muted">Still need help? <Link href="/contact" className="font-bold text-accent">Raise a support ticket</Link> or <a href={telegramSupportLink("Hello Digit Socialz, I need some help.")} target="_blank" rel="noreferrer" className="font-bold text-accent">chat on Telegram</a>.</p>
      </section>
    </div>
  );
}
