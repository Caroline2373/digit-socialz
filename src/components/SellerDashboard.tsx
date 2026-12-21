"use client";
import { useCallback, useEffect, useState } from "react";
import TransactionPinPrompt from "./TransactionPinPrompt";
const ngn = (k: number) => "₦" + (k / 100).toLocaleString("en-GB");
const PLAN_LIMIT: Record<string, number | null> = { free: 5, pro: 20, premium: null };
const PLAN_NAME: Record<string, string> = { free: "Free", pro: "Pro", premium: "Max" };
const CATEGORIES = ["Fashion & clothing","Food & drinks","Beauty & skincare","Phones & gadgets",
  "Digital products","Home & living","Services","Health & fitness","Kids & baby","Other"];
const STATUS_COPY: Record<string, { label: string; note: string; cls: string }> = {
  pending: { label: "Pending approval", cls: "bg-pending/10 text-pending",
    note: "Your application is under review. Your store link shows “Opening soon” and products stay hidden until admin approves. You can add draft products meanwhile." },
  active: { label: "Approved — store open", cls: "bg-success/10 text-success",
    note: "Your store is open. Share your link to start selling." },
  rejected: { label: "Not approved yet", cls: "bg-error/10 text-error",
    note: "Fix the details below and resubmit. Your store stays hidden until it is approved." },
  suspended: { label: "Suspended", cls: "bg-error/10 text-error",
    note: "Your store is suspended. Contact support." },
};

function ApplicationFields({ form, set, email, slugLocked }: any) {
  const f = (k: string) => ({ value: form[k] ?? "", onChange: (e: any) => set({ ...form, [k]: e.target.value }) });
  return (<>
    <label className="text-sm font-bold">Your full name<input className="input mt-1" {...f("fullName")} placeholder="e.g. Ama Serwaa Mensah" autoComplete="name" /></label>
    <label className="text-sm font-bold">Email<input className="input mt-1" value={email ?? ""} readOnly aria-readonly="true" /></label>
    <label className="text-sm font-bold">Phone / WhatsApp number<input className="input mt-1" inputMode="tel" {...f("phone")} placeholder="0803 000 0000" autoComplete="tel" /></label>
    <label className="text-sm font-bold">Business / store name<input className="input mt-1" {...f("name")} placeholder="e.g. Ama Fashion" /></label>
    <label className="text-sm font-bold">Store link name
      <input className="input mt-1" value={form.slug ?? ""} readOnly={slugLocked} aria-readonly={slugLocked}
        onChange={(e) => set({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} placeholder="amafashion" />
      <span className="mt-1 block text-xs font-normal text-muted">{form.slug || "yourname"}.digitsocialz.com.ng{slugLocked ? " · link cannot change after approval" : ""}</span></label>
    <label className="text-sm font-bold">What do you sell?
      <select className="input mt-1" {...f("category")}>
        <option value="">Choose a category</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select></label>
    <label className="text-sm font-bold">About your store<textarea className="input mt-1" rows={3} {...f("description")} placeholder="What you sell, who it is for, how delivery works (at least 20 characters)" /></label>
    <label className="text-sm font-bold">Sample products with prices<textarea className="input mt-1" rows={3} {...f("sampleInfo")} placeholder={"e.g. Ankara dress — ₦15,000\nPlain tee — ₦6,500"} /></label>
    <label className="text-sm font-bold">WhatsApp number for orders<input className="input mt-1" inputMode="tel" {...f("whatsapp")} placeholder="0803 000 0000" /></label>
    <fieldset className="grid gap-3 rounded-lg border border-line p-3">
      <legend className="px-1 text-sm font-black">Payout bank details (private)</legend>
      <p className="text-xs leading-5 text-muted">Only admin can see these. They never appear on your store.</p>
      <label className="text-sm font-bold">Bank name<input className="input mt-1" {...f("bankName")} placeholder="e.g. GTBank" /></label>
      <label className="text-sm font-bold">Account name<input className="input mt-1" {...f("bankAccountName")} placeholder="Name on the account" /></label>
      <label className="text-sm font-bold">Account number
        <input className="input mt-1" inputMode="numeric" {...f("bankAccountNumber")}
          placeholder={form.bankAccountNumberMasked ? `Saved: ${form.bankAccountNumberMasked} — type to change` : "10-digit account number"} /></label>
    </fieldset>
  </>);
}
function Terms({ checked, set }: any) {
  return (<label className="flex items-start gap-3 text-sm leading-6 text-muted">
    <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 appearance-auto border border-line bg-surface accent-orange-500" checked={checked} onChange={(e) => set(e.target.checked)} />
    <span>I accept the seller terms: only genuine products I have the right to sell, no fake documents, accounts or fraud tools. My store opens only after admin approval, and Digit Socialz can suspend stores that break the rules.</span>
  </label>);
}

export default function SellerDashboard() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState<any>({ slug: "", name: "", whatsapp: "", terms: false });
  const [appForm, setAppForm] = useState<any>({});
  const [appTerms, setAppTerms] = useState(false);
  const [storeForm, setStoreForm] = useState<any>({});
  const [product, setProduct] = useState<any>({ name: "", description: "", priceNgn: "", stock: "", imageUrl: "" });
  const [planPin, setPlanPin] = useState<any>(null);
  const [feePin, setFeePin] = useState<any>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/seller"); const d = await res.json();
    if (!res.ok) { setError(d.error || "Could not load."); setData({}); return; }
    setData(d);
    if (d.store) { setStoreForm(d.store); setAppForm({ ...d.store, bankAccountNumber: "" }); }
    else if (d.prefill) setCreate((c: any) => ({ ...c, fullName: d.prefill.name, phone: d.prefill.phone, whatsapp: d.prefill.phone }));
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ref = q.get("planRef"), plan = q.get("plan"), creationRef = q.get("creationRef");
    (async () => {
      if (creationRef) await fetch("/api/seller/creation-fee", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm", ref: creationRef }) }).catch(() => {});
      if (ref && plan) await fetch("/api/seller/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm", ref, plan }) }).catch(() => {});
      await load();
    })();
  }, [load]);

  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  function validateApplication(form: any, terms: boolean) {
    const errs: string[] = [];
    if (!String(form.fullName ?? "").trim()) errs.push("Enter your full name.");
    if (!String(form.phone ?? "").trim()) errs.push("Enter your phone / WhatsApp number.");
    if (!String(form.name ?? "").trim()) errs.push("Enter your business / store name.");
    if (!String(form.slug ?? "").trim()) errs.push("Choose a store link name.");
    if (!String(form.category ?? "").trim()) errs.push("Choose what you sell.");
    if (String(form.description ?? "").trim().length < 20) errs.push("About your store needs at least 20 characters.");
    if (!String(form.sampleInfo ?? "").trim()) errs.push("Add sample products with prices.");
    if (!String(form.whatsapp ?? "").trim()) errs.push("Enter WhatsApp number for orders.");
    if (!String(form.bankName ?? "").trim()) errs.push("Enter payout bank name.");
    if (!String(form.bankAccountName ?? "").trim()) errs.push("Enter payout account name.");
    if (!String(form.bankAccountNumber ?? "").trim() && !form.bankAccountNumberMasked) errs.push("Enter payout account number.");
    if (!terms) errs.push("Please accept the seller terms.");
    setFieldErrors(errs);
    return errs.length === 0;
  }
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
  if (error && !data.store && !data.prefill) return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <h1 className="text-2xl font-black">Store Builder</h1>
      <p className="mt-3 text-muted">{error}</p>
      <a className="btn-primary mt-6" href="/login?next=/account/store">Sign in</a>
    </div>);
  if (!data.store) return (
    <div className="mx-auto max-w-xl py-10">
      <h1 className="text-3xl font-black tracking-tight">Apply to open your store</h1>
      <p className="mt-2 leading-6 text-muted">Your own store link, your products, orders straight to your WhatsApp. One-time store creation fee: ₦1,000, paid after you submit and before approval/opening — no hidden fees. Admin reviews every application. Free plan lists 5 products, Pro 20, Max unlimited.</p>
      <div className="card mt-6 grid gap-3 p-5">
        <ApplicationFields form={create} set={setCreate} email={data.prefill?.email} />
        <Terms checked={create.terms} set={(v: boolean) => setCreate({ ...create, terms: v })} />
        {fieldErrors.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm font-semibold text-error" role="alert">{fieldErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
        {error && <p className="text-sm font-semibold text-error" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={busy} onClick={() => { if (validateApplication(create, create.terms)) act({ action: "create", ...create }); }}>{busy ? "Submitting…" : "Submit application — then pay ₦1,000 creation fee"}</button>
      </div>
    </div>);

  const store = data.store;
  const status = STATUS_COPY[store.status] ?? STATUS_COPY.pending;
  const approved = store.status === "active";
  return (
    <div className="mx-auto max-w-4xl py-8">
      <h1 className="text-3xl font-black tracking-tight">{store.name}</h1>
      <p className="mt-1 break-all text-sm text-muted">
        Your store: <strong className="text-cream">{store.slug}.digitsocialz.com.ng</strong>
        {" · "}<a className="underline" href={`/store-preview/${store.slug}`} target="_blank" rel="noreferrer">Preview store</a>
        {" · "}Plan: <strong className="text-cream">{PLAN_NAME[store.effectivePlan] ?? store.effectivePlan}</strong>
        {store.planExpiresAt && store.effectivePlan !== "free" ? ` until ${new Date(store.planExpiresAt).toLocaleDateString("en-GB")}` : ""}
      </p>
      <div className={`mt-4 rounded-lg p-4 text-sm leading-6 ${status.cls}`} role="status">
        <p className="font-black">{status.label}</p>
        <p>{status.note}</p>
        {store.status === "rejected" && store.rejectionReason &&
          <p className="mt-1"><strong>Reason:</strong> {store.rejectionReason}</p>}
      </div>
      {!(store.creationFeePaidAt || store.creationFeeGrandfathered) && (
        <section className="card mt-4 grid gap-3 border-orange-500/50 p-5" aria-label="Store creation fee">
          <h2 className="text-lg font-black">One-time store creation fee — ₦1,000</h2>
          <p className="text-sm leading-6 text-muted">Pay once before approval. Your store opens only after this fee is paid and admin approves your application. No hidden fees. Existing approved stores are not charged again.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button className="btn-primary w-full" disabled={busy} onClick={() => setFeePin({ method: "wallet" })}>Pay ₦1,000 from wallet</button>
            <button className="btn-secondary w-full" disabled={busy} onClick={() => setFeePin({ method: "paystack" })}>Pay ₦1,000 by card/transfer</button>
          </div>
        </section>)}
      {(store.creationFeePaidAt || store.creationFeeGrandfathered) && store.status !== "active" && (
        <p className="mt-3 text-sm font-semibold text-success" role="status">Creation fee settled{store.creationFeeGrandfathered ? " (existing approved store — no charge)" : ""}. Waiting for admin approval.</p>)}
      {store.inPlanGrace && <p className="mt-3 text-sm font-semibold text-pending" role="status">Your {PLAN_NAME[store.plan]} plan expired — 7-day grace until {new Date(store.planGraceEndsAt).toLocaleDateString("en-GB")}. Renew to keep your product limit; after grace, excess products are hidden, never deleted.</p>}
      {error && <p className="mt-3 text-sm font-semibold text-error" role="alert">{error}</p>}

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[[`Products (${PLAN_LIMIT[store.effectivePlan] === null ? "unlimited" : `${data.products.length} of ${PLAN_LIMIT[store.effectivePlan]}`})`, data.products.length],
          ["Orders", data.orders.length],
          ["Sales (paid)", ngn(data.earnings?.grossKobo ?? 0)],
          ["Store views", store.viewCount]].map(([l, v]) => (
          <div key={l as string} className="stat-tile"><p className="text-2xl font-black">{v as number}</p><p className="text-xs text-muted">{l as string}</p></div>))}
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">{approved ? "Application & payout details" : "Your application"}</h2>
        <ApplicationFields form={appForm} set={setAppForm} email={store.ownerEmail}
          slugLocked={approved || store.status === "suspended"} />
        {!approved && store.status !== "suspended" && <Terms checked={appTerms} set={setAppTerms} />}
        <button className="btn-primary" disabled={busy}
          onClick={() => { if (approved || validateApplication(appForm, appTerms)) act({ action: "application", ...appForm, terms: appTerms }); }}>
          {approved ? "Save details" : store.status === "rejected" ? "Resubmit for approval" : "Update application"}</button>
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">Store settings</h2>
        <input className="input" aria-label="Tagline" value={storeForm.tagline ?? ""} onChange={(e) => setStoreForm({ ...storeForm, tagline: e.target.value })} placeholder="Tagline" />
        <input className="input" aria-label="Logo image link" value={storeForm.logoUrl ?? ""} onChange={(e) => setStoreForm({ ...storeForm, logoUrl: e.target.value })} placeholder="Logo image link (https, optional)" />
        <label className="flex items-center gap-3 text-sm font-bold">Store colour
          <input type="color" className="h-11 w-16" value={storeForm.colour ?? "#FF7A00"} onChange={(e) => setStoreForm({ ...storeForm, colour: e.target.value })} /></label>
        {store.effectivePlan === "premium" && <>
          <input className="input" aria-label="Custom domain" value={storeForm.customDomain ?? ""} onChange={(e) => setStoreForm({ ...storeForm, customDomain: e.target.value })} placeholder="Your domain, e.g. yourshop.com.ng" />
          <p className="text-xs leading-5 text-muted">Max domain: buy your domain from any registrar, point its DNS to Digit Socialz as support instructs, enter it here, then ask support to activate it. Your subdomain keeps working meanwhile.</p>
        </>}
        <button className="btn-primary" disabled={busy} onClick={() => act({ action: "update", ...storeForm })}>Save settings</button>
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">{product.id ? "Edit product" : "Add product"}{!approved ? " (draft — hidden until approval)" : ""}</h2>
        <p className="text-sm text-muted">{PLAN_NAME[store.effectivePlan]} plan: {PLAN_LIMIT[store.effectivePlan] === null ? "unlimited products" : `${data.products.length} of ${PLAN_LIMIT[store.effectivePlan]} products used`}. Set stock for each product; blank stock means unlimited.</p>
        <input className="input" aria-label="Product name" value={product.name} onChange={(e) => setProduct({ ...product, name: e.target.value })} placeholder="Product name" />
        <textarea className="input" aria-label="Product description" value={product.description} onChange={(e) => setProduct({ ...product, description: e.target.value })} placeholder="Description" rows={2} />
        <div className="grid grid-cols-2 gap-3">
          <input className="input" aria-label="Price in naira" inputMode="numeric" value={product.priceNgn} onChange={(e) => setProduct({ ...product, priceNgn: e.target.value })} placeholder="Price ₦" />
          <input className="input" aria-label="Stock" inputMode="numeric" value={product.stock ?? ""} onChange={(e) => setProduct({ ...product, stock: e.target.value })} placeholder="Stock (blank = unlimited)" />
        </div>
        <label className="flex items-center gap-3 text-sm font-bold"><input type="checkbox" className="h-6 w-6 accent-orange-500" checked={product.active !== false} onChange={(e) => setProduct({ ...product, active: e.target.checked })} /> Live on my store (untick to hide)</label>
        <input className="input" aria-label="Photo link" value={product.imageUrl} onChange={(e) => setProduct({ ...product, imageUrl: e.target.value })} placeholder="Photo link (https, optional)" />
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary flex-1" disabled={busy} onClick={async () => {
            const d = await act({ action: "product", product });
            if (d) setProduct({ name: "", description: "", priceNgn: "", stock: "", imageUrl: "", active: true });
          }}>{product.id ? "Save product" : "Add product"}</button>
          {product.id && <button className="btn-secondary" onClick={() => setProduct({ name: "", description: "", priceNgn: "", stock: "", imageUrl: "", active: true })}>Cancel edit</button>}
        </div>
        <div className="grid gap-2">
          {data.products.map((p: any) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3">
              <div className="min-w-0 flex-1"><p className="truncate font-bold">{p.name}</p>
                <p className="text-xs text-muted">{ngn(p.priceKobo)} · {p.stock === null ? "unlimited stock" : p.stock > 0 ? `${p.stock} in stock` : "out of stock"} · {!approved ? "draft" : !p.active ? "hidden" : p.stock === 0 ? "sold out" : "live"}</p></div>
              <button className="btn-ghost min-h-11 px-3" disabled={busy} onClick={() => act({ action: "product", product: { id: p.id, name: p.name, description: p.description, priceNgn: p.priceKobo / 100, stock: p.stock ?? "", imageUrl: p.imageUrl, active: !p.active } })}>{p.active ? "Hide" : "Show"}</button>
              <button className="btn-ghost min-h-11 px-3" onClick={() => setProduct({ id: p.id, name: p.name, description: p.description, priceNgn: p.priceKobo / 100, stock: p.stock ?? "", imageUrl: p.imageUrl, active: p.active })}>Edit</button>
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
        {data.orders.length === 0 && <p className="text-sm text-muted">{approved ? "No orders yet. Share your store link to start selling." : "Orders open after your store is approved."}</p>}
      </section>

      <section className="card mt-6 grid gap-3 p-5">
        <h2 className="text-lg font-black">Plans</h2>
        <p className="text-sm leading-6 text-muted">Free: 5 products, “Powered by Digit Socialz” footer. Pro ₦3,000 for 30 days: 20 products, no footer, analytics. Max ₦7,500 for 30 days: unlimited products, your own domain, priority support. One-off payment, no auto-renew. Expired plans get 7 days grace, then excess products are hidden — nothing is deleted.{!approved ? " Plans open after admin approves your store." : ""}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["pro", "premium"] as const).map((plan) => (
            <div key={plan} className="grid gap-2 rounded-lg border border-line p-3">
              <p className="font-black">{plan === "pro" ? "Pro — ₦3,000 / 30 days · 20 products" : "Max — ₦7,500 / 30 days · unlimited"}</p>
              <button className="btn-primary w-full" disabled={busy || !approved} onClick={() => setPlanPin({ plan, method: "wallet" })}>Pay from wallet</button>
              <button className="btn-secondary w-full" disabled={busy || !approved} onClick={() => setPlanPin({ plan, method: "paystack" })}>Pay by card/transfer</button>
            </div>))}
        </div>
      </section>
      <TransactionPinPrompt open={Boolean(planPin)}
        title={planPin ? `Pay for ${PLAN_NAME[planPin.plan]} plan` : "Confirm plan payment"}
        onClose={() => setPlanPin(null)}
        onPin={(pin) => { const p = planPin; setPlanPin(null);
          if (p) act({ plan: p.plan, method: p.method, pin, expectedAmountKobo: p.plan === "pro" ? 300_000 : 750_000 }, "/api/seller/plan"); }} />
      <TransactionPinPrompt open={Boolean(feePin)} title="Pay ₦1,000 store creation fee"
        onClose={() => setFeePin(null)}
        onPin={(pin) => { const f = feePin; setFeePin(null);
          if (f) act({ method: f.method, pin, expectedAmountKobo: 100_000 }, "/api/seller/creation-fee"); }} />
    </div>
  );
}
