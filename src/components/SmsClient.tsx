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
  const filtered = [...options].sort((a, b) => a.priceKobo - b.priceKobo);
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

  return (
    <div className="mt-6 space-y-6">
      {d.adminPreview && <p role="status" className="rounded-xl bg-surface p-4 text-sm font-semibold">Admin preview — hidden from customers. Test here before switching SMS on.</p>}
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold">Get a verification number</h2>
          <p className="text-sm text-muted">Wallet: <b className="text-cream">{d.balanceKobo == null ? "—" : formatKobo(d.balanceKobo)}</b></p>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-bold">Country
            <select value={country} onChange={(e) => { setCountry(e.target.value); setSelected(""); }} className="input mt-1 w-full">
              <option value="">All countries</option>
              {countries.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block text-sm font-bold">Service
            <input value={query} onChange={(e) => { setQuery(e.target.value); setSelected(""); }} placeholder="Signal, WhatsApp, Telegram, Google… (or USA)" className="input mt-1 w-full" />
          </label>
        </div>
        <label className="mt-3 block text-sm font-bold">Number option — final price
          <select value={sel?.optionKey ?? ""} onChange={(e) => setSelected(e.target.value)} className="input mt-1 w-full">
            {filtered.map((o) => <option key={o.optionKey} value={o.optionKey}>{o.serviceName} · {o.countryName} · {formatKobo(o.priceKobo)}</option>)}
          </select>
        </label>
        {!filtered.length && <p className="mt-3 text-sm text-muted">No numbers available for that search right now.</p>}
        {filtered.length > 0 && <p className="mt-2 text-xs text-muted">{filtered.length} cheapest options shown — search a service (e.g. Signal) or pick a country (e.g. United States) to narrow down.</p>}
        {sel && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface p-4">
          <div><p className="font-extrabold">{sel.serviceName} · {sel.countryName}</p>
          <p className="text-sm text-muted">Final price. No code before expiry = full wallet refund.</p></div>
          <b className="text-lg">{formatKobo(sel.priceKobo)}</b>
        </div>}
        {msg && <p role="status" className="mt-3 text-sm font-semibold text-success">{msg}</p>}
        {err && <p role="alert" className="mt-3 text-sm font-semibold text-error">{err}</p>}
        <button disabled={!sel || busy} onClick={() => setPinOpen(true)} className="btn-primary mt-4 min-h-12 w-full disabled:opacity-50">
          {busy ? "Getting your number…" : sel ? `Get number — ${formatKobo(sel.priceKobo)}` : "Get number"}
        </button>
        <p className="mt-2 text-center text-xs text-muted">Paid from wallet with your transaction PIN. <Link href="/account/wallet" className="font-bold text-accent underline">Top up wallet</Link></p>
      </section>

      <section className="card p-5">
        <h2 className="font-extrabold">Your SMS orders</h2>
        {!(d.orders ?? []).length && <p className="mt-2 text-sm text-muted">No SMS orders yet.</p>}
        <ul className="mt-4 space-y-4">
          {(d.orders ?? []).map((o: any) => (
            <li key={o.reference} className="rounded-xl border border-line p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <b>{o.serviceName} · {o.countryName}</b><b>{formatKobo(o.amountKobo)}</b>
              </div>
              <p className="mt-1 text-sm text-muted">{o.reference} · {String(o.status).replace(/_/g, " ")} · {new Date(o.createdAt).toLocaleString("en-GB")}</p>
              {o.phoneNumber && <div className="mt-3 flex items-center gap-2"><code className="flex-1 break-all rounded-lg bg-surface p-3 font-bold">{o.phoneNumber}</code><CopyButton text={o.phoneNumber} /></div>}
              {o.smsCode && <div className="mt-3 flex items-center gap-2"><code className="flex-1 rounded-lg bg-surface p-3 text-center text-2xl font-extrabold tracking-widest">{o.smsCode}</code><CopyButton text={o.smsCode} /></div>}
              {o.smsText && <p className="mt-2 break-words text-sm text-muted">{o.smsText}</p>}
              {o.message && <p className="mt-2 text-sm font-semibold">{o.message}</p>}
              {o.refundedKobo > 0 && <p className="mt-1 text-sm font-semibold text-success">Refunded {formatKobo(o.refundedKobo)} to wallet.</p>}
              {["pending", "waiting_code"].includes(o.status) && <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => act("refresh", o.reference)} className="btn-ghost min-h-11">Check for code</button>
                <button disabled={busy} onClick={() => act("cancel", o.reference)} className="btn-ghost min-h-11">Cancel & refund</button>
              </div>}
            </li>
          ))}
        </ul>
      </section>
      <TransactionPinPrompt open={pinOpen} title={sel ? `SMS verification ${formatKobo(sel.priceKobo)}` : "SMS verification"} onPin={buy} onClose={() => setPinOpen(false)} />
    </div>
  );
}
