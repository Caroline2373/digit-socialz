import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/page-metadata";
// Batch 5 (audit 25): own canonical/OG via pageMetadata — before
// this, /sell inherited the homepage canonical from the root
// layout, which undermined indexing of this page.
export const metadata: Metadata = pageMetadata({
  title: "Create your free online store",
  description: "Create your own online store free on Digit Socialz: your store link, your products and prices, orders straight to your WhatsApp.",
  path: "/sell",
});
export default function Page() {
  return (
    <div className="mx-auto max-w-3xl py-12 text-center">
      <h1 className="text-4xl font-black tracking-tight">Your own online store, free</h1>
      <p className="mx-auto mt-4 max-w-xl leading-7 text-muted">
        Pick your store name and get your own link — <strong className="text-cream">yourname.digitsocialz.com.ng</strong>.
        Apply with your business and payout details, add draft products, and once admin approves your store, customers order straight to your WhatsApp.
        Your store shows only your products, never ours.
      </p>
      <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
        {[["Free", "10 products, WhatsApp orders, your own store link."],
          ["Pro ₦3,000/mo", "Unlimited products, no footer branding, analytics."],
          ["Premium ₦7,500/mo", "Your own domain, everything in Pro."]].map(([t, d]) => (
          <div key={t} className="card p-5"><h2 className="font-black">{t}</h2><p className="mt-1 text-sm leading-6 text-muted">{d}</p></div>))}
      </div>
      <div className="mx-auto mt-8 grid max-w-xl gap-3 text-left">
        {[["Create your customer account", "Sign up or sign in first — selling starts from your normal Digit Socialz account."],
          ["Tap “Become a seller”", "In your account dashboard, tap Become a seller and submit your business, sample products and payout details."],
          ["Admin approval, then open", "We review every store. Once approved, your store link opens and customers can order."]].map(([t, d]) => (
          <div key={t} className="card p-4"><h2 className="font-black">{t}</h2><p className="mt-1 text-sm leading-6 text-muted">{d}</p></div>))}
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/signup?next=/account/store" className="btn-primary min-h-[52px] px-6">Create account &amp; become a seller</Link>
        <Link href="/login?next=/account/store" className="btn-secondary min-h-[52px] px-6">Sign in</Link>
      </div>
      <p className="mt-3 text-xs text-muted">Every store is reviewed before it opens. Only genuine products you have the right to sell.</p>
    </div>
  );
}
