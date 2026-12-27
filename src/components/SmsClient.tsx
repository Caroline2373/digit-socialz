"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";
import TransactionPinPrompt from "./TransactionPinPrompt";
import CopyButton from "./CopyButton";

export default function SmsClient() {
  const [d, setD] = useState<any>(null);
  const [country, setCountry] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [tab, setTab] = useState<"buy"|"orders">("buy");
  const [sort, setSort] = useState("price-asc");
  const [countrySearch, setCountrySearch] = useState("");
  const [confirmOpen,setConfirmOpen]=useState(false);
  const [recents,setRecents]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("sms-recents")||"[]")}catch{return[]}});
  const idem = useRef("");
  const load = (c = country, q = query) => fetchWithTimeout(`/api/sms?country=${encodeURIComponent(c)}&q=${encodeURIComponent(q)}`, { cache: "no-store" })
    .then((r) => r.json()).then((j) => setD((p: any) => ({ ...j, countries: j.countries?.length ? j.countries : p?.countries })))
    .catch(() => setErr("Could not load SMS verification."));
  useEffect(() => { load("", ""); }, []);
  // Server-side search (debounced): catalog is thousands of rows, so
  // filtering only the first page hid USA/Signal. USA/US/America work.
  useEffect(() => {
    if (!d) return;
    const t = setTimeout(() => load(country, query), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, query]);
  useEffect(()=>{ const q=query.toLowerCase(); const hit=countries.find(c=>q.includes(c.toLowerCase())) || (q.includes("+234")||q.includes("nigeria")?"Nigeria":q.includes("usa")||q.includes("america")?"United States":""); if(hit && countries.includes(hit) && country!==hit){setCountry(hit); setCountrySearch(hit);} },[query]);
  const remember=(x:string)=>{const n=[x,...recents.filter(r=>r!==x)].slice(0,5);setRecents(n);try{localStorage.setItem("sms-recents",JSON.stringify(n))}catch{}};
  const active = (d?.orders ?? []).some((o: any) => ["pending", "waiting_code", "cancelling"].includes(o.status));
  useEffect(() => {
    if (!active) return;
    const t = setInterval(async () => {
      const j = await fetchWithTimeout("/api/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "poll" }) }).then((r) => r.json()).catch(() => null);
      if (j?.orders) setD((p: any) => p ? { ...p, orders: j.orders, balanceKobo: j.balanceKobo ?? p.balanceKobo } : p);
    }, 8000);
    return () => clearInterval(t);
  }, [active]);
  const options: any[] = d?.options ?? [];
  const countries: string[] = d?.countries?.length ? d.countries
    : [...new Set(options.map((o) => o.countryName).filter(Boolean))].sort();
  const filtered = [...options].sort((a,b)=> sort==="price-desc"?b.priceKobo-a.priceKobo:sort==="name"?String(a.serviceName).localeCompare(String(b.serviceName)):a.priceKobo-b.priceKobo);
  const visibleCountries = countries.filter(c=>c.toLowerCase().includes(countrySearch.trim().toLowerCase()));
  const popular = ["WhatsApp","Telegram","Signal","Google","Facebook","Instagram"];
  const popularCountries = ["United States","United Kingdom","Canada","Nigeria","Germany","France"].filter(c=>countries.includes(c));
  const sel = filtered.find((o) => o.optionKey === selected) ?? filtered[0];

  async function buy(pin: string | null) {
    setPinOpen(false);
    if (!pin || !sel || busy) return;
    setBusy(true); setErr(""); setMsg("");
    if (!idem.current) idem.current = `sms-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      const r = await fetchWithTimeout("/api/sms", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionKey: sel.optionKey, expectedPriceKobo: sel.priceKobo, idempotencyKey: idem.current, pin }) }, 45_000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok && !j.order) throw new Error(j.error || "Could not get your number.");
      idem.current = "";
      setMsg(j.order?.message || "Number ready. Waiting for your code…");
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not get your number."); }
    finally { setBusy(false); }
  }
  async function act(kind: string, reference: string) {
    setBusy(true); setErr("");
    try {
      const r = await fetchWithTimeout("/api/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, reference }) }, 30_000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Action failed.");
      if (j.orders) setD((p: any) => ({ ...p, orders: j.orders, balanceKobo: j.balanceKobo ?? p.balanceKobo }));
    } catch (e) { setErr(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }

  if (!d) return <p className="mt-6 text-sm text-muted">Loading…</p>;
  if (!d.enabled && !d.adminPreview) return <section className="card mt-6 p-5"><h2 className="font-extrabold">Coming soon</h2><p className="mt-2 text-sm text-muted">SMS verification is being tested and is not open yet.</p></section>;
  if (!d.signedIn) return <section className="card mt-6 p-5"><h2 className="font-extrabold">Sign in first</h2><p className="mt-2 text-sm text-muted">Sign in to see countries, services and final prices.</p><Link href="/login?next=/sms-verification" className="btn-primary mt-4 inline-flex">Sign in</Link></section>;

  const purple="#6D24E4", navy="#161924", alt="#F6F5FA", line="#E4E2EC", orange="#FE6301";
  return (
    <div className="mt-6 min-w-0 space-y-6 pb-28" style={{color:navy,fontSize:16}}>
      {d.adminPreview && <p role="status" className="rounded-2xl p-4 text-base font-semibold" style={{background:alt,border:`1px solid ${line}`}}>Admin preview — hidden from customers. Test here before switching SMS on.</p>}
      <div role="tablist" aria-label="SMS verification" className="grid grid-cols-2 gap-2 rounded-2xl p-2" style={{background:alt,border:`1px solid ${line}`}}>
        {(["buy","orders"] as const).map(t=><button key={t} role="tab" aria-selected={tab===t} onClick={()=>setTab(t)} className="min-h-12 rounded-xl px-4 text-base font-bold" style={tab===t?{background:purple,color:"#fff"}:{background:"#fff",color:navy,border:`1px solid ${line}`}}>{t==="buy"?"Get a number":`My orders${(d.orders??[]).length?` (${d.orders.length})`:""}`}</button>)}
      </div>
      {tab==="buy" && <section className="card min-w-0 p-4 sm:p-6" style={{background:"#fff",borderColor:line}}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-xl font-extrabold">Get a verification number</h2><p className="mt-1 text-base" style={{color:navy}}>Choose country and service. Final price only.</p></div>
          <p className="rounded-xl px-4 py-3 text-base" style={{background:navy,color:"#fff"}}>Wallet <b>{d.balanceKobo == null ? "—" : formatKobo(d.balanceKobo)}</b></p>
        </div>
        <div className="mt-5 min-w-0 space-y-4 rounded-2xl p-4" style={{background:"#fff",border:`1px solid ${line}`}}>
          <div>
            <p className="text-base font-bold">Popular services</p>
            <div className="mt-2 flex flex-wrap gap-2 pb-1">{popular.map(x=><button key={x} onClick={()=>{setQuery(x);setSelected("");remember(x);}} className="min-h-11 shrink-0 rounded-full px-4 text-base font-bold" style={query===x?{background:purple,color:"#fff"}:{background:alt,color:navy,border:`1px solid ${line}`}}>{x}</button>)}</div>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className="block min-w-0 text-base font-bold">Search country
              <input value={countrySearch} onChange={e=>setCountrySearch(e.target.value)} placeholder="Type USA, United Kingdom…" className="input mt-2 w-full min-w-0 max-w-full" />
            </label>
            <label className="block min-w-0 text-base font-bold">Country
              <select value={country} onChange={(e) => { setCountry(e.target.value); setSelected(""); }} className="input mt-2 w-full min-w-0 max-w-full">
                <option value="">All countries</option>
                {visibleCountries.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="block min-w-0 text-base font-bold">Service
              <input value={query} onChange={(e) => { setQuery(e.target.value); setSelected(""); }} placeholder="Signal, WhatsApp, Telegram, Google…" className="input mt-2 w-full min-w-0 max-w-full" />
            </label>
            <label className="block min-w-0 text-base font-bold">Sort
              <select value={sort} onChange={e=>setSort(e.target.value)} className="input mt-2 w-full min-w-0 max-w-full">
                <option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Service name A–Z</option>
              </select>
            </label>
          </div>
          {recents.length>0 && <div><p className="text-base font-bold">Recent</p><div className="mt-2 flex flex-wrap gap-2 pb-1">{recents.map(x=><button key={x} onClick={()=>setQuery(x)} className="min-h-11 shrink-0 rounded-full px-4 font-semibold" style={{background:"#fff",border:`1px solid ${line}`}}>{x}</button>)}</div></div>}
          {popularCountries.length>0 && <div className="flex flex-wrap gap-2 pb-1">{popularCountries.map(c=><button key={c} onClick={()=>{setCountry(c);setCountrySearch(c);setSelected("");}} className="min-h-11 shrink-0 rounded-full px-4 text-base font-semibold" style={country===c?{background:purple,color:"#fff"}:{background:"#fff",color:navy,border:`1px solid ${line}`}}>{c}</button>)}</div>}
          {(country||query||countrySearch) && <button onClick={()=>{setCountry("");setQuery("");setCountrySearch("");setSelected("");}} className="min-h-11 rounded-xl px-4 text-base font-bold" style={{background:alt,color:purple,border:`1px solid ${line}`}}>Clear search</button>}
        </div>
        <p className="mt-5 text-base font-bold" aria-live="polite">{filtered.length ? `${filtered.length} option${filtered.length===1?"":"s"} found` : "No options found"}</p>
        {!filtered.length && <div className="mt-3 rounded-2xl p-5 text-base" style={{background:alt,border:`1px solid ${line}`}}>No numbers available for that search. Try another country or service, or clear search.</div>}
        <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Number options">
          {filtered.map(o=>{const activeSel=sel?.optionKey===o.optionKey; return <button key={o.optionKey} role="radio" aria-checked={activeSel} onClick={()=>setSelected(o.optionKey)} className="min-h-24 w-full min-w-0 rounded-2xl p-4 text-left" style={{background:activeSel?alt:"#fff",border:`2px solid ${activeSel?purple:line}`,color:navy}}>
            <span className="flex min-w-0 flex-wrap items-start justify-between gap-3"><span className="min-w-0 break-words"><b className="block text-lg">{o.serviceName}</b><span className="mt-1 block text-base">{o.countryName}</span></span><b className="shrink-0 text-lg" style={{color:purple}}>{formatKobo(o.priceKobo)}</b></span>
            {activeSel && <span className="mt-2 inline-block rounded-full px-3 py-1 text-sm font-bold" style={{background:orange,color:navy}}>Selected</span>}
          </button>;})}
        </div>
        {sel && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4" style={{background:alt,border:`1px solid ${line}`}}>
          <div><p className="text-lg font-extrabold">{sel.serviceName} · {sel.countryName}</p>
          <p className="mt-1 text-base">Final price. No code before expiry = full wallet refund.</p></div>
          <b className="text-xl" style={{color:purple}}>{formatKobo(sel.priceKobo)}</b>
        </div>}
        {msg && <p role="status" className="mt-4 rounded-xl p-4 text-base font-semibold" style={{background:alt}}>{msg}</p>}
        {err && <p role="alert" className="mt-4 rounded-xl p-4 text-base font-semibold" style={{background:alt}}>{err}</p>}
        <button disabled={!sel || busy} onClick={() => setConfirmOpen(true)} className="mt-5 min-h-14 w-full rounded-xl px-5 text-base font-extrabold disabled:opacity-50" style={{background:purple,color:"#fff"}}>
          {busy ? "Getting your number…" : sel ? `Get number — ${formatKobo(sel.priceKobo)}` : "Get number"}
        </button>
        <p className="mt-3 text-center text-base">Paid from wallet with your transaction PIN. <Link href="/account/wallet" className="font-bold underline" style={{color:purple}}>Top up wallet</Link></p>
      </section>}
      {tab==="orders" && <section className="card min-w-0 p-4 sm:p-6" style={{background:"#fff",borderColor:line}}>
        <h2 className="text-xl font-extrabold">Your SMS orders</h2>
        {!(d.orders ?? []).length && <div className="mt-4 rounded-2xl p-5 text-base" style={{background:alt,border:`1px solid ${line}`}}>No SMS orders yet. <button onClick={()=>setTab("buy")} className="font-bold underline" style={{color:purple}}>Get a number</button></div>}
        <ul className="mt-4 space-y-4">
          {(d.orders ?? []).map((o: any) => (
            <li key={o.reference} className="rounded-2xl p-4" style={{border:`1px solid ${line}`,background:"#fff"}}>
              <div className="flex flex-wrap justify-between gap-2"><b className="text-lg">{o.serviceName} · {o.countryName}</b><b style={{color:purple}}>{formatKobo(o.amountKobo)}</b></div>
              <p className="mt-2 text-base">{o.reference} · {String(o.status).replace(/_/g, " ")} · {new Date(o.createdAt).toLocaleString("en-GB")}</p>
              {o.phoneNumber && <div className="mt-3 flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-xl p-3 font-bold" style={{background:alt}}>{o.phoneNumber}</code><CopyButton text={o.phoneNumber} /></div>}
              {o.smsCode && <div className="mt-3 flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 rounded-xl p-3 text-center text-2xl font-extrabold tracking-widest" style={{background:alt}}>{o.smsCode}</code><CopyButton text={o.smsCode} /></div>}
              {o.smsText && <p className="mt-2 break-words text-base">{o.smsText}</p>}
              {["pending","waiting_code"].includes(o.status) && <p className="mt-2 text-base font-bold" style={{color:purple}}>Waiting for code… check again in a few seconds.</p>}
              {o.message && <p className="mt-2 text-base font-semibold">{o.message}</p>}
              {o.refundedKobo > 0 && <p className="mt-1 text-base font-semibold">Refunded {formatKobo(o.refundedKobo)} to wallet.</p>}
              {["pending", "waiting_code"].includes(o.status) && <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => act("refresh", o.reference)} className="min-h-12 rounded-xl px-4 font-bold" style={{background:purple,color:"#fff"}}>Check for code</button>
                <button disabled={busy} onClick={() => act("cancel", o.reference)} className="min-h-12 rounded-xl px-4 font-bold" style={{background:"#fff",color:navy,border:`1px solid ${line}`}}>Cancel & refund</button>
              </div>}
            </li>
          ))}
        </ul>
      </section>}
      {confirmOpen && sel && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto p-4 pb-24" style={{background:"rgba(22,25,36,.45)"}}><div className="max-h-[calc(100dvh-7rem)] w-full max-w-lg overflow-y-auto rounded-3xl p-5" style={{background:"#fff",color:navy}}>
        <h3 className="text-xl font-extrabold">Confirm number</h3>
        <p className="mt-3 text-lg">{sel.serviceName} · {sel.countryName}</p>
        <p className="mt-2 text-2xl font-extrabold" style={{color:purple}}>{formatKobo(sel.priceKobo)}</p>
        <p className="mt-2 text-base">Wallet payment with PIN. No code before expiry = full refund.</p>
        <button onClick={()=>{setConfirmOpen(false);setPinOpen(true);}} className="mt-5 min-h-14 w-full rounded-xl font-extrabold" style={{background:purple,color:"#fff"}}>Continue to PIN</button>
        <button onClick={()=>setConfirmOpen(false)} className="mt-3 min-h-12 w-full rounded-xl font-bold" style={{background:alt,border:`1px solid ${line}`}}>Cancel</button>
      </div></div>}
      <TransactionPinPrompt open={pinOpen} title={sel ? `SMS verification ${formatKobo(sel.priceKobo)}` : "SMS verification"} onPin={buy} onClose={() => setPinOpen(false)} />
    </div>
  );
}
