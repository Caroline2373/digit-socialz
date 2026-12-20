"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo } from "@/lib/data";
import DeliveryBox from "./DeliveryBox";
import { fetchWithTimeout } from "./fetchWithTimeout";
import TransactionPinPrompt from "./TransactionPinPrompt";
import MoneyFlowSteps from "./MoneyFlowSteps";
import { networkMismatchMessage } from "@/lib/customer-messages";

type Service = "data" | "airtime" | "electricity" | "cable" | "exam";
const TABS: { id: Service; label: string }[] = [
  { id: "data", label: "Data" },
  { id: "airtime", label: "Airtime" },
  { id: "electricity", label: "Electricity" },
  { id: "cable", label: "Cable TV" },
  { id: "exam", label: "Exam PINs" },
];
export default function ServicesClient({ initialData = null }: { initialData?: any }) {
  const [data, setData] = useState<any>(initialData);
  const [service, setService] = useState<Service>("data");
  const [provider, setProvider] = useState("mtn");
  const [planId, setPlanId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(!initialData);
  const [result, setResult] = useState<any>(null);
  const [verified, setVerified] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [savedRecipient, setSavedRecipient] = useState("");
  useEffect(()=>{ try{ setSavedRecipient(localStorage.getItem("ds-vtu-recipient")||""); }catch{} },[]);
  const idem = useRef("");
  const load = async () => {
    setLoading(true);
    try {
      const r = await fetchWithTimeout("/api/vtu", { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j || typeof j !== "object" || !("settings" in j))
        throw new Error(j?.error || "Could not load services.");
      setData(j);
      setLoadError("");
    } catch (e) {
      // Keep any data we already have; only a first-load failure
      // replaces the page with the retry card below.
      setLoadError(e instanceof Error ? e.message : "Could not load services.");
    } finally {
      setLoading(false);
    }
  };
  // Server already passed first-render data; only fetch on mount
  // when it could not (payload failure) — no duplicate request.
  useEffect(() => { if (!initialData) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* While any purchase is pending, re-check automatically every
     20s (for up to 5 minutes) — each load requeries the provider
     server-side, so Pending Review flips to Successful/Refunded
     on its own once ClubKonnect confirms, no manual refresh. */
  const pendingSince = useRef(0);
  const hasPending = (data?.transactions ?? []).some((t: any) => t.status === "pending_review" || t.status === "pending")
    || result?.status === "pending_review" || result?.status === "pending";
  useEffect(() => {
    if (!hasPending) { pendingSince.current = 0; return; }
    if (!pendingSince.current) pendingSince.current = Date.now();
    if (Date.now() - pendingSince.current > 5 * 60_000) return;
    const id = setTimeout(() => { if (!document.hidden) load(); }, 20_000);
    return () => clearTimeout(id);
  }, [hasPending, data]);
  /* Keep the result banner in step with the polled history. */
  useEffect(() => {
    if (!result?.reference) return;
    const fresh = (data?.transactions ?? []).find((t: any) => t.reference === result.reference);
    if (fresh && fresh.status !== result.status) setResult(fresh);
  }, [data, result?.reference, result?.status]);
  const plans = useMemo(() => (data?.plans ?? []).filter((p: any) => p.service === service), [data, service]);
  const providers = useMemo(() => {
    if (service === "data" || service === "airtime") return data?.networks ?? [];
    if (service === "electricity") return data?.discos ?? [];
    const seen = new Map(); plans.forEach((p: any) => seen.set(p.provider, p.providerLabel));
    return [...seen].map(([id, label]) => ({ id, label }));
  }, [data, service, plans]);
  const shownPlans = plans.filter((p: any) => p.provider === provider);
  const plan = shownPlans.find((p: any) => p.id === planId) ?? shownPlans[0];
  // Final charge comes from the server quote (markup/fee/cost
  // are never sent to customers); plan prices are already final.
  const faceNgn = Math.round(Number(amount) || 0);
  const needsQuote = service === "airtime" || service === "electricity";
  const quoteKey = needsQuote ? `${service}:${provider}:${faceNgn}` : "";
  const [quote, setQuote] = useState<{ key: string; priceKobo: number } | null>(null);
  useEffect(() => {
    if (!needsQuote || !faceNgn) return;
    const id = setTimeout(async () => {
      try {
        const r = await fetchWithTimeout("/api/vtu", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "quote", service, provider, amountNgn: faceNgn }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.priceKobo) setQuote({ key: quoteKey, priceKobo: j.priceKobo });
      } catch {}
    }, 350);
    return () => clearTimeout(id);
  }, [quoteKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const mismatch = (service === "data" || service === "airtime") && recipient.length === 11
    ? networkMismatchMessage(provider, recipient) : null;
  const priceKobo = needsQuote
    ? (quote && quote.key === quoteKey ? quote.priceKobo : 0)
    : plan?.priceKobo ?? 0;
  const balance = data?.balanceKobo ?? 0;
  const insufficient = priceKobo > 0 && balance < priceKobo;
  const switchService = (s: Service) => {
    setService(s); setError(""); setResult(null); setVerified(""); setPlanId("");
    setProvider(s === "electricity" ? "ikedc" : s === "cable" ? "dstv" : s === "exam" ? "waec" : "mtn");
  };
  const verify = async () => {
    setError(""); setVerified("");
    const r = await fetchWithTimeout("/api/vtu/verify", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service, provider, recipient }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setError(j.error || "Could not verify that number.");
    else setVerified(j.name ? `Verified: ${j.name}` : "Verified");
  };
  const buy = async (pin: string | null) => {
    if (busy) return;
    setBusy(true); setError(""); setResult(null);
    if (!idem.current) idem.current = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      const r = await fetchWithTimeout("/api/vtu", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service, provider, planId: plan?.id, recipient, phone, amountNgn: Number(amount), expectedPriceKobo: priceKobo, pin, idempotencyKey: idem.current }) });
      const j = await r.json().catch(() => ({}));
      if (j.transaction) { try{ localStorage.setItem("ds-vtu-recipient", recipient); setSavedRecipient(recipient); }catch{} setResult(j.transaction); idem.current = ""; if (typeof j.balanceKobo === "number") setData((d: any) => ({ ...d, balanceKobo: j.balanceKobo })); load(); }
      else setError(j.error || "Purchase failed. Please try again.");
    } catch { setError("Network problem — check your history below before buying again."); }
    setBusy(false);
  };
  if (!data && loadError && !loading) return (
    <div className="mx-auto max-w-3xl pb-16 pt-6 sm:pt-8">
      <h1 className="text-3xl font-extrabold leading-none tracking-tight text-cream sm:text-3xl">Data &amp; airtime</h1>
      <div className="card pro-panel mt-5" role="alert">
        <p className="text-base font-extrabold text-cream">Services could not load</p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{loadError} Your wallet has not been charged. Check your connection and try again.</p>
        <button onClick={load} className="btn-primary mt-4 min-h-12 px-6">Retry</button>
      </div>
    </div>
  );
  if (!data) return <div className="skeleton-enter pt-6" role="status" aria-label="Loading services"><div className="skeleton h-9 w-56 rounded-lg" /><div className="skeleton mt-5 h-48 rounded-[24px]" /></div>;
  const recipientLabel = service === "electricity" ? "Meter number" : service === "cable" ? "Smartcard / IUC number" : service === "exam" ? "Phone number (for your records)" : "Phone number";
  return (
    <div className="mx-auto max-w-3xl pb-16 pt-6 sm:pt-8">
      <h1 className="text-3xl font-extrabold leading-none tracking-tight text-cream sm:text-3xl">Data &amp; airtime</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">Wallet balance: <span className="money font-bold text-cream">{formatKobo(balance)}</span></p>
      {data.demo && <p className="card mt-4 p-4 text-sm font-semibold text-pending">Demo mode — purchases are simulated, no real data or money moves.</p>}
      {!data.purchasesOpen && <p className="card mt-4 p-4 text-sm font-semibold text-pending">Services are opening soon. You can browse plans now; buying switches on once our provider is connected.</p>}
      {data.setupPending && <p className="card mt-4 p-4 text-sm font-semibold text-pending">Services are being set up right now — please check back shortly.</p>}
      {loadError && (
        <p role="alert" className="card mt-4 flex flex-wrap items-center gap-3 p-4 text-sm font-semibold text-error">
          <span className="min-w-0 flex-1">Could not refresh services — showing the last loaded plans. {loadError}</span>
          <button onClick={load} className="btn-ghost min-h-11 shrink-0 px-4 text-sm">Retry</button>
        </p>
      )}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Service">
        {TABS.filter(t => data.settings?.[t.id] !== false).map(t => (
          <button key={t.id} role="tab" aria-selected={service === t.id} onClick={() => switchService(t.id)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold transition duration-150 active:scale-[.98] ${service === t.id ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-cream"}`}>{t.label}</button>
        ))}
      </div>
      <section className="card pro-panel mt-4">
        <MoneyFlowSteps />
        <label className="block text-sm font-bold text-cream" htmlFor="vtu-provider">{service === "electricity" ? "Provider" : service === "cable" || service === "exam" ? "Service" : "Network"}</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {providers.map((p: any) => (
            <button key={p.id} onClick={() => { setProvider(p.id); setPlanId(""); setVerified(""); }} aria-pressed={provider === p.id}
              className={`min-h-11 rounded-full border px-4 text-sm font-bold transition duration-150 active:scale-[.98] ${provider === p.id ? "border-accent bg-accent text-on-accent" : "border-line bg-raised text-cream"}`}>{p.label}</button>
          ))}
        </div>
        {(service === "data" || service === "cable" || service === "exam") && (
          <>
            <p className="mt-5 text-sm font-bold text-cream">Choose a plan</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {shownPlans.map((p: any) => (
                <button key={p.id} onClick={() => setPlanId(p.id)} aria-pressed={plan?.id === p.id}
                  className={`min-h-14 rounded-lg border p-3 text-left transition duration-150 active:scale-[.98] ${plan?.id === p.id ? "border-accent bg-raised" : "border-line bg-surface"}`}>
                  <span className="block text-sm font-bold text-cream">{p.name}</span>
                  <span className="money block text-sm font-extrabold text-accent">{formatKobo(p.priceKobo)}</span>
                </button>
              ))}
              {shownPlans.length === 0 && <p className="col-span-full text-sm text-muted">No plans for this provider yet.</p>}
            </div>
          </>
        )}
        {(service === "airtime" || service === "electricity") && (
          <div className="mt-5">
            <label className="block text-sm font-bold text-cream" htmlFor="vtu-amount">Amount (₦)</label>
            <input id="vtu-amount" className="input mt-2" type="text" inputMode="numeric" autoComplete="off"
              value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ""))} placeholder={service === "airtime" ? "e.g. 500" : "e.g. 5000"} />
            {service === "airtime" && <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick airtime amounts">{[100,200,500,1000,2000].map(v=><button key={v} type="button" aria-pressed={amount===String(v)} onClick={()=>setAmount(String(v))} className={`chip money ${amount===String(v)?"chip-active":""}`}>₦{v.toLocaleString()}</button>)}</div>}
          </div>
        )}
        <div className="mt-5">
          <label className="block text-sm font-bold text-cream" htmlFor="vtu-recipient">{recipientLabel}</label>
          <input id="vtu-recipient" className="input mt-2" type="text" inputMode="numeric"
            value={recipient} autoComplete={service==="data"||service==="airtime"?"tel":"off"} onChange={e => { setRecipient(e.target.value.replace(/[^\d]/g, "")); setVerified(""); }}
            placeholder={service === "electricity" ? "Meter number" : service === "cable" ? "Smartcard number" : "0803 123 4567"} />
        </div>
        {savedRecipient && savedRecipient!==recipient && (service==="data"||service==="airtime") && <button type="button" onClick={()=>setRecipient(savedRecipient)} className="btn-ghost mt-3 px-4 text-sm">Use saved number {savedRecipient}</button>}
        {mismatch && <p role="alert" className="mt-3 rounded-lg border border-error/40 bg-raised p-3.5 text-sm font-semibold text-error">{mismatch}</p>}
        {(service === "electricity" || service === "cable") && (
          <div className="mt-4">
            <label className="block text-sm font-bold text-cream" htmlFor="vtu-phone">Phone number</label>
            <input id="vtu-phone" className="input mt-2" type="text" inputMode="numeric" autoComplete="tel"
              value={phone} onChange={e => setPhone(e.target.value.replace(/[^\d]/g, ""))} placeholder="0803 123 4567" />
          </div>
        )}
        {(service === "electricity" || service === "cable") && (
          <button onClick={verify} disabled={!recipient || busy} className="btn-ghost mt-3 min-h-11 px-5 text-sm">Verify number</button>
        )}
        {verified && <p className="mt-3 text-sm font-bold text-success">{verified}</p>}
        {error && <p role="alert" className="mt-4 rounded-lg border border-error/40 bg-raised p-3.5 text-sm font-semibold text-error">{error}</p>}
        {result && (
          <div className="mt-4 rounded-lg border border-line bg-raised p-4">
            <p className={`text-sm font-extrabold ${result.status === "successful" ? "text-success" : "text-pending"}`}>
              {result.status === "successful" ? "Done — delivered!" : result.status === "refunded" ? "Not delivered" : "Confirming your order…"}
            </p>
            <p className="mt-1 text-sm text-muted">{result.planName} → {result.recipient} · {formatKobo(result.amountKobo)} · Ref <span className="receipt-ref">{result.reference}</span></p>
            {result.message && <p className="mt-1 text-sm text-muted">{result.message}</p>}
            {result.delivery && <div className="mt-3"><DeliveryBox title="Your delivery" secret={result.delivery} /></div>}
          </div>
        )}
        {priceKobo > 0 && recipient && (
          <p role="status" className="mt-5 rounded-lg border border-line bg-raised px-4 py-3 text-sm leading-relaxed text-muted">
            You are buying <b className="font-bold text-cream">{plan?.name ?? TABS.find(t => t.id === service)?.label}</b> for <b className="font-bold text-cream">{recipient}</b> — <b className="money font-bold text-cream">{formatKobo(priceKobo)}</b> from your wallet.
          </p>
        )}
        {insufficient ? (
          <Link href={`/account/wallet?return=${encodeURIComponent("/services")}`} className="btn-primary mt-5 w-full">
            Top up wallet — you need {formatKobo(priceKobo - balance)} more
          </Link>
        ) : (
          <button onClick={() => setPinOpen(true)} disabled={busy || !!mismatch || !data.purchasesOpen || data.setupPending || priceKobo <= 0 || !recipient || ((service === "electricity" || service === "cable") && phone.length !== 11)}
            className="btn-primary mt-5 w-full" aria-busy={busy}>
            {busy ? "Processing…" : `Pay ${priceKobo ? formatKobo(priceKobo) : ""} from wallet`}
          </button>
        )}
        <p className="mt-3 text-center text-xs leading-relaxed text-muted">Failed deliveries are refunded to your wallet automatically.</p>
        <TransactionPinPrompt open={pinOpen} title={priceKobo ? `Pay ${formatKobo(priceKobo)} from wallet` : "Confirm payment"}
          onClose={() => setPinOpen(false)} onPin={(pin) => { setPinOpen(false); buy(pin); }} />
      </section>
      {(data.transactions?.length ?? 0) > 0 && (
        <section className="card pro-panel mt-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-extrabold tracking-tight text-cream">Recent services</h2>
            <button onClick={load} className="btn-ghost ml-auto min-h-11 px-4 text-sm">Refresh status</button>
          </div>
          {data.transactions.some((t: any) => t.status === "pending_review" || t.status === "pending") && (
            <p className="mt-2 text-sm font-semibold text-pending">
              Confirming a purchase — please do not buy again yet. If it did not go
              through, your wallet is refunded automatically.
            </p>)}
          <ul className="mt-4 space-y-3">
            {data.transactions.slice(0, 10).map((t: any) => (
              <li key={t.reference} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1.5 rounded-lg border border-line bg-raised p-4 text-sm">
                <span className="min-w-0 font-bold text-cream">{t.planName}</span>
                <span className="text-muted">{String(t.recipient).replace(/^(\d{4})\d+(\d{3})$/, "$1•••$2")}</span>
                <span className={`ml-auto rounded-full border px-2.5 py-0.5 text-xs font-extrabold capitalize ${t.status === "successful" ? "border-success/30 text-success" : t.status === "refunded" || t.status === "failed" ? "border-error/30 text-error" : "border-pending/30 text-pending"}`}>{t.status.replace(/_/g, " ")}</span>
                <span className="money w-full text-muted sm:w-auto">{formatKobo(t.amountKobo)} · {new Date(t.createdAt).toLocaleString("en-GB")}</span>
                {t.message && (t.status === "pending_review" || t.status === "pending" || t.status === "refunded") &&
                  <span className="w-full text-xs text-muted">{t.message}</span>}
                {t.delivery && <span className="w-full"><DeliveryBox title="Delivery" secret={t.delivery} /></span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
