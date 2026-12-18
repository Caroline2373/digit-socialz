import type { Metadata } from "next";
import Link from "next/link";
export const metadata: Metadata = {
  title: "Create your free online store",
  description: "Create your own online store free on Digit Socialz: your store link, your products and prices, orders straight to your WhatsApp.",
};
export default function Page() {
  return (
    <div className="mx-auto max-w-3xl py-12 text-center">
      <h1 className="text-4xl font-black tracking-tight">Your own online store, free</h1>
      <p className="mx-auto mt-4 max-w-xl leading-7 text-muted">
        Pick your store name and get your own link — <strong className="text-cream">yourname.digitsocialz.com.ng</strong>.
        Add your products, photos and prices. Customers order straight to your WhatsApp.
        Your store shows only your products, never ours.
      </p>
      <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
        {[["Free", "10 products, WhatsApp orders, your own store link."],
          ["Pro ₦3,000/mo", "Unlimited products, no footer branding, analytics."],
          ["Premium ₦7,500/mo", "Your own domain, priority support, everything in Pro."]].map(([t, d]) => (
          <div key={t} className="card p-5"><h2 className="font-black">{t}</h2><p className="mt-1 text-sm leading-6 text-muted">{d}</p></div>))}
      </div>
      <Link href="/account/store" className="btn-primary mt-8">Create my free store</Link>
      <p className="mt-3 text-xs text-muted">You will sign in first. Only genuine products you have the right to sell.</p>
    </div>
  );
}
