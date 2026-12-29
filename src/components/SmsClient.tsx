"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";
import TransactionPinPrompt from "./TransactionPinPrompt";

const PURPLE = "var(--c-accent)", NAVY = "var(--bg)", ALT = "var(--bg)", LINE = "var(--c-line)", ORANGE = "var(--accent)";

/** Flag emoji from a country name (ISO lookup via Intl), globe fallback. */
function flagFor(name: string): string {
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "region" });
    const target = name.trim().toLowerCase();
    const alias: Record<string, string> = { "united states": "US", "usa": "US", "united kingdom": "GB", "south korea": "KR", "north korea": "KP", "russia": "RU", "vietnam": "VN", "iran": "IR", "syria": "SY", "laos": "LA", "bolivia": "BO", "venezuela": "VE", "moldova": "MD", "tanzania": "TZ", "brunei": "BN", "palestine": "PS", "czech republic": "CZ", "ivory coast": "CI", "cape verde": "CV", "swaziland": "SZ", "macedonia": "MK", "east timor": "TL" };
    let code = alias[target] ?? "";
    if (!code) {
      for (let a = 65; a <= 90 && !code; a++) for (let b = 65; b <= 90; b++) {
        const c = String.fromCharCode(a, b);
        try { if (dn.of(c)?.toLowerCase() === target) { code = c; break; } } catch { /* skip */ }
      }
    }
    if (!code) return "🌐";
    return String.fromCodePoint(...[...code].map((ch) => 127397 + ch.charCodeAt(0)));
  } catch { return "🌐"; }
}

type Opt = { optionKey: string; serviceName: string; countryName: string; priceKobo: number };

/** Searchable dropdown exactly like the reference: closed box, tap to open,
 *  type to filter, tap an option to select. */
function SearchSelect({ label, placeholder, value, display, items, onPick, disabled, loading }: {
  label: string; placeholder: string; value: string; display: string;
  items: { key: string; label: string }[]; onPick: (key: string, label: string) => void;
  disabled?: boolean; loading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const shown = items.filter((i) => i.label.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 200);
  return (
    <div ref={boxRef} className="relative min-w-0">
      <p className="text-base" style={{ color: NAVY }}>{label}</p>
      <button type="button" disabled={disabled} aria-expanded={open}
        onClick={() => { setOpen((o) => !o); setFilter(""); }}
        className="mt-2 flex min-h-12 w-full min-w-0 items-center justify-between gap-3 rounded-md bg-white px-3 text-left text-base disabled:opacity-60"
        style={{ border: `1px solid ${LINE}`, color: value ? NAVY : "rgb(22 25 36/.66)" }}>
        <span className="min-w-0 truncate">{loading ? "Loading…" : display || placeholder}</span>
        <span aria-hidden="true" className="shrink-0">▾</span>
      </button>
      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md bg-white shadow-lg" style={{ border: `1px solid ${LINE}` }}>
          <input autoFocus value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={placeholder}
            className="min-h-12 w-full px-3 text-base outline-none" style={{ borderBottom: `1px solid ${LINE}`, color: NAVY }} />
          <ul className="max-h-64 overflow-y-auto" role="listbox">
            {shown.length === 0 && <li className="px-3 py-3 text-base" style={{ color: NAVY }}>No match found</li>}
            {shown.map((i) => (
              <li key={i.key}>
                <button type="button" role="option" aria-selected={i.key === value}
                  onClick={() => { onPick(i.key, i.label); setOpen(false); }}
                  className="block min-h-11 w-full px-3 py-2 text-left text-base"
                  style={i.key === value ? { background: PURPLE, color: "#fff" } : { color: NAVY }}>
                  {i.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function SmsClient() {
  const [d, setD] = useState<any>(null);
  const [mode, setMode] = useState<"usa" | "other">("usa");
  const [country, setCountry] = useState("");
  const [options, setOptions] = useState<Opt[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const idem = useRef("");

  const loadBase = () => fetchWithTimeout(`/api/sms?country=${encodeURIComponent("United States")}`, { cache: "no-store" })
    .then((r) => r.json()).then((j) => { setD(j); setOptions(j.options ?? []); })
    .catch(() => setErr("Could not load SMS verification."));
  useEffect(() => { loadBase(); }, []);

  const activeCountry = mode === "usa" ? "United States" : country;
  async function loadServices(c: string) {
    if (!c) { setOptions([]); return; }
    setLoadingServices(true); setSelected("");
    try {
      const j = await fetchWithTimeout(`/api/sms?country=${encodeURIComponent(c)}`, { cache: "no-store" }).then((r) => r.json());
      setOptions(j.options ?? []);
      if (j.orders) setD((p: any) => ({ ...p, orders: j.orders, balanceKobo: j.balanceKobo ?? p?.balanceKobo, countries: j.countries?.length ? j.countries : p?.countries }));
    } catch { setErr("Could not load services. Try again."); }
    finally { setLoadingServices(false); }
  }
  const switchMode = (m: "usa" | "other") => {
    setMode(m); setSelected(""); setErr(""); setMsg("");
    if (m === "usa") loadServices("United States");
    else { setCountry(""); setOptions([]); }
  };

  const active = (d?.orders ?? []).some((o: any) => ["pending", "waiting_code", "cancelling"].includes(o.status));
  useEffect(() => {
    if (!active) return;
    const t = setInterval(async () => {
      const j = await fetchWithTimeout("/api/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "poll" }) }).then((r) => r.json()).catch(() => null);
      if (j?.orders) setD((p: any) => p ? { ...p, orders: j.orders, balanceKobo: j.balanceKobo ?? p.balanceKobo } : p);
    }, 8000);
    return () => clearInterval(t);
  }, [active]);

  const countries: string[] = useMemo(() => (d?.countries ?? []).filter((c: string) => c !== "United States"), [d]);
  const sel = options.find((o) => o.optionKey === selected);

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
      await loadServices(activeCountry);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not get your number."); }
    finally { setBusy(false); }
  }
  async function cancel(reference: string) {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const r = await fetchWithTimeout("/api/sms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "cancel", reference }) }, 30_000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Cancel failed.");
      if (j.orders) setD((p: any) => ({ ...p, orders: j.orders, balanceKobo: j.balanceKobo ?? p.balanceKobo }));
    } catch (e) { setErr(e instanceof Error ? e.message : "Cancel failed."); }
    finally { setBusy(false); }
  }

  if (!d) return <p className="mt-6 text-base" style={{ color: NAVY }}>Loading…</p>;
  if (!d.enabled && !d.adminPreview) return <section className="card mt-6 p-5"><h2 className="font-extrabold">Coming soon</h2><p className="mt-2 text-base">SMS verification is being tested and is not open yet.</p></section>;
  if (!d.signedIn) return <section className="card mt-6 p-5"><h2 className="font-extrabold">Sign in first</h2><p className="mt-2 text-base">Sign in to see countries, services and final prices.</p><Link href="/login?next=/sms-verification" className="btn-primary mt-4 inline-flex">Sign in</Link></section>;

  const orders: any[] = d.orders ?? [];
  const statusLabel = (s: string) => s === "completed" ? "Completed" : s === "cancelled" ? "Cancelled" : s === "refunded" ? "Refunded" : s === "expired" ? "Expired" : "Pending";

  return (
    <div className="mt-6 min-w-0 pb-28" style={{ color: NAVY, fontSize: 16 }}>
      {d.adminPreview && <p role="status" className="mb-4 rounded-xl p-4 text-base font-semibold" style={{ background: ALT, border: `1px solid ${LINE}` }}>Admin preview — hidden from customers. Test here before switching SMS on.</p>}

      <section className="rounded-2xl bg-white p-5 sm:p-6" style={{ border: `1px solid ${LINE}` }}>
        <h2 className="text-center text-lg font-bold" style={{ color: NAVY }}>Choose your service</h2>

        <p className="mt-6 text-base" style={{ color: NAVY }}>Select country <span aria-hidden="true">🌐</span></p>
        <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2" role="radiogroup" aria-label="Country group">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
            <input type="radio" name="sms-mode" checked={mode === "usa"} onChange={() => switchMode("usa")} className="h-5 w-5" style={{ accentColor: PURPLE }} />
            <span aria-hidden="true">🇺🇸</span> USA
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
            <input type="radio" name="sms-mode" checked={mode === "other"} onChange={() => switchMode("other")} className="h-5 w-5" style={{ accentColor: PURPLE }} />
            <span aria-hidden="true">🌐</span> Other Countries
          </label>
        </div>

        <div className="mt-4 space-y-4">
          {mode === "other" && (
            <SearchSelect label="Select country" placeholder="Select country"
              value={country} display={country ? `${flagFor(country)} ${country}` : ""}
              items={countries.map((c) => ({ key: c, label: `${flagFor(c)} ${c}` }))}
              onPick={(key) => { setCountry(key); loadServices(key); }} />
          )}
          <SearchSelect label="Select service 📱" placeholder={mode === "other" && !country ? "Select a country first" : "Select service to purchase"}
            value={selected} display={sel ? `${sel.serviceName} — ${formatKobo(sel.priceKobo)}` : ""}
            items={[...options].sort((a,b)=>a.serviceName.localeCompare(b.serviceName)).map((o) => ({ key: o.optionKey, label: `${o.serviceName} — ${formatKobo(o.priceKobo)}` }))}
            onPick={(key) => setSelected(key)}
            disabled={mode === "other" && !country} loading={loadingServices} />
        </div>

        {msg && <p role="status" className="mt-4 rounded-xl p-4 text-base font-semibold" style={{ background: ALT }}>{msg}</p>}
        {err && <p role="alert" className="mt-4 rounded-xl p-4 text-base font-semibold" style={{ background: ALT }}>{err}</p>}

        <button type="button" disabled={!sel || busy} onClick={() => setPinOpen(true)}
          className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-md text-base font-bold text-white disabled:opacity-50"
          style={{ background: PURPLE }}>
          {busy ? "Purchasing…" : <>Purchase <span aria-hidden="true">🛒</span></>}
        </button>
        <p className="mt-4 text-base leading-relaxed" style={{ color: NAVY }}>
          Your wallet is debited when you purchase a number. If the SMS code does not arrive, the amount is automatically refunded to your wallet.
        </p>
        <p className="mt-2 text-base">Wallet balance: <b>{d.balanceKobo == null ? "—" : formatKobo(d.balanceKobo)}</b> · <Link href="/account/wallet" className="font-bold underline" style={{ color: PURPLE }}>Top up wallet</Link></p>
      </section>

      <section className="mt-8 min-w-0">
        <h2 className="text-lg font-bold" style={{ color: NAVY }}>Latest Orders</h2>
        <div className="mt-3 overflow-x-auto rounded-xl" style={{ border: `1px solid ${LINE}` }}>
          <table className="w-full min-w-[720px] border-collapse bg-white text-left text-base">
            <thead>
              <tr style={{ background: NAVY, color: "#fff" }}>
                {["Order ID", "Phone number", "Service", "Code", "Amount", "Status", "Action"].map((h) => (
                  <th key={h} className="px-4 py-3 font-bold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-5" style={{ color: NAVY }}>No orders yet. Choose a service above to purchase a number.</td></tr>
              )}
              {orders.map((o) => (
                <tr key={o.reference} style={{ borderTop: `1px solid ${LINE}` }}>
                  <td className="break-all px-4 py-3 font-semibold">{o.reference}</td>
                  <td className="px-4 py-3">{o.phoneNumber || "—"}</td>
                  <td className="px-4 py-3">{o.serviceName} ({o.countryName === "United States" ? "USA" : o.countryName})</td>
                  <td className="px-4 py-3 font-bold">{o.smsCode || "—"}</td>
                  <td className="px-4 py-3">{formatKobo(o.amountKobo)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded-md px-3 py-1 text-sm font-bold"
                      style={o.status === "completed" ? { background: "white", color: "var(--c-success)", border: "1px solid var(--c-success)" } : { background: ALT, color: NAVY }}>
                      {statusLabel(o.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {["pending", "waiting_code"].includes(o.status) ? (
                      <button type="button" disabled={busy} onClick={() => cancel(o.reference)} aria-label={`Cancel order ${o.reference}`}
                        className="flex h-10 w-10 items-center justify-center rounded-md text-lg font-extrabold text-white disabled:opacity-50"
                        style={{ background: "var(--c-error)" }}>✕</button>
                    ) : o.status === "completed" ? (
                      <span aria-label="Completed" className="flex h-10 w-10 items-center justify-center rounded-md text-lg font-extrabold text-white" style={{ background: "var(--c-success)" }}>✓</span>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-base leading-relaxed" style={{ color: NAVY }}>
          No need to refresh the page to get the code. Click <span className="inline-flex h-6 w-6 items-center justify-center rounded text-sm font-extrabold text-white" style={{ background: "var(--c-error)" }}>✕</span> to cancel order. If your network is bad you may refresh.
        </p>
      </section>

      <TransactionPinPrompt open={pinOpen} title={sel ? `SMS verification ${formatKobo(sel.priceKobo)}` : "SMS verification"} onPin={buy} onClose={() => setPinOpen(false)} />
    </div>
  );
}
