"use client";
import { useEffect, useState } from "react";
import { formatKobo } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";
import AdminToggle from "./AdminToggle";

export default function SmsAdmin() {
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(""); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [syncProg, setSyncProg] = useState<{done:number;total:number}|null>(null);
  const [markup, setMarkup] = useState("45"); const [minPrice, setMinPrice] = useState("0"); const [fx, setFx] = useState("1700");
  const [tab,setTab]=useState<"overview"|"pricing"|"orders"|"providers"|"users">("overview"); const [priceQ, setPriceQ] = useState(""); const [priceCountry, setPriceCountry] = useState("");
  const [priceRows, setPriceRows] = useState<any[]>([]); const [editSell, setEditSell] = useState<Record<string,string>>({});
  const load = async (qs = "") => {
    const j = await fetchWithTimeout(`/api/admin/sms?${qs ? `${qs}&` : ""}_=${Date.now()}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j) { setD(j); if (Array.isArray(j.priceRows)) setPriceRows(j.priceRows); setMarkup(String(j.settings?.markupPercent ?? 45)); setMinPrice(String((j.settings?.minPriceKobo ?? 0) / 100)); setFx(String(j.settings?.usdRateNgn ?? 1700));
      if (j.syncProgress?.total) setSyncProg({ done: j.syncProgress.cursor, total: j.syncProgress.total }); }
  };
  useEffect(() => { load(); }, []);
  async function syncAll(restart = false) {
    setBusy("sync"); setMsg(""); setErr("");
    let batches = 0, inserted = 0, services = 0, skipped = 0, skippedRecent = 0;
    const errs: string[] = []; let signal = "";
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      for (;;) {
        const r = await fetchWithTimeout("/api/admin/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync", restart: restart && batches === 0 }) }, 90_000);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Sync failed — tap Resume sync to continue from where it stopped.");
        batches++; inserted += j.inserted ?? 0; services += j.servicesSeen ?? 0;
        skipped += j.skippedNoPrice ?? 0; skippedRecent += j.skippedRecent ?? 0;
        if (j.signalUsa) signal = j.signalUsa;
        errs.push(...(j.countryErrors ?? []).filter((e: string) => !/rate limit/i.test(e)), ...(j.dbErrors ?? []));
        setSyncProg({ done: j.progress ?? 0, total: j.countries ?? 201 });
        if (j.completed || !j.remaining) {
          setMsg(`Catalog fully synced: ${j.progress}/${j.countries} countries — it will NOT restart by itself. ${inserted} rows saved this run, ${services} services seen (${skipped} skipped${skippedRecent ? `, ${skippedRecent} countries already fresh` : ""}).${signal ? " " + signal + "." : ""}${errs.length ? " Errors: " + errs.join(" | ") : ""}`);
          break;
        }
        if (j.rateLimited) {
          // Respect AcctGlobe's cooldown: count down on screen, then
          // auto-resume from the exact same country — no tap needed.
          let left = Math.max(5, j.retryAfterSeconds || 60);
          while (left > 0) {
            setMsg(`AcctGlobe rate limit — pausing ${left}s, then auto-resuming at ${j.nextCountry || "the next country"}. Progress ${j.progress}/${j.countries} is saved; keep this page open, do not tap again.`);
            await wait(1000); left--;
          }
          continue;
        }
        if ((j.countryErrors ?? []).length || (j.dbErrors ?? []).length) {
          throw new Error([...(j.countryErrors ?? []), ...(j.dbErrors ?? [])].join(" | "));
        }
        setMsg(`Syncing automatically… ${j.progress}/${j.countries} countries done, ${j.remaining} left${j.nextCountry ? ` — next: ${j.nextCountry}` : ""}. Keep this page open.`);
        if (batches > 200) throw new Error("Sync paused after 200 batches — tap Resume sync to continue.");
        await wait(2500); // pace batches so the provider is not hammered
      }
      await load();
    } catch (e) {
      setErr((e instanceof Error ? e.message : "Sync failed.") + " Progress is saved at the exact country — tap Resume sync to continue, it will not start over.");
      await load().catch(() => {});
    } finally { setBusy(""); }
  }
  async function searchPrices() {
    setBusy("price_search"); setErr("");
    try {
      const qs = new URLSearchParams({ q: priceQ.trim(), country: priceCountry.trim() });
      const j = await fetchWithTimeout(`/api/admin/sms?${qs}`, { cache: "no-store" }).then((r) => r.json());
      setPriceRows(j.priceRows ?? []); setEditSell({});
      setMsg(`Found ${(j.priceRows ?? []).length} price rows (cheapest first, max 50). Edit sell price ₦ then Save price.`);
    } catch { setErr("Price search failed — try again."); }
    finally { setBusy(""); }
  }
  async function act(body: any, label: string) {
    setBusy(label); setErr(""); setMsg(label === "price_override" ? `Saving ${body.serviceName ?? ""} (${body.countryName ?? ""}) sell price…` : "");
    try {
      const r = await fetchWithTimeout("/api/admin/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" }, 90_000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${j.error || JSON.stringify(j).slice(0,300) || "Failed."}`);
      setMsg(label === "sync" ? `Catalog synced: ${j.options} sellable options saved (${j.inserted ?? j.options} rows) from ${(j.batchCountries??[]).join(", ") || "batch"}. Progress ${j.progress ?? "?"}/${j.countries} countries${j.remaining ? ` — ${j.remaining} left, tap Sync catalog again to continue` : " — all countries done, next sync refreshes from the start"}. ${j.servicesSeen ?? "?"} services, currencies ${(j.currencies??[]).join("/")||"NGN"} (${j.skippedNoPrice} skipped).${j.signalUsa ? " " + j.signalUsa + "." : ""}${(j.countryErrors??[]).length ? " Country errors: " + j.countryErrors.join(" | ") : ""}${(j.dbErrors??[]).length ? " DB errors: " + j.dbErrors.join(" | ") : ""}`
        : label === "settings" ? "SMS pricing saved — applies to all orders instantly."
        : label === "price_override" ? `✓ Sell price saved — DB readback ${j.diagnostic?.readbackKobo != null ? formatKobo(j.diagnostic.readbackKobo) : "?"} for ${j.diagnostic?.serviceName ?? body.serviceName} (${j.diagnostic?.countryName ?? body.countryName}), key ${j.diagnostic?.priceKey ?? "?"}, ${j.diagnostic?.overrideCount ?? "?"} custom price(s) active. Refresh the page and search again — it must stay; screenshot this message if it does not.`
        : label === "price_reset" ? `✓ Custom price removed (key ${j.diagnostic?.priceKey ?? "?"}, readback none) — global markup applies again.` : label === "dry_run" ? (j.message || "Dry-run finished.") : "Done.");
      if (label === "price_override" || label === "price_reset") {
        setEditSell({});
        // Reload WITH the current search so saved rows stay on screen
        // (plain load() replaced them with cheapest list = looked unsaved).
        await load(new URLSearchParams({ q: priceQ.trim(), country: priceCountry.trim() }).toString());
      } else await load();
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed."); }
    finally { setBusy(""); }
  }
  if (!d) return <section className="card admin-section-card min-w-0 overflow-hidden"><h2>SMS verification</h2><p className="admin-help"><b>SMS v19</b> · Loading stored custom prices…</p></section>;
  return (
    <div className="min-w-0 space-y-4 pb-28" style={{color:"var(--bg)",fontSize:16}}>
      <div role="tablist" aria-label="SMS admin" className="flex flex-wrap gap-2 rounded-2xl p-2" style={{background:"var(--bg)",border:"1px solid var(--c-line)"}}>
        {(["overview","orders","pricing","providers","users"] as const).map(t=><button key={t} role="tab" aria-selected={tab===t} onClick={()=>setTab(t)} className="min-h-12 shrink-0 rounded-xl px-4 text-base font-bold capitalize" style={tab===t?{background:"var(--c-accent)",color:"white"}:{background:"white",color:"var(--bg)",border:"1px solid var(--c-line)"}}>{t==="overview"?"Overview":t==="pricing"?"Pricing":t==="providers"?"Providers":t==="users"?"Users":"Orders"}</button>)}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-4">
        {[["Catalog",`${d.optionsAvailable ?? 0}`],["Countries",d.syncProgress?`${d.syncProgress.cursor}/${d.syncProgress.total}`:"—"],["Provider wallet",d.providerBalanceKobo!=null?formatKobo(d.providerBalanceKobo):"—"],["Profit",`${d.settings?.markupPercent ?? 45}%`]].map(([k,v])=><div key={k} className="rounded-2xl p-4" style={{background:"#fff",border:"1px solid var(--c-line)"}}><p className="text-sm font-bold">{k}</p><p className="mt-1 break-words text-lg font-extrabold" style={{color:"var(--c-accent)"}}>{v}</p></div>)}
      </div>
      {(tab==="overview"||tab==="providers") && <section className="card admin-section-card min-w-0 overflow-hidden">
        <h2>SMS verification (AcctGlobe)</h2>
        <p role="status" className="admin-help" style={{border:"2px solid var(--c-accent)",borderRadius:12,padding:"10px 12px",fontWeight:700}}>SMS v{d.smsVersion ?? "?"} · Stored custom prices: {(d.overrideRows ?? []).length} row(s){(d.overrideRows ?? []).map((r: any) => <span key={r.key}> · {r.key} = {r.sellKobo != null ? formatKobo(r.sellKobo) : "reset"}</span>)}{d.overrideRowsError ? ` · READ ERROR: ${d.overrideRowsError}` : ""}{d.lastPriceAttempt ? ` · Last save attempt: ${d.lastPriceAttempt.serviceName ?? "?"} (${d.lastPriceAttempt.countryName ?? "?"}) ${d.lastPriceAttempt.sellKobo != null ? formatKobo(d.lastPriceAttempt.sellKobo) : "reset"} · ${d.lastPriceAttempt.ok ? "✓ saved" : d.lastPriceAttempt.stage ?? "pending"} · ${d.lastPriceAttempt.at ?? ""}` : " · Last save attempt: none recorded — if you tapped Save and this stays none, the tap never reached the server"}</p>
        <p className="admin-help">
          API key {d.configured ? "set in Cloudflare ✓" : "NOT set — add ACCT_GLOBE_API_KEY secret"} ·
          SQL {d.ready ? "ready ✓" : "not run yet — run supabase/sms-verification.sql"} ·
          Provider wallet {d.providerBalanceKobo != null ? formatKobo(d.providerBalanceKobo) : d.providerBalanceRaw}
          {d.providerWalletNote ? ` (${d.providerWalletNote})` : ""} ·
          Catalog {d.optionsAvailable} sellable / {d.optionsTotal} total.
          {d.syncProgress ? ` Sync progress ${d.syncProgress.cursor}/${d.syncProgress.total} countries${d.syncProgress.completed ? " — complete ✓ (will not restart by itself)" : d.syncProgress.nextCountry ? ` — next: ${d.syncProgress.nextCountry}` : ""}.` : ""}
        </p>
        {d.providerBalanceKobo != null && ((d.cheapest ?? [])[0] ? d.providerBalanceKobo < d.cheapest[0].costKobo : d.providerBalanceKobo < 50000) && (
          <p role="alert" className="admin-help"><b>Top up AcctGlobe first:</b> provider wallet is {formatKobo(d.providerBalanceKobo)} — {(d.cheapest ?? [])[0] ? `below the cheapest option (${formatKobo(d.cheapest[0].costKobo)}), so a test order would fail` : "likely below the cheapest number, so a test order would probably fail"}. Fund it before the test order; syncing itself is free.</p>
        )}
        <p className="admin-help">Order of launch: run SQL → Sync catalog → Free dry-run test (402 proof, no money) → check cheapest cost below → funded admin-preview test order on /sms-verification (sign in as customer + admin) → only then switch SMS on here AND in Settings → Website sections.</p>
        <div className="admin-quick">
          <button disabled={busy !== "" || Boolean(d.syncProgress?.completed)} onClick={() => syncAll(false)} className="btn-primary min-h-11">{busy === "sync" ? `Syncing ${syncProg ? `${syncProg.done}/${syncProg.total}` : ""}…` : d.syncProgress?.completed ? `Fully synced ✓ ${d.syncProgress.total}/${d.syncProgress.total}` : (d.syncProgress && d.syncProgress.cursor > 0 && d.syncProgress.cursor < d.syncProgress.total ? "Resume sync" : "Sync catalog")}</button>
          {d.syncProgress?.completed && <button disabled={busy !== ""} onClick={() => { if (confirm("Refresh all prices from the first country? This is slow and rate-limited; the current catalog stays usable meanwhile.")) syncAll(true); }} className="btn-ghost min-h-11">Refresh prices from start</button>}
          <a href="/sms-verification" className="btn-ghost inline-flex min-h-11 items-center">Open admin preview →</a>
          <button disabled={busy !== ""} onClick={() => { if (confirm("Free dry-run: attempt cheapest SMS order only if AcctGlobe wallet is below its price, expecting HTTP 402 with no debit. It aborts if wallet can cover it. Continue?")) act({ action: "dry_run" }, "dry_run"); }} className="btn-ghost min-h-11">{busy === "dry_run" ? "Dry-running…" : "Free dry-run test (402 proof)"}</button>
        </div>
        {syncProg && <div aria-label="Sync progress" style={{height:10,background:"var(--c-line)",borderRadius:999,overflow:"hidden",margin:"8px 0"}}><div style={{height:"100%",width:`${syncProg.total?Math.round(syncProg.done/syncProg.total*100):0}%`,background:"var(--c-accent)",transition:"width .3s"}} /></div>}
        {syncProg && <p className="admin-help">{syncProg.done}/{syncProg.total} countries ({syncProg.total?Math.round(syncProg.done/syncProg.total*100):0}%)</p>}
        {msg && <p role="status" className="admin-help">{msg}</p>}
        {err && <p role="alert" className="admin-help">{err}</p>}
        <AdminToggle label="SMS orders ON" help="Master switch. Keep OFF until the cheapest test order proves number + code + refund. Website section visibility is separate (Settings)."
          checked={Boolean(d.settings?.enabled)} disabled={busy !== ""}
          onChange={(v) => act({ action: "settings", enabled: v }, "settings")} />
        <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-bold">Your profit markup % (all orders)
            <input value={markup} onChange={(e) => setMarkup(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="input mt-1 w-full min-w-0 max-w-full" />
          </label>
          <label className="block text-sm font-bold">Minimum price ₦
            <input value={minPrice} onChange={(e) => setMinPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="input mt-1 w-full min-w-0 max-w-full" />
          </label>
          <label className="block text-sm font-bold">USD→₦ rate (if provider prices USD)
            <input value={fx} onChange={(e) => setFx(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="input mt-1 w-full min-w-0 max-w-full" />
          </label>
          <div className="flex items-end"><button disabled={busy !== ""} className="btn-primary min-h-11 w-full"
            onClick={() => act({ action: "settings", markupPercent: Number(markup) || 0, minPriceKobo: Math.round((Number(minPrice) || 0) * 100), usdRateNgn: Number(fx) || 1700 }, "settings")}>Save pricing</button></div>
        </div>
        <p className="admin-help">Sell price = real provider cost + your profit markup % (45% = cost × 1.45, never below minimum), applied instantly when you save — no re-sync needed. Per-service prices below override the global markup. NGN provider prices are never currency-converted. Customers see final price only. One tap syncs all countries automatically — keep this page open until it finishes.</p>
      </section>}
      {tab==="pricing" && <section className="card admin-section-card min-w-0 overflow-hidden">
        <h2>Update prices yourself</h2>
        {msg && <p role="status" className="admin-help" style={{fontWeight:700}}>{msg}</p>}
        {err && <p role="alert" className="admin-help" style={{fontWeight:700}}>{err}</p>}
        <p className="admin-help">Global profit is <b>{d.settings?.markupPercent ?? 45}%</b> on every order. To set a special price for one service/country, search it, type your sell price in ₦, tap Save price. Reset returns it to the global %. {d.overrideCount ? `${d.overrideCount} custom price(s) active.` : "No custom prices yet."} Cost/profit show here only — customers see final price only. (SMS v{d.smsVersion ?? "?"})</p>
        <p className="admin-help"><b>Stored custom prices (read from database just now):</b> {(d.overrideRows ?? []).length} row(s)
          {(d.overrideRows ?? []).map((r: any) => <span key={r.key}> · {r.key} = {r.sellKobo != null ? formatKobo(r.sellKobo) : "reset"}</span>)}
          {d.overrideRowsError ? ` · READ ERROR: ${d.overrideRowsError} — screenshot this to Muse.` : ""}</p>
        <div className="mt-3 flex flex-wrap gap-2 pb-1">{["WhatsApp","Telegram","Signal","Google","Facebook","Instagram"].map(x=><button key={x} type="button" onClick={()=>setPriceQ(x)} className="min-h-11 shrink-0 rounded-full px-4 text-base font-bold" style={priceQ===x?{background:"var(--c-accent)",color:"#fff"}:{background:"var(--bg)",color:"var(--bg)",border:"1px solid var(--c-line)"}}>{x}</button>)}</div>
        <div className="mt-3 flex flex-wrap gap-2 pb-1">{["United States","United Kingdom","Canada","NG"].map(x=><button key={x} type="button" onClick={()=>setPriceCountry(x)} className="min-h-11 shrink-0 rounded-full px-4 text-base font-semibold" style={priceCountry===x?{background:"var(--c-accent)",color:"#fff"}:{background:"#fff",color:"var(--bg)",border:"1px solid var(--c-line)"}}>{x}</button>)}</div>
        <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-base font-bold">Service (e.g. WhatsApp, Signal)
            <input value={priceQ} onChange={(e) => setPriceQ(e.target.value)} placeholder="Search service" className="input mt-1 w-full min-w-0 max-w-full" /></label>
          <label className="block text-sm font-bold">Country (e.g. United States)
            <input value={priceCountry} onChange={(e) => setPriceCountry(e.target.value)} placeholder="Any country" className="input mt-1 w-full min-w-0 max-w-full" /></label>
          <div className="flex items-end"><button type="button" disabled={busy !== ""} onClick={searchPrices} className="btn-primary min-h-11 w-full">{busy === "price_search" ? "Searching…" : "Search prices"}</button></div>
        </div>
        {!priceRows.length && <p className="admin-help">Cheapest synced prices load here — or search a service/country above.</p>}
        <ul className="admin-mini-list">{(priceRows.length ? priceRows : (d.cheapest ?? [])).map((o: any) => (
          <li key={o.optionKey} style={{flexWrap:"wrap",gap:8}}>
            <span className="min-w-0 flex-1 break-words" style={{minWidth:0}}><b className="text-cream">{o.serviceName}</b><p>{o.countryName}{o.overrideKobo ? ` · ✓ custom price saved (${o.priceKey ?? ""})` : ""}</p>
            <p>cost {formatKobo(o.costKobo)} → sell {formatKobo(o.sellKobo)} · profit {formatKobo(o.profitKobo)}</p></span>
            <span style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
              <label className="text-sm font-bold">Sell ₦
                <input inputMode="decimal" style={{width:"100%",maxWidth:160,marginLeft:0}} className="input"
                  value={editSell[o.optionKey] ?? String((o.sellKobo ?? 0) / 100)}
                  onChange={(e) => setEditSell((m) => ({ ...m, [o.optionKey]: e.target.value.replace(/[^\d.]/g, "") }))} /></label>
              <button type="button" disabled={busy !== ""} className="btn-primary min-h-11"
                onClick={() => act({ action: "price_override", optionKey: o.optionKey, serviceName: o.serviceName, countryName: o.countryName, sellKobo: Math.round((Number(editSell[o.optionKey] ?? (o.sellKobo / 100)) || 0) * 100) }, "price_override")}>{busy === "price_override" ? "Saving…" : "Save price"}</button>
              {o.overrideKobo ? <button type="button" disabled={busy !== ""} className="btn-ghost min-h-11"
                onClick={() => act({ action: "price_override", optionKey: o.optionKey, serviceName: o.serviceName, countryName: o.countryName, sellKobo: null }, "price_reset")}>Reset</button> : null}
            </span>
          </li>
        ))}</ul>
      </section>}
      {(tab==="orders"||tab==="users") && <section className="card admin-section-card min-w-0 overflow-hidden">
        <h2>Recent SMS orders</h2>
        {!(d.orders ?? []).length && <p className="admin-help">No SMS orders yet.</p>}
        <ul className="admin-mini-list">{(d.orders ?? []).map((o: any) => (
          <li key={o.reference}><span className="min-w-0 flex-1 break-words"><b className="text-cream">{o.serviceName} · {o.countryName}</b>
            <p>{o.reference} · {o.email} · {o.status} · code {o.codeReceived ? "received" : "not yet"} · {o.phoneMasked ?? ""}</p></span>
            <span className="text-right"><b className="money text-cream">{formatKobo(o.amountKobo)}</b><p>cost {formatKobo(o.costKobo)}</p>
            <button disabled={busy !== ""} onClick={() => act({ action: "refresh", reference: o.reference }, "refresh")} className="btn-ghost min-h-11">Refresh</button>
            {!o.codeReceived && o.refundedKobo < o.amountKobo && <button disabled={busy !== ""} onClick={() => { if (confirm(`Refund ${o.reference} in full?`)) act({ action: "refund", reference: o.reference }, "refund"); }} className="btn-ghost min-h-11">Refund</button>}
            </span></li>
        ))}</ul>
      </section>}
    </div>
  );
}
