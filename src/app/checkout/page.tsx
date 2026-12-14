"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";

export default function CheckoutPage() {
  const { lines, clear } = useCart();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", whatsapp: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { findVariant, loading } = useCatalog();
  const detailed = lines.map((l) => ({ ...l, found: findVariant(l.variantId) })).filter((l) => l.found);
  const total = detailed.reduce((s, l) => s + l.found!.variant.priceNgn * l.qty, 0);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      // 1) Create the order
      const orderRes = await fetch("/api/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, items: lines }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok) throw new Error(order.error || "Could not create order");

      // 2) Initialize payment (Paystack, or demo mode when no key is set)
      const initRes = await fetch("/api/paystack/initialize", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      });
      const init = await initRes.json();
      if (!initRes.ok) throw new Error(init.error || "Could not start payment");

      if (!init.demo && init.authorizationUrl) {
        window.location.href = init.authorizationUrl; // -> Paystack hosted checkout
        return;
      }
      // 3) DEMO MODE: simulate a successful payment, which triggers
      //    verification + automated delivery on the server.
      const verifyRes = await fetch("/api/paystack/verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: init.reference }),
      });
      const verify = await verifyRes.json();
      if (!verifyRes.ok) throw new Error(verify.error || "Payment verification failed");
      clear();
      router.push(`/order/${order.id}?email=${encodeURIComponent(form.email)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  if (loading && lines.length > 0) return <div className="py-16 text-center text-white/60">Loading checkout…</div>;
  if (detailed.length === 0) return (
    <div className="py-16 text-center">
      <p className="text-6xl">🧾</p>
      <h1 className="mt-4 text-2xl font-extrabold">Nothing to check out yet</h1>
      <Link href="/shop" className="btn-primary mt-6">Browse Products →</Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl py-10">
      <h1 className="text-3xl font-extrabold">Checkout</h1>
      <p className="mt-1 text-white/60">Pay securely — your account is delivered to your email instantly right after payment (and shown on your order page).</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <form onSubmit={pay} className="card space-y-4 p-6">
          <div>
            <label className="text-sm font-bold">Full name</label>
            <input required className="input mt-1.5" placeholder="e.g. Adaeze Okafor" value={form.name}
                   onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="text-sm font-bold">Email address <span className="font-normal text-emerald-300">(your delivery is sent here — double-check it!)</span></label>
            <input required type="email" className="input mt-1.5" placeholder="you@example.com" value={form.email}
                   onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="text-sm font-bold">WhatsApp number <span className="font-normal text-white/50">(for support only — delivery goes to your email)</span></label>
            <input required inputMode="tel" className="input mt-1.5" placeholder="0803 123 4567" value={form.whatsapp}
                   onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
          </div>
          {error && <p className="rounded-xl bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-200">{error}</p>}
          <button disabled={busy} className="btn-primary w-full py-3.5 text-base">
            {busy ? "Processing…" : `🔒 Pay ${formatNgn(total)} Securely`}
          </button>
          <p className="text-center text-xs text-white/45">
            Card & bank transfer via Paystack. By paying you agree to the warranty terms on the product page.
          </p>
        </form>
        <aside className="card h-fit p-6">
          <h2 className="font-extrabold">Order summary</h2>
          <div className="mt-4 space-y-3">
            {detailed.map(({ variantId, qty, found }) => (
              <div key={variantId} className="flex justify-between gap-3 text-sm">
                <span className="text-white/70">{found!.product.emoji} {found!.product.name} · {found!.variant.label} × {qty}</span>
                <span className="font-semibold">{formatNgn(found!.variant.priceNgn * qty)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between border-t border-white/10 pt-3 font-extrabold">
            <span>Total</span><span>{formatNgn(total)}</span>
          </div>
          <ul className="mt-4 space-y-1.5 text-xs text-white/55">
            <li>📧 Delivered to your email instantly + shown on your order page</li>
            <li>🛡️ Replacement warranty included</li>
            <li>💬 WhatsApp support: <a className="font-semibold text-emerald-300" target="_blank" href={whatsappLink("Hi Digit Socialz! I need help with checkout.")}>{WHATSAPP_DISPLAY}</a></li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
