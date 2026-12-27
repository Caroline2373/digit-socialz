"use client";
import { useEffect, useState } from "react";
import { formatKobo } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";
import AdminToggle from "./AdminToggle";

export default function SmsAdmin() {
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(""); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [syncProg, setSyncProg] = useState<{done:number;total:number}|null>(null);
  const [markup, setMarkup] = useState("30"); const [minPrice, setMinPrice] = useState("0"); const [fx, setFx] = useState("1700");
  const load = async () => {
    const j = await fetchWithTimeout("/api/admin/sms", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j) { setD(j); setMarkup(String(j.settings?.markupPercent ?? 30)); setMinPrice(String((j.settings?.minPriceKobo ?? 0) / 100)); setFx(String(j.settings?.usdRateNgn ?? 1700)); }
  };
  useEffect(() => { load(); }, []);
  async function syncAll() {
    setBusy("sync"); setMsg(""); setErr("");
    let batches=0, inserted=0, services=0, skipped=0; const errs:string[]=[]; let signal="";
    try {
      for (;;) {
        const r = await fetchWithTimeout("/api/admin/sms", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({action:"sync"}) }, 90_000);
        const j = await r.json().catch(()=>({}));
        if (!r.ok) throw new Error(j.error || "Sync failed — tap Resume sync to continue from where it stopped.");
        batches++; inserted += j.inserted ?? 0; services += j.servicesSeen ?? 0; skipped += j.skippedNoPrice ?? 0;
        if (j.signalUsa) signal=j.signalUsa;
        errs.push(...(j.countryErrors??[]), ...(j.dbErrors??[]));
        setSyncProg({done:j.progress ?? 0,total:j.countries ?? 201});
        setMsg(`Syncing automatically… ${j.progress ?? "?"}/${j.countries ?? 201} countries done${j.remaining?`, ${j.remaining} left — keep this page open`:""}.`);
        if (!j.remaining) { setMsg(`Catalog fully synced: ${j.progress}/${j.countries} countries, ${inserted} rows saved this run, ${services} services seen (${skipped} skipped).${signal?" "+signal+".":""}${errs.length?" Errors: "+errs.join(" | "):""}`); break; }
        if (batches>40) throw new Error("Sync paused after 40 batches — tap Resume sync to continue.");
      }
      await load();
    } catch(e){ setErr((e instanceof Error?e.message:"Sync failed.")+" Progress is saved — tap Resume sync to continue, no need to start over."); await load().catch(()=>{}); }
    finally{ setBusy(""); }
  }
  async function act(body: any, label: string) {
    setBusy(label); setMsg(""); setErr("");
    try {
      const r = await fetchWithTimeout("/api/admin/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 90_000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed.");
      setMsg(label === "sync" ? `Catalog synced: ${j.options} sellable options saved (${j.inserted ?? j.options} rows) from ${(j.batchCountries??[]).join(", ") || "batch"}. Progress ${j.progress ?? "?"}/${j.countries} countries${j.remaining ? ` — ${j.remaining} left, tap Sync catalog again to continue` : " — all countries done, next sync refreshes from the start"}. ${j.servicesSeen ?? "?"} services, currencies ${(j.currencies??[]).join("/")||"NGN"} (${j.skippedNoPrice} skipped).${j.signalUsa ? " " + j.signalUsa + "." : ""}${(j.countryErrors??[]).length ? " Country errors: " + j.countryErrors.join(" | ") : ""}${(j.dbErrors??[]).length ? " DB errors: " + j.dbErrors.join(" | ") : ""}`
        : label === "settings" ? "SMS settings saved." : "Done.");
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed."); }
    finally { setBusy(""); }
  }
  if (!d) return <section className="card admin-section-card"><h2>SMS verification</h2><p className="admin-help">Loading…</p></section>;
  return (
    <div className="space-y-4">
      <section className="card admin-section-card">
        <h2>SMS verification (AcctGlobe)</h2>
        <p className="admin-help">
          API key {d.configured ? "set in Cloudflare ✓" : "NOT set — add ACCT_GLOBE_API_KEY secret"} ·
          SQL {d.ready ? "ready ✓" : "not run yet — run supabase/sms-verification.sql"} ·
          Provider wallet {d.providerBalanceKobo != null ? formatKobo(d.providerBalanceKobo) : d.providerBalanceRaw} ·
          Catalog {d.optionsAvailable} sellable / {d.optionsTotal} total.
          {d.syncProgress ? ` Sync progress ${d.syncProgress.cursor}/${d.syncProgress.total} countries.` : ""}
        </p>
        {d.providerBalanceKobo != null && ((d.cheapest ?? [])[0] ? d.providerBalanceKobo < d.cheapest[0].costKobo : d.providerBalanceKobo < 50000) && (
          <p role="alert" className="admin-help"><b>Top up AcctGlobe first:</b> provider wallet is {formatKobo(d.providerBalanceKobo)} — {(d.cheapest ?? [])[0] ? `below the cheapest option (${formatKobo(d.cheapest[0].costKobo)}), so a test order would fail` : "likely below the cheapest number, so a test order would probably fail"}. Fund it before the test order; syncing itself is free.</p>
        )}
        <p className="admin-help">Order of launch: run SQL → Sync catalog → check cheapest cost below → admin-preview test order on /sms-verification (sign in as customer + admin) → only then switch SMS on here AND in Settings → Website sections.</p>
        <div className="admin-quick">
          <button disabled={busy !== ""} onClick={syncAll} className="btn-primary min-h-11">{busy === "sync" ? `Syncing ${syncProg?`${syncProg.done}/${syncProg.total}`:""}…` : (d.syncProgress && d.syncProgress.cursor>0 && d.syncProgress.cursor<d.syncProgress.total ? "Resume sync" : "Sync catalog")}</button>
          <a href="/sms-verification" className="btn-ghost inline-flex min-h-11 items-center">Open admin preview →</a>
        </div>
        {syncProg && <div aria-label="Sync progress" style={{height:10,background:"#E4E2EC",borderRadius:999,overflow:"hidden",margin:"8px 0"}}><div style={{height:"100%",width:`${syncProg.total?Math.round(syncProg.done/syncProg.total*100):0}%`,background:"#6D24E4",transition:"width .3s"}} /></div>}
        {syncProg && <p className="admin-help">{syncProg.done}/{syncProg.total} countries ({syncProg.total?Math.round(syncProg.done/syncProg.total*100):0}%)</p>}
        {msg && <p role="status" className="admin-help">{msg}</p>}
        {err && <p role="alert" className="admin-help">{err}</p>}
        <AdminToggle label="SMS orders ON" help="Master switch. Keep OFF until the cheapest test order proves number + code + refund. Website section visibility is separate (Settings)."
          checked={Boolean(d.settings?.enabled)} disabled={busy !== ""}
          onChange={(v) => act({ action: "settings", enabled: v }, "settings")} />
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="block text-sm font-bold">Markup %
            <input value={markup} onChange={(e) => setMarkup(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="input mt-1 w-full" />
          </label>
          <label className="block text-sm font-bold">Minimum price ₦
            <input value={minPrice} onChange={(e) => setMinPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="input mt-1 w-full" />
          </label>
          <label className="block text-sm font-bold">USD→₦ rate (if provider prices USD)
            <input value={fx} onChange={(e) => setFx(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="input mt-1 w-full" />
          </label>
          <div className="flex items-end"><button disabled={busy !== ""} className="btn-primary min-h-11 w-full"
            onClick={() => act({ action: "settings", markupPercent: Number(markup) || 0, minPriceKobo: Math.round((Number(minPrice) || 0) * 100), usdRateNgn: Number(fx) || 1700 }, "settings")}>Save pricing</button></div>
        </div>
        <p className="admin-help">Sell price = real provider cost + your markup % (never below minimum), applied instantly when you save — no re-sync needed. NGN provider prices are never currency-converted. Customers see final price only. One tap syncs all countries automatically — keep this page open until it finishes.</p>
      </section>
      <section className="card admin-section-card">
        <h2>Cheapest: provider cost → your sell price</h2>
        {!(d.cheapest ?? []).length && <p className="admin-help">No catalog yet — sync first.</p>}
        <ul className="admin-mini-list">{(d.cheapest ?? []).map((o: any, i: number) => (
          <li key={i}><span className="flex-1"><b className="text-cream">{o.serviceName}</b><p>{o.countryName}</p></span><span className="text-right"><b className="money text-cream">cost {formatKobo(o.costKobo)} → sell {formatKobo(o.sellKobo ?? o.costKobo)}</b><p>profit {formatKobo(o.profitKobo ?? 0)} at {d.settings?.markupPercent ?? 30}% markup</p></span></li>
        ))}</ul>
      </section>
      <section className="card admin-section-card">
        <h2>Recent SMS orders</h2>
        {!(d.orders ?? []).length && <p className="admin-help">No SMS orders yet.</p>}
        <ul className="admin-mini-list">{(d.orders ?? []).map((o: any) => (
          <li key={o.reference}><span className="flex-1"><b className="text-cream">{o.serviceName} · {o.countryName}</b>
            <p>{o.reference} · {o.email} · {o.status} · code {o.codeReceived ? "received" : "not yet"} · {o.phoneMasked ?? ""}</p></span>
            <span className="text-right"><b className="money text-cream">{formatKobo(o.amountKobo)}</b><p>cost {formatKobo(o.costKobo)}</p>
            <button disabled={busy !== ""} onClick={() => act({ action: "refresh", reference: o.reference }, "refresh")} className="btn-ghost min-h-11">Refresh</button>
            {!o.codeReceived && o.refundedKobo < o.amountKobo && <button disabled={busy !== ""} onClick={() => { if (confirm(`Refund ${o.reference} in full?`)) act({ action: "refund", reference: o.reference }, "refund"); }} className="btn-ghost min-h-11">Refund</button>}
            </span></li>
        ))}</ul>
      </section>
    </div>
  );
}
