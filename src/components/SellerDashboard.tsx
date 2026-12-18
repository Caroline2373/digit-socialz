"use client";
import { useCallback, useEffect, useState } from "react";
const ngn = (k: number) => "₦" + (k / 100).toLocaleString("en-GB");

export default function SellerDashboard() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState({ slug: "", name: "", whatsapp: "", terms: false });
  const [storeForm, setStoreForm] = useState<any>({});
  const [product, setProduct] = useState<any>({ name: "", description: "", priceNgn: "", stock: "", imageUrl: "" });

  const load = useCallback(async () => {
    const res = await fetch("/api/seller"); const d = await res.json();
    if (!res.ok) { setError(d.error || "Could not load."); setData({}); return; }
    setData(d); if (d.store) setStoreForm(d.store);
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ref = q.get("planRef"), plan = q.get("plan");
    (async () => {
      if (ref && plan) await fetch(`/api/seller/plan?ref=${ref}&plan=${plan}`).catch(() => {});
      await load();
    })();
  }, [load]);

  async function act(body: any, url = "/api/seller") {
    setBusy(true); setError("");
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed.");
      if (d.authorizationUrl) { window.location.href = d.authorizationUrl; return d; }
      await load(); return d;
    } catch (e) { setError(e instanceof Error ? e.message : "Failed."); }
    finally { setBusy(false); }
  }
  if (!data) return <p className="py-16 text-center text-muted">Loading your store…</p>;
  if (error && !data.store) return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <h1 className="text-2xl font-black">Store Builder</h1>
      <p className="mt-3 text-muted">{error}</p>
      <a className="btn-primary mt-6" href="/login?next=/account/store">Sign in</a>
    </div>);
  if (!data.store) return (
    <div className="mx-auto max-w-xl py-10">
      <h1 className="text-3xl font-black tracking-tight">Create your free store</h1>
      <p className="mt-2 text-muted">Your own store link, your products, orders straight to your WhatsApp. Free stores list up to 10 products.</p>
      <div className="card mt-6 grid gap-3 p-5">
        <label className="text-sm font-bold">Store name<input className="input mt-1" value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value })} placeholder="e.g. Ama Fashion" /></label>
        <label className="text-sm font-bold">Store link name<input className="input mt-1" value={create.slug} onChange={(e) => setCreate({ ...create, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} placeholder="amafashion" />
          <span className="mt-1 block text-xs font-normal text-muted">{create.slug || "yourname"}.digitsocialz.com.ng</span></label>
        <label className="text-sm font-bold">WhatsApp number<input className="input mt-1" inputMode="tel" value={create.whatsapp} onChange={(e) => setCreate({ ...create, whatsapp: e.target.value })} placeholder="0803 000 0000" /></label>
        <label className="flex items-start gap-3 text-sm leading-6 text-muted">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={create.terms} onChange={(e) => setCreate({ ...create, terms: e.target.checked })} />
          <span>I accept the seller terms: only genuine products I have the right to sell, no fake documents, accounts or fraud tools. Digit Socialz can suspend stores that break the rules.</span>
        </label>
        {error && <p className="text-sm font-semibold text-red-500" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy} onClick={() => act({ action: "create", ...create })}>{busy ? "Creating…" : "Create my free store"}</button>
      </div>
    </div>);

  const store = data.store;
  return (
    <div className="mx-auto max-w-4xl py-8">
      <h1 className="text-3xl font-black tracking-tight">{store.name}</h1>
      <p className="mt-1 break-all text-sm text-muted">
        Your store: <strong className="text-cream">{store.slug}.digitsocialz.com.ng</strong>
        {" · "}<a className="underline" href={`/store-preview/${store.slug}`} target="_blank" rel="noreferrer">Preview store</a>
        {" · "}Plan: <strong className="text-cream">{store.effectivePlan}</strong>
        {store.planExpiresAt && store.effectivePlan !== "free" ? ` until ${new Date(store.planExpiresAt).toLocaleDateString("en-GB")}` : ""}
      </p>
      {store.status === "suspended" && <p className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm font-bold text-red-500">Your store is suspended. Contact support.</p>}
      {error && <p className="mt-3 text-sm font-semibold text-red-500" role="alert">{error}</p>}

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Products", data.products.length], ["Orders", data.orders.length],
          ["Store views", store.viewCount], ["Order clicks", store.orderClickCount]].map(([l, v]) => (
          <div key={l as string} className="stat-tile"><p className="text-2xl font-black">{v as number}</p><p className="text-xs text-muted">{l as string}{store.effectivePlan === "free" && (l === "Store views" || l === "Order clicks") ? " (Pro analytics)" : ""}</p></div>))}
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">Store settings</h2>
        <input className="input" aria-label="Store name" value={storeForm.name ?? ""} onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })} placeholder="Store name" />
        <input className="input" aria-label="Tagline" value={storeForm.tagline ?? ""} onChange={(e) => setStoreForm({ ...storeForm, tagline: e.target.value })} placeholder="Tagline" />
        <textarea className="input" aria-label="Description" value={storeForm.description ?? ""} onChange={(e) => setStoreForm({ ...storeForm, description: e.target.value })} placeholder="About your store" rows={3} />
        <input className="input" aria-label="WhatsApp" value={storeForm.whatsapp ?? ""} onChange={(e) => setStoreForm({ ...storeForm, whatsapp: e.target.value })} placeholder="WhatsApp number" />
        <input className="input" aria-label="Logo image link" value={storeForm.logoUrl ?? ""} onChange={(e) => setStoreForm({ ...storeForm, logoUrl: e.target.value })} placeholder="Logo image link (https, optional)" />
        <label className="flex items-center gap-3 text-sm font-bold">Store colour
          <input type="color" className="h-11 w-16" value={storeForm.colour ?? "#f97316"} onChange={(e) => setStoreForm({ ...storeForm, colour: e.target.value })} /></label>
        {store.effectivePlan === "premium" && <>
          <input className="input" aria-label="Custom domain" value={storeForm.customDomain ?? ""} onChange={(e) => setStoreForm({ ...storeForm, customDomain: e.target.value })} placeholder="Your domain, e.g. yourshop.com.ng" />
          <p className="text-xs leading-5 text-muted">Premium domain: buy your domain from any registrar, point its DNS to Digit Socialz as support instructs, enter it here, then ask support to activate it. Your subdomain keeps working meanwhile.</p>
        </>}
        <button className="btn-primary" disabled={busy} onClick={() => act({ action: "update", ...storeForm })}>Save settings</button>
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">{product.id ? "Edit product" : "Add product"}</h2>
        <input className="input" aria-label="Product name" value={product.name} onChange={(e) => setProduct({ ...product, name: e.target.value })} placeholder="Product name" />
        <textarea className="input" aria-label="Product description" value={product.description} onChange={(e) => setProduct({ ...product, description: e.target.value })} placeholder="Description" rows={2} />
        <div className="grid grid-cols-2 gap-3">
          <input className="input" aria-label="Price in naira" inputMode="numeric" value={product.priceNgn} onChange={(e) => setProduct({ ...product, priceNgn: e.target.value })} placeholder="Price ₦" />
          <input className="input" aria-label="Stock" inputMode="numeric" value={product.stock ?? ""} onChange={(e) => setProduct({ ...product, stock: e.target.value })} placeholder="Stock (blank = unlimited)" />
        </div>
        <input className="input" aria-label="Photo link" value={product.imageUrl} onChange={(e) => setProduct({ ...product, imageUrl: e.target.value })} placeholder="Photo link (https, optional)" />
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary flex-1" disabled={busy} onClick={async () => {
            const d = await act({ action: "product", product });
            if (d) setProduct({ name: "", description: "", priceNgn: "", stock: "", imageUrl: "" });
          }}>{product.id ? "Save product" : "Add product"}</button>
          {product.id && <button className="btn-secondary" onClick={() => setProduct({ name: "", description: "", priceNgn: "", stock: "", imageUrl: "" })}>Cancel edit</button>}
        </div>
        <div className="grid gap-2">
          {data.products.map((p: any) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3">
              <div className="min-w-0 flex-1"><p className="truncate font-bold">{p.name}</p>
                <p className="text-xs text-muted">{ngn(p.priceKobo)} · {p.stock === null ? "unlimited" : `${p.stock} in stock`}{p.active ? "" : " · hidden"}</p></div>
              <button className="btn-ghost min-h-11 px-3" onClick={() => setProduct({ id: p.id, name: p.name, description: p.description, priceNgn: p.priceKobo / 100, stock: p.stock ?? "", imageUrl: p.imageUrl })}>Edit</button>
              <button className="btn-ghost min-h-11 px-3" disabled={busy} onClick={() => act({ action: "deleteProduct", id: p.id })}>Delete</button>
            </div>))}
          {data.products.length === 0 && <p className="text-sm text-muted">No products yet. Add your first product above.</p>}
        </div>
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">Orders</h2>
        {data.orders.map((o: any) => (
          <div key={o.id} className="rounded-lg border border-line p-3 text-sm leading-6">
            <p className="font-bold">{o.quantity} × {o.productName} — {ngn(o.totalKobo)}</p>
            <p className="text-muted">{o.ref} · {o.status.replace(/_/g, " ")} · {new Date(o.createdAt).toLocaleString("en-GB")}</p>
            <p className="text-muted">{o.customerName} {o.customerPhone} {o.customerEmail}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn-ghost min-h-11 px-3" disabled={busy} onClick={() => act({ action: "orderStatus", id: o.id, status: "fulfilled" })}>Mark fulfilled</button>
              <button className="btn-ghost min-h-11 px-3" disabled={busy} onClick={() => act({ action: "orderStatus", id: o.id, status: "cancelled" })}>Cancel</button>
            </div>
          </div>))}
        {data.orders.length === 0 && <p className="text-sm text-muted">No orders yet. Share your store link to start selling.</p>}
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">Plans</h2>
        <p className="text-sm leading-6 text-muted">Free: 10 products, “Powered by Digit Socialz” footer. Pro ₦3,000/month: unlimited products, no footer, analytics. Premium ₦7,500/month: everything in Pro, your own domain, priority support. If a plan expires your store drops to Free — nothing is deleted.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["pro", "premium"] as const).map((plan) => (
            <div key={plan} className="grid gap-2 rounded-lg border border-line p-3">
              <p className="font-black capitalize">{plan} — {plan === "pro" ? "₦3,000" : "₦7,500"}/month</p>
              <button className="btn-primary w-full" disabled={busy} onClick={() => act({ plan, method: "wallet" }, "/api/seller/plan")}>Pay from wallet</button>
              <button className="btn-secondary w-full" disabled={busy} onClick={() => act({ plan, method: "paystack" }, "/api/seller/plan")}>Pay by card/transfer</button>
            </div>))}
        </div>
      </section>
    </div>
  );
}
