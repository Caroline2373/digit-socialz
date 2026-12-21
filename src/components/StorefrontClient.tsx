"use client";
import { useEffect, useMemo, useState } from "react";
import type { SellerProduct, SellerStore } from "@/lib/seller-stores";
import TransactionPinPrompt from "./TransactionPinPrompt";
const ngn = (k: number) => "₦" + (k / 100).toLocaleString("en-GB");

export default function StorefrontClient({ store, products, paidRef }: {
  store: SellerStore; products: SellerProduct[]; paidRef?: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [pinFor, setPinFor] = useState<SellerProduct | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const [qty, setQty] = useState<Record<string, number>>({});
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => !q || `${p.name} ${p.description}`.toLowerCase().includes(q));
    return [...list].sort((a, b) => sort === "low" ? a.priceKobo - b.priceKobo
      : sort === "high" ? b.priceKobo - a.priceKobo
      : sort === "name" ? a.name.localeCompare(b.name) : 0);
  }, [products, query, sort]);
  useEffect(() => {
    if (paidRef) fetch("/api/seller/verify", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference: paidRef }) }).then((r) => r.json())
      .then((d) => setMsg(d.paid ? "Payment confirmed. Thank you — the seller has been notified." : "Payment is being confirmed."))
      .catch(() => {});
  }, [paidRef]);

  async function order(p: SellerProduct, payOnline: boolean, pin: string | null = null) {
    setBusy(p.id + (payOnline ? "-pay" : "-wa")); setMsg("");
    try {
      const res = await fetch("/api/seller/order", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: store.slug, productId: p.id, quantity: qty[p.id] ?? 1, payOnline, expectedTotalKobo: p.priceKobo * (qty[p.id] ?? 1),
          customerName: form.name, customerEmail: form.email, customerPhone: form.phone, pin }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Order failed.");
      if (d.authorizationUrl) { window.location.href = d.authorizationUrl; return; }
      if (d.paymentNote) setMsg(d.paymentNote);
      if (d.whatsappUrl) window.open(d.whatsappUrl, "_blank");
      else setMsg(`Order ${d.order.ref} received. The seller will contact you.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Order failed."); }
    finally { setBusy(null); }
  }
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8">
      <header className="card overflow-hidden text-center">
        <div className="h-3" style={{ background: store.colour }} />
        <div className="px-4 pb-6 pt-6">
        {store.logoUrl ? /* eslint-disable-next-line @next/next/no-img-element */
          <img src={store.logoUrl} alt={`${store.name} logo`} width={80} height={80} className="mx-auto h-20 w-20 rounded-2xl object-cover" />
          : <div className="mx-auto grid h-20 w-20 place-items-center rounded-2xl text-3xl font-black text-white" style={{ background: store.colour }}>{store.name.slice(0, 1).toUpperCase()}</div>}
        <h1 className="mt-4 text-3xl font-black tracking-tight">{store.name}</h1>
        {store.tagline && <p className="mt-1 text-muted">{store.tagline}</p>}
        {store.description && <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted">{store.description}</p>}
        <p className="mt-3 flex flex-wrap justify-center gap-2 text-xs font-bold">
          <span className="rounded-full border border-line px-3 py-1">Approved store</span>
          {store.category && <span className="rounded-full border border-line px-3 py-1">{store.category}</span>}
          <span className="rounded-full border border-line px-3 py-1">{products.length} product{products.length === 1 ? "" : "s"}</span>
        </p>
        </div>
      </header>
      <section className="mx-auto mt-6 grid max-w-xl gap-3 sm:grid-cols-[1fr_auto]" aria-label="Search products">
        <input className="input" aria-label="Search this store" placeholder="Search this store…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="input" aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="featured">Featured</option><option value="low">Price: low to high</option>
          <option value="high">Price: high to low</option><option value="name">Name A–Z</option>
        </select>
      </section>
      <section className="card mx-auto mt-8 grid max-w-xl gap-3 p-4" aria-label="Your details">
        <p className="text-sm font-bold">Your details for ordering</p>
        <input className="input" aria-label="Your name" autoComplete="name" placeholder="Your name…" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input" aria-label="WhatsApp number" autoComplete="tel" placeholder="WhatsApp number…" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <input className="input" aria-label="Email (needed to pay online)" autoComplete="email" spellCheck={false} placeholder="you@example.com" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </section>
      {msg && <p className="mx-auto mt-4 max-w-xl rounded-lg border border-line bg-raised p-3 text-center text-sm" role="status">{msg}</p>}
      <section className="mt-8 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => (
          <article key={p.id} className="card overflow-hidden">
            {p.imageUrl ? /* eslint-disable-next-line @next/next/no-img-element */
              <img src={p.imageUrl} alt={p.name} width={640} height={480} className="aspect-[4/3] w-full object-cover" loading="lazy" decoding="async" />
              : <div className="grid aspect-[4/3] w-full place-items-center text-5xl font-black text-white/90" style={{ background: store.colour }}>{p.name.slice(0, 1).toUpperCase()}</div>}
            <div className="grid gap-2 p-4">
              <h2 className="font-bold leading-snug">{p.name}</h2>
              {p.description && <p className="text-sm leading-6 text-muted">{p.description}</p>}
              <p className="text-lg font-black" style={{ color: store.colour }}>{ngn(p.priceKobo)}</p>
              <p className="text-xs text-muted">{p.stock === null ? "Available" : p.stock > 0 ? `${p.stock} in stock` : "Sold out"}</p>
              <label className="flex items-center justify-between gap-3 text-sm font-bold">Quantity
                <span className="flex items-center gap-2">
                  <button type="button" className="btn-ghost min-h-11 min-w-11" aria-label="Decrease quantity" onClick={() => setQty({ ...qty, [p.id]: Math.max(1, (qty[p.id] ?? 1) - 1) })}>−</button>
                  <span className="min-w-6 text-center">{qty[p.id] ?? 1}</span>
                  <button type="button" className="btn-ghost min-h-11 min-w-11" aria-label="Increase quantity" onClick={() => setQty({ ...qty, [p.id]: Math.min(p.stock ?? 99, (qty[p.id] ?? 1) + 1) })}>+</button>
                </span></label>
              <p className="text-sm font-bold">Total: {ngn(p.priceKobo * (qty[p.id] ?? 1))}</p>
              <button className="btn-primary w-full" disabled={busy !== null || p.stock === 0}
                onClick={() => order(p, false)}>{busy === p.id + "-wa" ? "Opening…" : "Order on WhatsApp"}</button>
              <button className="btn-secondary w-full" disabled={busy !== null || p.stock === 0}
                onClick={() => setPinFor(p)}>{busy === p.id + "-pay" ? "Starting payment…" : "Pay online"}</button>
            </div>
          </article>
        ))}
        {shown.length === 0 && <p className="empty-state col-span-full">{products.length === 0 ? "No products yet. Please check back soon." : "No product matches your search."}</p>}
      </section>
      <TransactionPinPrompt open={Boolean(pinFor)} guestOk title="Confirm online payment"
        onClose={() => setPinFor(null)}
        onPin={(pin) => { const p = pinFor; setPinFor(null); if (p) order(p, true, pin); }} />
      <footer className="mx-auto mt-12 grid max-w-xl gap-2 text-center text-xs leading-5 text-muted">
        <p>Order on WhatsApp or pay online where available. Confirm delivery details with the seller before paying.</p>
        {store.effectivePlan === "free" && <p className="text-faint">Powered by Digit Socialz</p>}
      </footer>
    </div>
  );
}
