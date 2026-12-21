"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SellerProduct, SellerStore } from "@/lib/seller-stores";
import TransactionPinPrompt from "./TransactionPinPrompt";
const ngn = (k: number) => "₦" + (k / 100).toLocaleString("en-GB");

function ProductImage({ p, colour, large }: { p: SellerProduct; colour: string; large?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (p.imageUrl && !broken) return /* eslint-disable-next-line @next/next/no-img-element */
    <img src={p.imageUrl} alt={p.name} width={640} height={480} loading="lazy" decoding="async"
      onError={() => setBroken(true)} className="aspect-[4/3] w-full object-cover" />;
  return <div aria-hidden className={`grid aspect-[4/3] w-full place-items-center font-black text-white/95 ${large ? "text-7xl" : "text-5xl"}`}
    style={{ background: `linear-gradient(150deg, ${colour}, var(--accent) 130%)` }}>
    {p.name.trim().slice(0, 1).toUpperCase() || "•"}</div>;
}

export default function StorefrontClient({ store, products, paidRef }: {
  store: SellerStore; products: SellerProduct[]; paidRef?: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pinFor, setPinFor] = useState<SellerProduct | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [detail, setDetail] = useState<SellerProduct | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(products[0]?.id ?? null);
  const [logoBroken, setLogoBroken] = useState(false);
  const [delivery, setDelivery] = useState<string[]>([]);
  const [dispute, setDispute] = useState("");
  const checkoutRef = useRef<HTMLElement | null>(null);
  const selected = products.find((p) => p.id === selectedId) ?? products[0] ?? null;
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
      .then((d) => setMsg(d.paid ? "Payment confirmed. Enter your checkout email below to reveal your delivery." : "Payment is being confirmed."))
      .catch(() => {});
  }, [paidRef]);

  function choose(p: SellerProduct, scroll = true) {
    setSelectedId(p.id); setDetail(null);
    if (scroll) requestAnimationFrame(() =>
      checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function validate(payOnline: boolean) {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = "Enter your name.";
    if (form.phone.replace(/\D/g, "").length < 10) e.phone = "Enter a valid WhatsApp number.";
    if (payOnline && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      e.email = "Enter a valid email — receipt and delivery go there.";
    setErrors(e);
    if (Object.keys(e).length) {
      setMsg("Add your checkout details first, then pay.");
      checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return false;
    }
    return true;
  }
  async function revealDelivery() {
    if (!paidRef) return;
    const res = await fetch("/api/seller/delivery", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref: paidRef, email: form.email }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(d.error || "Delivery not available yet."); return; }
    setDelivery(d.units ?? []); setMsg(d.message ?? "");
  }
  async function reportProblem() {
    if (!paidRef) return;
    const res = await fetch("/api/seller/delivery", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dispute", ref: paidRef, email: form.email, reason: dispute }) });
    const d = await res.json().catch(() => ({}));
    setMsg(res.ok ? d.message : d.error || "Could not report the problem.");
    if (res.ok) setDispute("");
  }
  async function order(p: SellerProduct, payOnline: boolean, pin: string | null = null) {
    if (busy) return;
    if (!validate(payOnline)) return;
    setBusy(p.id + (payOnline ? "-pay" : "-wa")); setMsg("");
    try {
      const res = await fetch("/api/seller/order", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: store.slug, productId: p.id, quantity: qty[p.id] ?? 1, payOnline, expectedTotalKobo: p.priceKobo * (qty[p.id] ?? 1),
          customerName: form.name, customerEmail: form.email, customerPhone: form.phone, pin }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Order failed.");
      if (d.authorizationUrl) { window.location.href = d.authorizationUrl; return; }
      if (payOnline) throw new Error("Payment could not start. Please try again.");
      if (d.whatsappUrl) window.open(d.whatsappUrl, "_blank");
      setMsg(d.duplicate
        ? `Order ${d.order.ref} already received — no need to order again.`
        : `Order ${d.order.ref} received. The seller will contact you on WhatsApp.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Order failed."); }
    finally { setBusy(null); }
  }
  const stockLabel = (p: SellerProduct) =>
    p.stock === null ? "Available" : p.stock > 0 ? `${p.stock} in stock` : "Sold out";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 sm:px-6">
      {/* Branded hero */}
      <header className="card overflow-hidden">
        <div className="h-2" style={{ background: `linear-gradient(90deg, ${store.colour}, var(--accent))` }} />
        <div className="grid items-center gap-5 p-5 sm:p-8 md:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="rounded-full px-3 py-1 text-white" style={{ background: store.colour }}>✓ Approved store</span>
              {store.category && <span className="rounded-full border border-line px-3 py-1">{store.category}</span>}
              <span className="rounded-full border border-line px-3 py-1">{products.length} product{products.length === 1 ? "" : "s"}</span>
            </p>
            <h1 className="mt-3 break-words text-3xl font-black tracking-tight sm:text-4xl">{store.name}</h1>
            {store.tagline && <p className="mt-1 text-base font-semibold" style={{ color: store.colour }}>{store.tagline}</p>}
            {store.description && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{store.description}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#products" className="btn-primary px-5">Shop products</a>
              {store.whatsapp && <a className="btn-secondary px-5" target="_blank" rel="noreferrer"
                href={`https://wa.me/${store.whatsapp}`}>Chat on WhatsApp</a>}
            </div>
          </div>
          {store.logoUrl && !logoBroken ? /* eslint-disable-next-line @next/next/no-img-element */
            <img src={store.logoUrl} alt={`${store.name} logo`} width={128} height={128}
              onError={() => setLogoBroken(true)}
              className="mx-auto h-28 w-28 rounded-3xl object-cover shadow-card sm:h-32 sm:w-32" />
            : <div aria-hidden className="mx-auto grid h-28 w-28 place-items-center rounded-3xl text-5xl font-black text-white shadow-card sm:h-32 sm:w-32"
                style={{ background: `linear-gradient(150deg, ${store.colour}, var(--accent) 130%)` }}>
                {store.name.trim().slice(0, 1).toUpperCase()}</div>}
        </div>
        <div className="grid grid-cols-3 divide-x divide-line border-t border-line text-center">
          {[["Secure payment", "Card & transfer"], ["Fast delivery", "Automatic where shown"], ["Buyer support", "Report any problem"]].map(([a, b]) => (
            <div key={a} className="min-w-0 px-2 py-3">
              <p className="truncate text-xs font-black sm:text-sm">{a}</p>
              <p className="truncate text-[11px] text-muted sm:text-xs">{b}</p>
            </div>))}
        </div>
      </header>

      {msg && <p className="mx-auto mt-4 max-w-2xl rounded-xl border border-line bg-raised p-3 text-center text-sm font-semibold" role="status">{msg}</p>}

      {/* Products */}
      <section id="products" className="mt-10 scroll-mt-6" aria-label="Products">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-black tracking-tight">Products</h2>
            
          </div>
          {products.length > 3 && <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[220px_auto]">
            <input className="input" aria-label="Search this store" placeholder="Search this store…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className="input" aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="featured">Featured</option><option value="low">Price: low to high</option>
              <option value="high">Price: high to low</option><option value="name">Name A–Z</option>
            </select>
          </div>}
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => (
            <article key={p.id} className={`product-card flex flex-col overflow-hidden rounded-3xl border bg-surface ${selected?.id === p.id ? "border-accent" : "border-line"}`}>
              <button type="button" onClick={() => setDetail(p)} aria-label={`View ${p.name}`} className="block text-left">
                <ProductImage p={p} colour={store.colour} />
              </button>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" className="min-w-0 text-left font-bold leading-snug underline-offset-2 hover:underline" onClick={() => setDetail(p)}>{p.name}</button>
                  {p.deliveryType === "vault" && <span className="shrink-0 rounded-full bg-success/15 px-2 py-1 text-[11px] font-black text-success">Instant</span>}
                </div>
                {p.description && <p className="line-clamp-2 text-sm leading-6 text-muted">{p.description}</p>}
                <p className="mt-auto text-xl font-black text-accent">{ngn(p.priceKobo)}</p>
                <p className="text-xs font-semibold text-muted">{stockLabel(p)}{p.deliveryType === "vault" ? " · delivered automatically after payment" : ""}</p>
                <button className="btn-primary mt-1 w-full" disabled={p.stock === 0} onClick={() => choose(p)}>
                  {p.stock === 0 ? "Sold out" : selected?.id === p.id ? "Selected — checkout below" : "Buy now"}</button>
              </div>
            </article>
          ))}
          {shown.length === 0 && <p className="empty-state col-span-full">{products.length === 0 ? "No products yet. Please check back soon." : "No product matches your search."}</p>}
        </div>
      </section>

      {/* Checkout: details first, then payment choice */}
      {selected && <section ref={checkoutRef} className="card mx-auto mt-10 grid max-w-2xl scroll-mt-6 gap-4 p-5 sm:p-6" aria-label="Checkout">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-black">Checkout</h2>
            <p className="mt-1 truncate text-sm text-muted">{selected.name} · {stockLabel(selected)}</p>
          </div>
          <p className="shrink-0 text-xl font-black text-accent">{ngn(selected.priceKobo * (qty[selected.id] ?? 1))}</p>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm font-bold">Quantity
          <span className="flex items-center gap-2">
            <button type="button" className="btn-ghost min-h-11 min-w-11" aria-label="Decrease quantity"
              onClick={() => setQty({ ...qty, [selected.id]: Math.max(1, (qty[selected.id] ?? 1) - 1) })}>−</button>
            <span className="min-w-6 text-center">{qty[selected.id] ?? 1}</span>
            <button type="button" className="btn-ghost min-h-11 min-w-11" aria-label="Increase quantity"
              onClick={() => setQty({ ...qty, [selected.id]: Math.min(selected.stock ?? 99, (qty[selected.id] ?? 1) + 1) })}>+</button>
          </span></label>
        <div className="grid gap-3">
          <label className="text-sm font-bold">Your name
            <input className="input mt-1" autoComplete="name" placeholder="Your full name" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
            {errors.name && <span className="mt-1 block text-xs font-semibold text-error">{errors.name}</span>}</label>
          <label className="text-sm font-bold">WhatsApp number
            <input className="input mt-1" autoComplete="tel" inputMode="tel" placeholder="0800 000 0000" value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            {errors.phone && <span className="mt-1 block text-xs font-semibold text-error">{errors.phone}</span>}</label>
          <label className="text-sm font-bold">Email for receipt &amp; delivery
            <input className="input mt-1" autoComplete="email" spellCheck={false} placeholder="you@example.com" type="email" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
            {errors.email && <span className="mt-1 block text-xs font-semibold text-error">{errors.email}</span>}</label>
        </div>
        <button className="btn-primary w-full" disabled={busy !== null || selected.stock === 0}
          onClick={() => { if (validate(true)) setPinFor(selected); }}>
          {busy === selected.id + "-pay" ? "Starting secure payment…" : `Pay online · ${ngn(selected.priceKobo * (qty[selected.id] ?? 1))}`}</button>
        <button className="btn-secondary w-full" disabled={busy !== null || selected.stock === 0}
          onClick={() => order(selected, false)}>
          {busy === selected.id + "-wa" ? "Opening WhatsApp…" : "Order on WhatsApp instead"}</button>

      </section>}

      {paidRef && <section className="card mx-auto mt-6 grid max-w-2xl gap-3 p-5" aria-label="Your delivery">
        <h2 className="text-lg font-black">Your delivery</h2>
        <p className="text-sm text-muted">Enter the email you used at checkout above, then reveal. Keep your delivery private.</p>
        <button className="btn-primary w-full" onClick={revealDelivery}>Reveal my delivery</button>
        {delivery.map((u, i) => <textarea key={i} className="input" readOnly rows={3} value={u} aria-label={`Delivery ${i + 1}`} onFocus={(e) => e.target.select()} />)}
        <label className="text-sm font-bold">Problem with this order?
          <textarea className="input mt-1" rows={2} value={dispute} onChange={(e) => setDispute(e.target.value)} placeholder="Describe the problem" /></label>
        <button className="btn-secondary w-full" disabled={dispute.trim().length < 5} onClick={reportProblem}>Report problem</button>
      </section>}

      <section className="card mx-auto mt-6 grid max-w-2xl gap-2 p-5 text-sm leading-6 text-muted" aria-label="Store policies">
        <h2 className="font-black text-cream">Delivery &amp; refunds</h2>
        <p>Instant items arrive after payment. Problem? Report it with your order ref for replacement or refund.</p>
      </section>

      {detail && <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-label={detail.name}>
        <div className="card max-h-[92dvh] w-full max-w-lg overflow-y-auto p-5">
          <ProductImage p={detail} colour={store.colour} large />
          <h2 className="mt-4 text-xl font-black">{detail.name}</h2>
          {detail.description && <p className="mt-2 text-sm leading-6 text-muted">{detail.description}</p>}
          <p className="mt-3 text-2xl font-black text-accent">{ngn(detail.priceKobo)}</p>
          <p className="mt-1 text-sm text-muted">{detail.deliveryType === "vault" ? "Delivered automatically after payment." : "Seller arranges delivery after payment."} {stockLabel(detail)}.</p>
          <button className="btn-primary mt-4 w-full" disabled={detail.stock === 0} onClick={() => choose(detail)}>
            {detail.stock === 0 ? "Sold out" : `Buy now · ${ngn(detail.priceKobo)}`}</button>
          <button className="btn-secondary mt-2 w-full" onClick={() => setDetail(null)}>Close</button>
        </div></div>}
      <TransactionPinPrompt open={Boolean(pinFor)} guestOk title="Confirm online payment"
        onClose={() => setPinFor(null)}
        onPin={(pin) => { const p = pinFor; setPinFor(null); if (p) order(p, true, pin); }} />
      <footer className="mx-auto mt-12 grid max-w-2xl gap-2 text-center text-xs leading-5 text-muted">
        <p>Secure checkout by Paystack</p>
        {store.effectivePlan === "free" && <p className="text-faint">Powered by Digit Socialz</p>}
      </footer>
    </div>
  );
}
