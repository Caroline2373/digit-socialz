"use client";
import { useCallback, useEffect, useState } from "react";
const ngn = (k: number) => "₦" + (k / 100).toLocaleString("en-GB");
const LABEL: Record<string, string> = { pending: "⏳ Pending approval", active: "✅ Approved / open",
  rejected: "❌ Rejected", suspended: "⛔ Suspended" };
export default function SellerAdmin() {
  const [stores, setStores] = useState<any[] | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/admin/sellers"); const d = await res.json();
    setStores(d.stores ?? []); setPendingCount(d.pendingCount ?? 0);
    if (d.setupPending) setNote("Run supabase/seller-stores.sql to enable Store Builder.");
  }, []);
  useEffect(() => { load(); }, [load]);
  async function act(body: any) {
    const res = await fetch("/api/admin/sellers", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json(); setNote(res.ok ? "" : (d.error || "Failed.")); await load();
  }
  return (
    <section id="seller-stores" className="card grid gap-2">
      <h2 className="flex flex-wrap items-center gap-2 font-extrabold text-cream">Seller stores
        {pendingCount > 0 && <span className="rounded-full bg-pending px-2.5 py-0.5 text-xs font-black text-on-accent">{pendingCount} waiting approval</span>}
      </h2>
      <p className="admin-help">People who applied for their own store. New stores stay hidden until you approve them — check the seller, sample products and payout bank first.</p>
      {note && <p className="text-sm font-semibold text-error" role="alert">{note}</p>}
      {stores === null && <p className="text-sm text-muted">Loading…</p>}
      {stores?.map((s) => (
        <div key={s.id} className="admin-row grid gap-2 text-sm leading-6">
          <p className="font-bold">{s.name} <span className="font-normal text-muted">({s.slug}.digitsocialz.com.ng)</span>
            {" · "}<span>{LABEL[s.status] ?? s.status}</span></p>
          <p className="text-muted">{s.ownerEmail} · {s.effectivePlan === "premium" ? "Max" : s.effectivePlan} · {s.productCount} products · creation fee {s.creationFeePaidAt ? "paid" : s.creationFeeGrandfathered ? "grandfathered" : "UNPAID ₦1,000"} · {s.viewCount} views{s.customDomain ? ` · ${s.customDomain}` : ""}</p>
          <details className="admin-fold" style={{marginTop:0}}><summary>Application details — seller, samples, payout bank</summary><div className="admin-fold-body grid gap-1">
            <p><strong>Seller:</strong> {s.fullName || "—"} · {s.phone || "—"}</p>
            <p><strong>Category:</strong> {s.category || "—"}</p>
            <p className="whitespace-pre-line"><strong>About:</strong> {s.description || "—"}</p>
            <p className="whitespace-pre-line"><strong>Sample products:</strong> {s.sampleInfo || "—"}</p>
            <p><strong>Payout bank:</strong> {s.bankName || "—"} · {s.bankAccountName || "—"} · {s.bankAccountNumber || "—"}</p>
            <p><strong>WhatsApp orders:</strong> {s.whatsapp || "—"}</p>
            {s.applicationSubmittedAt && <p className="text-muted">Applied {new Date(s.applicationSubmittedAt).toLocaleString("en-GB")}</p>}
            {s.status === "rejected" && s.rejectionReason && <p className="text-error"><strong>Rejection reason:</strong> {s.rejectionReason}</p>}
            {s.products?.length > 0 && <p><strong>Draft products:</strong> {s.products.map((p: any) => `${p.name} (${ngn(p.priceKobo)})`).join(", ")}</p>}
          </div></details>
          <div className="flex flex-wrap gap-2">
            <a className="btn-ghost min-h-11 px-3" href={`/store-preview/${s.slug}`} target="_blank" rel="noreferrer">View store</a>
            {(s.status === "pending" || s.status === "rejected") && <>
              <button className="btn-primary min-h-11 px-4" onClick={() => {
                if (window.confirm(`Approve ${s.name}? Their store will open to the public.`))
                  act({ action: "approve", id: s.id });
              }}>Approve store</button>
              <button className="btn-ghost min-h-11 px-3" onClick={() => {
                const reason = window.prompt("Reason for rejection (seller will see this):", "");
                if (reason?.trim()) act({ action: "reject", id: s.id, reason });
              }}>Reject</button>
            </>}
            {s.status === "active" &&
              <button className="btn-ghost min-h-11 px-3" onClick={() => act({ action: "status", id: s.id, status: "suspended" })}>Suspend</button>}
            {s.status === "suspended" &&
              <button className="btn-ghost min-h-11 px-3" onClick={() => act({ action: "status", id: s.id, status: "active" })}>Reactivate</button>}
            <button className="btn-ghost min-h-11 px-3" onClick={() => {
              const code = window.prompt("Paystack subaccount code for online-payment split (ACCT_…), blank to clear:", s.paystackSubaccount ?? "");
              if (code !== null) act({ action: "subaccount", slug: s.slug, code });
            }}>Payment split</button>
          </div>
        </div>))}
      {stores?.length === 0 && !note && <p className="text-sm text-muted">No seller stores yet.</p>}
    </section>
  );
}
