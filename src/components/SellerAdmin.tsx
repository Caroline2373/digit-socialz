"use client";
import { useCallback, useEffect, useState } from "react";
export default function SellerAdmin() {
  const [stores, setStores] = useState<any[] | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/admin/sellers"); const d = await res.json();
    setStores(d.stores ?? []);
    if (d.setupPending) setNote("Run supabase/seller-stores.sql to enable Store Builder.");
  }, []);
  useEffect(() => { load(); }, [load]);
  async function act(body: any) {
    const res = await fetch("/api/admin/sellers", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json(); if (!res.ok) setNote(d.error || "Failed."); await load();
  }
  return (
    <section id="seller-stores" className="card grid gap-3 p-5">
      <h2 className="text-lg font-black">Seller stores</h2>
      {note && <p className="text-sm text-muted">{note}</p>}
      {stores === null && <p className="text-sm text-muted">Loading…</p>}
      {stores?.map((s) => (
        <div key={s.id} className="grid gap-2 rounded-lg border border-line p-3 text-sm leading-6">
          <p className="font-bold">{s.name} <span className="font-normal text-muted">({s.slug}.digitsocialz.com.ng)</span></p>
          <p className="text-muted">{s.ownerEmail} · {s.effectivePlan} · {s.status} · {s.productCount} products · {s.viewCount} views{s.customDomain ? ` · ${s.customDomain}` : ""}</p>
          <div className="flex flex-wrap gap-2">
            <a className="btn-ghost min-h-11 px-3" href={`/store-preview/${s.slug}`} target="_blank" rel="noreferrer">View store</a>
            {s.status === "active"
              ? <button className="btn-ghost min-h-11 px-3" onClick={() => act({ action: "status", id: s.id, status: "suspended" })}>Suspend</button>
              : <button className="btn-ghost min-h-11 px-3" onClick={() => act({ action: "status", id: s.id, status: "active" })}>Reactivate</button>}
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
