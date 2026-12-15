"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";
import ProductTile from "@/components/ProductTile";
import { BoltIcon, CartIcon, LockIcon, ShieldIcon } from "@/components/icons";

export default function CheckoutPage() {
  const { lines, clear } = useCart();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", whatsapp: "" });
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { findVariant, loading } = useCatalog();
  const detailed = lines.map((l) => ({ ...l, found: findVariant(l.variantId) })).filter((l) => l.found);
  const total = detailed.reduce((s, l) => s + l.found!.variant.priceNgn * l.qty, 0);

  // Prefill from the customer account when logged in (guest checkout
  // still works exactly as before).
  useEffect(() => {
    let live = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => {
        if (!live || !j?.user?.email) return;
        setAccountEmail(j.user.email);
        setForm((f) => ({
          ...f,
          email: f.email || j.user.email,
          name: f.name || j.user.name || "",
        }));
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const orderRes = await fetch("/api/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, items: lines }),
      });
      const order = await orderRes.json();
      if (!orderRes.ok) throw new Error(order.error || "Could not create order");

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
      // DEMO MODE: simulate a successful payment (verification +
      // automated delivery happen on the server).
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

  if (loading && lines.length > 0)
    return <div className="py-20 text-center text-sm text-zinc-500">Loading checkout…</div>;
  if (detailed.length === 0) return (
    <div className="mx-auto max-w-md py-20 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-zinc-100 text-zinc-500">
        <CartIcon className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-zinc-950">Nothing to check out yet</h1>
      <p className="mt-2 text-sm text-zinc-500">Your cart is empty. Pick a product and plan to get started.</p>
      <Link href="/shop" className="btn-accent mt-6 px-6 py-3">Browse products</Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl py-10 sm:py-12">
      <p className="eyebrow">Checkout</p>
      <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-zinc-950">Checkout</h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-500 sm:text-base">
        Pay securely — your account is delivered to your email instantly after payment,
        and shown on your order page.
      </p>

      <div className="mt-7 grid items-start gap-4 lg:grid-cols-[1fr_360px]">
        <form onSubmit={pay} className="card space-y-5 p-5 sm:p-6">
          {accountEmail ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              Logged in as <b className="font-semibold">{accountEmail}</b> — this order will appear in your account history.
            </p>
          ) : (
            <p className="rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
              Checking out as a guest.{" "}
              <Link href="/login?next=/checkout" className="font-semibold text-emerald-700">Log in</Link>{" "}
              or <Link href="/signup?next=/checkout" className="font-semibold text-emerald-700">create an account</Link>{" "}
              to keep your order history in one place.
            </p>
          )}
          <div>
            <label className="label" htmlFor="co-name">Full name</label>
            <input id="co-name" required autoComplete="name" className="input mt-1.5" placeholder="e.g. Adaeze Okafor"
                   value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="co-email">Email address</label>
            <input id="co-email" required type="email" autoComplete="email" className="input mt-1.5" placeholder="you@example.com"
                   value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <p className="mt-1.5 text-xs font-medium text-emerald-700">Your delivery is sent to this email — please double-check it.</p>
          </div>
          <div>
            <label className="label" htmlFor="co-wa">WhatsApp number</label>
            <input id="co-wa" required inputMode="tel" autoComplete="tel" className="input mt-1.5" placeholder="0803 123 4567"
                   value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} />
            <p className="mt-1.5 text-xs text-zinc-500">For support only — delivery goes to your email and order page.</p>
          </div>
          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>
          )}
          <button disabled={busy} className="btn-accent w-full py-3.5 text-[15px]">
            <LockIcon className="h-4 w-4" />
            {busy ? "Processing…" : `Pay ${formatNgn(total)} securely`}
          </button>
          <p className="text-center text-xs leading-relaxed text-zinc-400">
            Card &amp; bank transfer via Paystack. By paying you agree to the warranty terms on the product page.
          </p>
        </form>

        <aside className="card p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-zinc-950">Order summary</h2>
          <div className="mt-4 space-y-3.5">
            {detailed.map(({ variantId, qty, found }) => (
              <div key={variantId} className="flex items-center gap-3 text-sm">
                <ProductTile name={found!.product.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-zinc-950">{found!.product.name}</span>
                  <span className="block text-xs text-zinc-500">{found!.variant.label} × {qty}</span>
                </span>
                <span className="font-semibold text-zinc-950">{formatNgn(found!.variant.priceNgn * qty)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between border-t border-zinc-100 pt-4 font-bold text-zinc-950">
            <span>Total</span><span>{formatNgn(total)}</span>
          </div>
          <ul className="mt-4 space-y-2 border-t border-zinc-100 pt-4 text-xs leading-relaxed text-zinc-500">
            <li className="flex gap-2"><BoltIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" /> Delivered to your email instantly + shown on your order page</li>
            <li className="flex gap-2"><ShieldIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" /> Replacement warranty included</li>
            <li className="flex gap-2">
              <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
              <span>WhatsApp support:{" "}
                <a className="font-semibold text-emerald-700" target="_blank" rel="noreferrer"
                   href={whatsappLink("Hi Digit Socialz! I need help with checkout.")}>{WHATSAPP_DISPLAY}</a>
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
