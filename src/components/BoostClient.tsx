"use client";
import MoneyFlowSteps from "./MoneyFlowSteps";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";
import TransactionPinPrompt from "./TransactionPinPrompt";
import { validateSmmLinkForService, smmLinkHint, smmLinkKind, SmmLinkError } from "@/lib/smm-link";

const PLATFORMS = [
  { id: "instagram", label: "Instagram" }, { id: "tiktok", label: "TikTok" },
  { id: "youtube", label: "YouTube" }, { id: "x", label: "X" },
  { id: "facebook", label: "Facebook" }, { id: "telegram", label: "Telegram" },
];
/** Trust the server status only. A provider can send remains=0 as a
 * placeholder before delivery starts, so remains=0 must never
 * flip the tracker to Completed by itself (likes order showed
 * Completed 10/10 instantly, 2026-12-19). The server completes
 * only on provider Completed or evidence-backed remains=0. */
function effectiveSmmStatus(o: any) {
  return String(o.status);
}
function OrderTracker({ o }: { o: any }) {
  const status = effectiveSmmStatus(o);
  const qty = Number(o.quantity) || 0;
  const remains = o.remains == null ? null : Math.max(0, Math.min(qty, Number(o.remains)));
  const delivered = status === "completed" ? qty : remains == null ? null : qty - remains;
  const rawPct = delivered == null || !qty ? null : Math.round((delivered / qty) * 100);
  // Never show 100% / a full bar before Completed: rounding alone
  // (999/1000) could fill the bar while still Processing.
  const inFlight = ["processing", "pending", "pending_review", "cancelling"].includes(status);
  const pct = rawPct == null ? null : inFlight ? Math.min(rawPct, 99) : rawPct;
  const barPct = pct == null ? null : inFlight ? Math.min(pct, 95) : pct;
  const terminalBad = ["cancelled", "refunded", "failed"].includes(status);
  const steps = terminalBad
    ? ["Placed", status === "refunded" ? "Refunded" : "Cancelled"]
    : status === "partial"
      ? ["Placed", "Processing", "Partial"]
      : ["Placed", "Processing", "Completed"];
  const activeStep = terminalBad ? 1
    : status === "completed" || status === "partial" ? 2
    : ["processing","cancelling"].includes(status) ? 1 : 0;
  const barColor = status === "completed" ? "bg-success"
    : terminalBad ? "bg-error" : status === "partial" ? "bg-pending" : "bg-accent";
  const stepText = status === "completed" ? "text-on-success" : terminalBad ? "text-on-error" : "text-on-accent";
  return (
    <div>
      <div className="flex items-center" aria-label={`Order status: ${status.replace(/_/g, " ")}`}>
        {steps.map((label, i) => (
          <div key={label} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                i < activeStep || (i === activeStep && (status === "completed" || terminalBad))
                  ? `${barColor} ${stepText}`
                  : i === activeStep ? "bg-accent text-on-accent" : "bg-line text-muted"}`}>
                {i < activeStep || status === "completed" ? "✓" : i + 1}
              </span>
              <span className={`mt-1 text-xs font-semibold ${i <= activeStep ? "text-cream" : "text-muted"}`}>{label}</span>
            </div>
            {i < steps.length - 1 && <div className={`mx-1 mb-5 h-1 flex-1 rounded ${i < activeStep ? barColor : "bg-line"}`} />}
          </div>
        ))}
      </div>
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar"
        aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full w-full origin-left rounded-full transition-transform duration-700 ease-out ${barColor}`}
          style={{ transform: `scaleX(${(barPct == null ? 12 : Math.max(barPct, delivered ? 3 : 0)) / 100})` }} />
      </div>
      {!(terminalBad && !pct) && (
        <p className="mt-3 text-sm font-semibold text-cream">
          {status === "completed" ? "✅ Completed — 100% delivered"
            : status === "partial" ? `🟡 Partial — ${pct ?? 0}% delivered, undelivered part refunded`
            : terminalBad ? `${pct}% had delivered`
            : status === "cancelling" ? "🟠 Cancelling — refunding any undelivered part…"
            : pct == null ? "⏳ Processing — auto-refreshing…"
            : `⏳ Processing — ${pct}% delivered, auto-refreshing…`}
        </p>
      )}
      <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
        <div className="rounded-xl bg-surface px-2 py-3">
          <p className="text-xs text-muted">Start count</p>
          <p className="text-sm font-bold text-cream">{o.startCount == null ? "—" : Number(o.startCount).toLocaleString()}</p>
        </div>
        <div className="rounded-xl bg-surface px-2 py-3">
          <p className="text-xs text-muted">Delivered</p>
          <p className="text-sm font-bold text-cream">{delivered == null ? "—" : `${delivered.toLocaleString()} / ${qty.toLocaleString()}`}</p>
        </div>
        <div className="rounded-xl bg-surface px-2 py-3">
          <p className="text-xs text-muted">Remaining</p>
          <p className="text-sm font-bold text-cream">{status === "completed" ? "0" : remains == null ? "—" : remains.toLocaleString()}</p>
        </div>
      </div>
      {o.startCount != null && delivered != null && (
        <p className="mt-3 text-xs text-muted">Count now ≈ {(Number(o.startCount) + delivered).toLocaleString()} (started at {Number(o.startCount).toLocaleString()})</p>
      )}
    </div>
  );
}

export default function BoostClient() {
  const [d, setD] = useState<any>(null);
  const [platform, setPlatform] = useState("instagram");
  const [serviceId, setServiceId] = useState("");
  const [link, setLink] = useState("");
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [quote, setQuote] = useState<{ key: string; priceKobo: number } | null>(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [placed, setPlaced] = useState<any>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [orderAction, setOrderAction] = useState<{ reference: string; kind: string } | null>(null);
  const [serviceQuery, setServiceQuery] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyStatus, setHistoryStatus] = useState("all");
  const [historyPlatform, setHistoryPlatform] = useState("all");
  const [historyVisible, setHistoryVisible] = useState(5);
  const [expandedOrders, setExpandedOrders] = useState<Record<string, boolean>>({});
  const acting = useRef<Set<string>>(new Set());
  const [linkTouched, setLinkTouched] = useState(false);
  const [serviceSort, setServiceSort] = useState("best");
  const idem = useRef("");
  const paying = useRef(false);
  const ordersRef = useRef<HTMLElement | null>(null);
  const load = () => fetchWithTimeout("/api/smm", { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => setErr("Could not load Boost."));
  useEffect(() => { load(); }, []);
  const hasInFlight = (d?.orders ?? []).some((o: any) => ["processing", "pending_review", "pending", "cancelling"].includes(o.status)
    || (o.status === "completed" && Date.now() - new Date(o.createdAt).getTime() < 5 * 60_000));
  useEffect(() => {
    if (!hasInFlight) return;
    let cancelled = false;
    const poll = () => {
      fetchWithTimeout("/api/smm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "poll" }) })
        .then((r) => r.json())
        .then((j) => {
          if (cancelled || !Array.isArray(j.orders)) return;
          setD((prev: any) => prev ? { ...prev, orders: j.orders, balanceKobo: j.balanceKobo ?? prev.balanceKobo } : prev);
          setPlaced((prev: any) => {
            if (!prev) return prev;
            const fresh = j.orders.find((o: any) => o.reference === prev.reference);
            return fresh ?? prev;
          });
        })
        .catch(() => { /* keep last state, next tick retries */ });
    };
    const t = setInterval(poll, 15000);
    return () => { cancelled = true; clearInterval(t); };
  }, [hasInFlight]);
  const services = useMemo(() => {
    const list = (d?.services ?? []).filter((s: any) => s.platform === platform);
    if (serviceSort === "price-asc") return [...list].sort((a:any,b:any)=>a.pricePer1000Kobo-b.pricePer1000Kobo);
    if (serviceSort === "price-desc") return [...list].sort((a:any,b:any)=>b.pricePer1000Kobo-a.pricePer1000Kobo);
    if (serviceSort === "refill") return [...list].sort((a:any,b:any)=>Number(b.refill)-Number(a.refill)||a.pricePer1000Kobo-b.pricePer1000Kobo);
    if (serviceSort === "name") return [...list].sort((a:any,b:any)=>String(a.name).localeCompare(String(b.name)));
    return list;
  }, [d, platform, serviceSort]);
  const svc = services.find((s: any) => s.id === serviceId) ?? [...services].sort((a:any,b:any)=>a.pricePer1000Kobo-b.pricePer1000Kobo)[0];
  // Service search across every platform, so customers type
  // "TikTok likes" instead of scrolling the long dropdown.
  // Every word must match name/category/platform; exact phrase
  // and name-start matches rank first, then cheapest per 1,000.
  const serviceSearch = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const label = (id: string) => PLATFORMS.find((p) => p.id === id)?.label ?? id;
    return (d?.services ?? [])
      .map((s: any) => {
        const hay = `${label(s.platform)} ${s.name} ${s.category ?? ""}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return null;
        const name = String(s.name).toLowerCase();
        const score = (hay.includes(q) ? 0 : 2) + (name.startsWith(tokens[tokens.length - 1]) ? 0 : 1);
        return { s, score };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => serviceSort === "price-desc" ? b.s.pricePer1000Kobo - a.s.pricePer1000Kobo : serviceSort === "name" ? String(a.s.name).localeCompare(String(b.s.name)) : serviceSort === "refill" ? Number(b.s.refill)-Number(a.s.refill) || a.s.pricePer1000Kobo-b.s.pricePer1000Kobo : a.score - b.score || a.s.pricePer1000Kobo - b.s.pricePer1000Kobo)
      .map((x: any) => x.s);
  }, [d, serviceQuery, serviceSort]);
  useEffect(() => {
    const q = serviceQuery.trim().toLowerCase();
    const match = PLATFORMS.find((p) => q.startsWith(p.label.toLowerCase()) || q.startsWith(p.id));
    if (match && match.id !== platform) { setPlatform(match.id); setServiceId(""); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceQuery]);
  const quantity = Math.floor(Number(qty)) || 0;
  // Exact price comes from the server quote only: quantity price is
  // proportional to the fixed sell rate per 1,000, exact to the kobo, and
  // the server quote is what will be charged.
  const quoteKey = svc && quantity ? `${svc.id}:${quantity}` : "";
  const qtyValid = Boolean(svc && quantity >= svc.minQty && quantity <= svc.maxQty);
  const priceKobo = quote && quote.key === quoteKey ? quote.priceKobo : 0;
  const balance = d?.balanceKobo ?? 0;
  const allOrders: any[] = d?.orders ?? [];
  const isActiveOrder = (o: any) => ["processing", "pending", "pending_review", "cancelling"].includes(effectiveSmmStatus(o));
  const historyPlatforms = PLATFORMS.filter((pl) => allOrders.some((o) => o.platform === pl.id));
  const historyStatuses = [
    { id: "all", label: "All" },
    { id: "active", label: "Active" },
    { id: "completed", label: "Completed" },
    { id: "partial", label: "Partial" },
    { id: "refunded", label: "Refunded" },
  ];
  const filteredOrders = allOrders.filter((o) => {
    const st = effectiveSmmStatus(o);
    if (historyStatus === "active" && !isActiveOrder(o)) return false;
    if (historyStatus === "completed" && st !== "completed") return false;
    if (historyStatus === "partial" && st !== "partial") return false;
    if (historyStatus === "refunded" && !["cancelled", "refunded", "failed"].includes(st)) return false;
    if (historyPlatform !== "all" && o.platform !== historyPlatform) return false;
    const q = historyQuery.trim().toLowerCase();
    if (!q) return true;
    const when = o.createdAt ? new Date(o.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
    return [o.serviceName, o.link, o.reference, o.platform, st.replace(/_/g, " "), String(o.quantity), when]
      .join(" ").toLowerCase().includes(q);
  });
  const visibleOrders = filteredOrders.slice(0, historyVisible);
  const historyFiltered = Boolean(historyQuery.trim()) || historyStatus !== "all" || historyPlatform !== "all";
  const clearHistoryFilters = () => { setHistoryQuery(""); setHistoryStatus("all"); setHistoryPlatform("all"); setHistoryVisible(5); };

  useEffect(() => {
    setQuoteErr("");
    if (!quoteKey || !qtyValid) return;
    let cancelled = false;
    const t = setTimeout(() => {
      fetchWithTimeout("/api/smm", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "quote", serviceId: svc.id, quantity }),
      }).then((r) => r.json().then((j) => ({ ok: r.ok, j })))
        .then(({ ok, j }) => {
          if (cancelled) return;
          if (ok && j.priceKobo) setQuote({ key: quoteKey, priceKobo: j.priceKobo });
          else setQuoteErr(j.error || "Could not get the exact price. Try again.");
        })
        .catch(() => { if (!cancelled) setQuoteErr("Could not get the exact price. Check connection and try again."); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey, qtyValid]);

  // Order actions (cancel/refresh/refill): instant per-order busy
  // state on tap, double-tap lock, result merged into the list at
  // once (no full reload), and a fast 3s poll fallback while a
  // cancel is still confirming so the refund appears by itself.
  async function act(body: any) {
    const key = `${body.kind}:${body.reference}`;
    if (acting.current.has(key)) return;
    acting.current.add(key);
    setOrderAction({ reference: body.reference, kind: body.kind });
    setErr(""); setMsg(body.kind === "cancel" ? "Cancelling…" : "");
    if (body.kind === "cancel")
      setD((prev: any) => prev ? { ...prev, orders: prev.orders.map((o: any) =>
        o.reference === body.reference ? { ...o, message: "Cancelling — any undelivered part is refunded to your wallet." } : o) } : prev);
    try {
      const r = await fetchWithTimeout("/api/smm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 15000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok && !j.order) { setErr(j.error || "Something went wrong."); setMsg(""); return; }
      if (j.order) {
        setD((prev: any) => prev ? {
          ...prev,
          balanceKobo: j.balanceKobo ?? prev.balanceKobo,
          orders: prev.orders.map((o: any) => o.reference === j.order.reference ? j.order : o),
        } : prev);
        setMsg(j.order.message || "Done.");
        // Cancel accepted but provider status lagging: poll fast
        // until it flips to cancelled/refunded (max ~30s).
        if (body.kind === "cancel" && ["processing", "pending", "pending_review", "cancelling"].includes(j.order.status)) {
          for (let i = 0; i < 10; i++) {
            await new Promise((res) => setTimeout(res, 3000));
            const pr = await fetchWithTimeout("/api/smm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "poll" }) }, 10000).catch(() => null);
            const pj = pr ? await pr.json().catch(() => ({})) : {};
            if (!Array.isArray(pj.orders)) continue;
            setD((prev: any) => prev ? { ...prev, orders: pj.orders, balanceKobo: pj.balanceKobo ?? prev.balanceKobo } : prev);
            const fresh = pj.orders.find((o: any) => o.reference === body.reference);
            if (fresh && !["processing", "pending", "pending_review", "cancelling"].includes(fresh.status)) {
              setMsg(fresh.message || "Cancelled. Undelivered part refunded.");
              break;
            }
            if (i === 9) setMsg("Cancel requested — refund will show here automatically once confirmed.");
          }
        }
      }
    } catch { setErr("Network problem. Check your orders below before trying again."); setMsg(""); }
    finally { acting.current.delete(key); setOrderAction(null); }
  }

  const linkKind = svc ? smmLinkKind(svc.name, svc.category) : "any";
  let linkError = "";
  if (svc && link.trim()) {
    try { validateSmmLinkForService(platform, link, svc.name, svc.category); }
    catch (e) { linkError = e instanceof SmmLinkError ? e.message : "That link is not correct for this service."; }
  }
  const linkValid = Boolean(link.trim()) && !linkError;
  async function pay(pin: string | null) {
    if (paying.current || busy || !svc || !priceKobo || !linkValid) return; // double-pay + link guard
    paying.current = true;
    setBusy(true); setErr(""); setMsg(""); setPlaced(null);
    if (!idem.current) idem.current = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      const r = await fetchWithTimeout("/api/smm", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId: svc.id, link, quantity, pin, idempotencyKey: idem.current, expectedPriceKobo: priceKobo }),
      });
      const j = await r.json().catch(() => ({}));
      if (!j.order) {
        // Price changed / insufficient / validation: nothing charged.
        // Drop the stale quote so a fresh exact price is fetched.
        setQuote(null);
        setErr(j.error || "Something went wrong. Nothing was charged.");
        await load();
        return;
      }
      idem.current = "";
      setPlaced(j.order);
      clearHistoryFilters();
      setExpandedOrders((prev) => ({ ...prev, [j.order.reference]: true }));
      // Clear the form so the buying summary + Pay button for the
      // paid order disappear; the banner + order card take over.
      setLink(""); setQty(""); setQuote(null); setQuoteErr("");
      await load();
      setTimeout(() => ordersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } catch {
      setErr("Network problem. Check My Boost orders below before paying again — do not pay twice.");
      await load().catch(() => {});
    } finally { paying.current = false; setBusy(false); }
  }
  if (!d) return <div className="mt-5" role="status" aria-label="Loading Boost"><div className="skeleton h-12 rounded-xl" /><div className="skeleton mt-4 h-64 rounded-2xl" /><div className="skeleton mt-4 h-32 rounded-2xl" /></div>;
  if (!d.enabled && !d.adminPreview)
    return (
      <div className="card mt-5 p-6">
        <h2 className="text-xl font-extrabold">Boost is opening soon</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">Followers, likes, views and subscribers are being prepared and tested. We will switch this on only after delivery is proven.</p>
      </div>
    );
  if (!d.signedIn)
    return (
      <div className="card mt-5 p-6">
        <h2 className="text-xl font-extrabold">Sign in to use Boost</h2>
        <p className="mt-2 text-sm text-muted">Boost is paid from your Digit Socialz wallet.</p>
        <Link href="/login?next=/boost" className="btn-primary mt-4 inline-flex min-h-12 px-6">Log in</Link>
      </div>
    );
  return (
    <div>
      {d.adminPreview && <p className="card mt-4 p-4 text-sm font-semibold text-pending">Admin preview — Boost is still OFF for customers. Buying stays blocked until it is enabled and tested.</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Wallet balance: <span className="money font-bold text-cream">{formatKobo(balance)}</span></p>
        {allOrders.length > 0 && (
          <button onClick={() => ordersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="btn-ghost min-h-11 px-4 text-sm">
            My orders ({allOrders.length}) ↓
          </button>
        )}
      </div>
      {err && <p role="alert" className="card mt-4 p-4 text-sm font-semibold text-error">{err}</p>}
      {msg && <p className="card mt-4 p-4 text-sm font-semibold">{msg}</p>}
      <section className="card pro-panel mt-4 text-cream">
        <MoneyFlowSteps />
        <label className="block text-sm font-extrabold" htmlFor="boost-service-search">Search service</label>
        <div className="relative mt-3">
          <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">⌕</span>
          <input id="boost-service-search" value={serviceQuery}
            onChange={(e) => setServiceQuery(e.target.value)}
            placeholder="e.g. TikTok likes, Instagram followers"
            className="input w-full pl-11 pr-12" type="search" autoCapitalize="none"
            aria-label="Search Boost services" />
          {serviceQuery && (
            <button type="button" aria-label="Clear service search" onClick={() => setServiceQuery("")}
              className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-lg font-bold text-muted">
              ×
            </button>
          )}
        </div>
        {serviceQuery.trim() && (
          serviceSearch.length === 0 ? (
            <p className="mt-3 rounded-xl border border-line bg-raised p-4 text-sm text-muted">
              No service matches “{serviceQuery.trim()}”. Try fewer words, like “likes” or “followers”.
            </p>
          ) : (
            <div className="mt-3 overflow-hidden rounded-2xl border border-line">
              <p className="bg-raised px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-muted">
                {serviceSearch.length} service{serviceSearch.length === 1 ? "" : "s"} found — tap one
              </p>
              <ul className="max-h-80 divide-y divide-line overflow-y-auto overscroll-contain">
                {serviceSearch.slice(0, 30).map((s: any) => {
                  const selected = svc?.id === s.id && platform === s.platform;
                  return (
                    <li key={s.id}>
                      <button type="button" aria-pressed={selected}
                        onClick={() => { setPlatform(s.platform); setServiceId(s.id); setServiceQuery(""); }}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left ${selected ? "bg-accent/15" : "bg-surface"}`}>
                        <span className="min-w-0">
                          <span className="block text-sm font-bold leading-snug text-cream">{s.name}</span>
                          <span className="mt-1 block text-xs text-muted">
                            {PLATFORMS.find((p) => p.id === s.platform)?.label ?? s.platform}
                            {" · Min "}{s.minQty.toLocaleString()}{s.refill ? " · Refill" : " · No refill"}{" · #"}{s.id}
                          </span>
                        </span>
                        <span className="money shrink-0 text-right text-sm font-extrabold text-accent">
                          {formatKobo(s.pricePer1000Kobo)}
                          <span className="block text-xs font-semibold text-muted">per 1,000</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {serviceSearch.length > 30 && (
                <p className="bg-raised px-4 py-2.5 text-xs text-muted">Showing first 30 — add a word to narrow it down.</p>
              )}
            </div>
          )
        )}
        <h2 className="mt-6 font-extrabold">Platform</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLATFORMS.map((p) => (
            <button key={p.id} onClick={() => { setPlatform(p.id); setServiceId(""); }}
              className={platform === p.id ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>{p.label}</button>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3"><h2 className="font-extrabold">Service</h2><label className="text-xs font-bold text-muted">Sort <select aria-label="Sort Boost services" value={serviceSort} onChange={(e)=>setServiceSort(e.target.value)} className="input ml-2 w-auto px-3"><option value="best">Best match</option><option value="price-asc">Price: low first</option><option value="price-desc">Price: high first</option><option value="refill">Refill first</option><option value="name">Name</option></select></label></div>
        {services.length === 0 ? <p className="mt-2 text-sm text-muted">No services switched on for this platform yet.</p> : (
          <select aria-label="Service" value={svc?.id ?? ""} onChange={(e) => setServiceId(e.target.value)}
            className="input mt-3 w-full text-ellipsis">
            {/* Price first: a long service name used to push the
                price off the right edge on phones (clipped "₦1…"). */}
            {services.map((s: any) => (
              <option key={s.id} value={s.id}>{formatKobo(s.pricePer1000Kobo)}/1,000 — {s.name} · {s.category || "General"} · min {s.minQty}{s.refill ? " · refill" : " · no refill"} · #{s.id}</option>
            ))}
          </select>
        )}
        {svc && <p className="mt-2 text-xs leading-relaxed text-muted"><b className="money text-cream">{formatKobo(svc.pricePer1000Kobo)} / 1,000</b> · Min {svc.minQty.toLocaleString()} · Max {svc.maxQty.toLocaleString()} · {svc.refill ? "Refill included" : "No refill"}</p>}
        <h2 className="mt-6 font-extrabold">Link and quantity</h2>
        <label className="mt-3 block text-sm font-semibold">Public link or username
          <input value={link} onChange={(e) => { setLink(e.target.value); setLinkTouched(true); }}
            placeholder={linkKind === "post" ? "Paste the post/video link" : "https://… or @username"}
            className="input mt-1" autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={Boolean(linkTouched && linkError)} />
        </label>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">{svc ? smmLinkHint(platform, linkKind) : ""} No password.</p>
        {linkTouched && linkError && <p role="alert" className="mt-2 text-sm font-semibold text-error">{linkError}</p>}
        {linkValid && <p className="mt-2 text-sm font-semibold text-success">✓ Link correct.</p>}
        <label className="mt-5 block text-sm font-semibold">Quantity
          <input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={svc ? String(svc.minQty) : ""}
            className="input mt-1" autoComplete="off" />
        </label>
        {svc && quantity > 0 && !qtyValid && (
          <p className="mt-4 text-sm font-semibold text-error">Quantity must be between {svc.minQty.toLocaleString()} and {svc.maxQty.toLocaleString()}.</p>
        )}
        {svc && qtyValid && (
          priceKobo ? (
            <div className="mt-5 rounded-xl border border-line bg-raised p-4 text-sm text-cream">
              <div className="flex items-start justify-between gap-4">
                <span className="min-w-0 font-semibold">{svc.name}</span>
                <span className="money shrink-0 font-extrabold text-accent">{formatKobo(priceKobo)}</span>
              </div>
              <p className="mt-1.5 text-xs text-muted">
                {quantity.toLocaleString()} × {formatKobo(svc.pricePer1000Kobo)} / 1,000 · from wallet
              </p>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">{quoteErr || "Getting exact price…"}</p>
          )
        )}
        <details className="group mt-4 text-xs leading-relaxed text-muted">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold text-cream [&::-webkit-details-marker]:hidden">
            Refill &amp; refunds
            <span aria-hidden="true" className="text-muted transition-transform duration-150 group-open:rotate-180">⌄</span>
          </summary>
          <p className="pb-1">
            Counts can drop. Refill services are topped up free within their refill period; others have no refill.
            Partial or cancelled orders refund the undelivered part to your wallet automatically.
          </p>
        </details>
        {priceKobo > 0 && priceKobo > balance && !d.adminPreview ? (
          <Link href={`/account/wallet?return=${encodeURIComponent("/boost")}`} className="btn-primary mt-5 flex min-h-12 w-full items-center justify-center">Top up wallet — you need {formatKobo(priceKobo - balance)} more</Link>
        ) : (
          <button disabled={busy || !svc || !linkValid || !qtyValid || !priceKobo || d.adminPreview}
            onClick={() => setPinOpen(true)}
            className="btn-primary mt-5 min-h-12 w-full disabled:opacity-50">
            {busy ? "Processing…" : d.adminPreview ? (priceKobo ? `Preview price ${formatKobo(priceKobo)} — turn Boost ON to buy` : "Turn Boost ON to buy") : priceKobo ? `Pay ${formatKobo(priceKobo)} from wallet` : "Pay from wallet"}
          </button>
        )}
      </section>
      <TransactionPinPrompt open={pinOpen} title={svc && priceKobo ? `Pay ${formatKobo(priceKobo)} for ${svc.name}` : "Confirm Boost payment"}
        onClose={() => setPinOpen(false)}
        onPin={(pin) => { setPinOpen(false); pay(pin); }} />
      {placed && (
        <div role="status" className="card mt-5 border border-accent/50 p-5">
          <p className="font-extrabold">
            {placed.status === "refunded"
              ? `⚠️ ${placed.message || "Service busy. Please try again shortly. Refunded to wallet."}`
              : placed.status === "completed"
                ? "✅ Order completed — fully delivered"
                : placed.status === "partial"
                  ? "🟡 Order partially delivered — undelivered part refunded"
                  : placed.status === "pending_review"
                    ? "✅ Order placed — confirming with provider"
                    : "✅ Order placed — processing"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {placed.quantity?.toLocaleString()} × {placed.serviceName} · <span className="money">{formatKobo(placed.amountKobo)}</span>
          </p>
          <p className="mt-1 text-xs text-muted">Ref {placed.reference} · Track it in My Boost orders below. Do not pay again for this order.</p>
          <button onClick={() => setPlaced(null)} className="btn-ghost mt-3 min-h-11 px-4 text-sm">Dismiss</button>
        </div>
      )}
      <section ref={ordersRef} className="mt-8 scroll-mt-28" aria-label="My Boost orders">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <h2 className="text-xl font-extrabold text-cream">My Boost orders</h2>
            <p className="mt-1 text-sm text-muted">Track delivery, refunds and refills here.</p>
          </div>
          {allOrders.length > 0 && (
            <span className="rounded-full border border-line px-3 py-1 text-xs font-bold text-muted">
              Showing {visibleOrders.length} of {filteredOrders.length}{historyFiltered ? ` matching · ${allOrders.length} total` : ` order${allOrders.length === 1 ? "" : "s"}`}
            </span>
          )}
        </div>
        {allOrders.length > 0 && (
          <div className="card mt-4 space-y-4 p-4 sm:p-5">
            <label className="block text-sm font-semibold text-cream">Search orders
              <input value={historyQuery}
                onChange={(e) => { setHistoryQuery(e.target.value); setHistoryVisible(5); }}
                placeholder="Service, link, reference or date…"
                className="input mt-1.5" autoCapitalize="none" type="search" />
            </label>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Status</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {historyStatuses.map((f) => (
                  <button key={f.id} aria-pressed={historyStatus === f.id}
                    onClick={() => { setHistoryStatus(f.id); setHistoryVisible(5); }}
                    className={historyStatus === f.id ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            {historyPlatforms.length > 1 && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Platform</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button aria-pressed={historyPlatform === "all"}
                    onClick={() => { setHistoryPlatform("all"); setHistoryVisible(5); }}
                    className={historyPlatform === "all" ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>
                    All platforms
                  </button>
                  {historyPlatforms.map((pl) => (
                    <button key={pl.id} aria-pressed={historyPlatform === pl.id}
                      onClick={() => { setHistoryPlatform(pl.id); setHistoryVisible(5); }}
                      className={historyPlatform === pl.id ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>
                      {pl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {historyFiltered && (
              <button onClick={clearHistoryFilters} className="btn-ghost min-h-11 px-4 text-sm">Clear search & filters</button>
            )}
          </div>
        )}
        {allOrders.length === 0 ? (
          <div className="card mt-4 p-6 text-center">
            <p className="font-bold text-cream">No Boost orders yet</p>
            <p className="mt-1 text-sm text-muted">Your orders will appear here with live delivery tracking.</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="card mt-4 p-6 text-center">
            <p className="font-bold text-cream">No orders match that search</p>
            <p className="mt-1 text-sm text-muted">Try a different word, or clear the filters to see all {allOrders.length} orders.</p>
            <button onClick={clearHistoryFilters} className="btn-primary mt-4 min-h-11 px-5 text-sm">Show all orders</button>
          </div>
        ) : (
          <>
          <div className="mt-4 space-y-5">
            {visibleOrders.map((o: any) => {
              const st = effectiveSmmStatus(o);
              const pill = st === "completed"
                ? "bg-success/15 text-success"
                : ["cancelled", "refunded", "failed"].includes(st)
                  ? "bg-error/15 text-error"
                  : st === "partial"
                    ? "bg-pending/15 text-pending"
                    : "bg-accent/15 text-accent";
              const pillLabel = st.replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase());
              const when = o.createdAt ? new Date(o.createdAt).toLocaleString("en-GB", {
                day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
              }) : "";
              // Active orders stay open so tracking is visible;
              // finished orders collapse to a summary row.
              const expanded = expandedOrders[o.reference] ?? isActiveOrder(o);
              const platformLabel = PLATFORMS.find((pl) => pl.id === o.platform)?.label ?? "";
              return (
              <article key={o.reference} className="card pro-panel text-cream">
                <button type="button" aria-expanded={expanded}
                  aria-label={`${expanded ? "Collapse" : "Expand"} order ${o.serviceName}`}
                  onClick={() => setExpandedOrders((prev) => ({ ...prev, [o.reference]: !expanded }))}
                  className="flex w-full items-start justify-between gap-3 text-left">
                  <span className="min-w-0">
                    <span className="block text-base font-extrabold leading-snug text-cream">{o.serviceName}</span>
                    {!expanded && (
                      <span className="mt-1.5 block text-xs leading-relaxed text-muted">
                        {o.quantity.toLocaleString()} · <span className="money">{formatKobo(o.amountKobo)}</span>
                        {platformLabel ? ` · ${platformLabel}` : ""}{when ? ` · ${when}` : ""}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${pill}`}>{pillLabel}</span>
                    <span aria-hidden="true" className={`text-base font-bold text-muted transition-transform ${expanded ? "rotate-180" : ""}`}>⌄</span>
                  </span>
                </button>
                {expanded && (<>
                <p className="mt-3 break-all rounded-xl bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-muted">{o.link}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl bg-surface px-2 py-3">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Quantity</dt>
                    <dd className="mt-0.5 text-sm font-extrabold text-cream">{o.quantity.toLocaleString()}</dd>
                  </div>
                  <div className="rounded-xl bg-surface px-2 py-3">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Paid</dt>
                    <dd className="money mt-0.5 text-sm font-extrabold text-cream">{formatKobo(o.amountKobo)}</dd>
                  </div>
                  <div className="rounded-xl bg-surface px-2 py-3">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Placed</dt>
                    <dd className="mt-0.5 text-xs font-extrabold leading-tight text-cream">{when || "—"}</dd>
                  </div>
                </dl>
                {o.refundedKobo > 0 && (
                  <p className="mt-3 text-sm font-semibold text-success">
                    Refunded to wallet: <span className="money">{formatKobo(o.refundedKobo)}</span>
                  </p>
                )}
                {o.message && <p className="mt-3 text-sm leading-relaxed text-muted">{o.message}</p>}
                <div className="mt-5 rounded-2xl border border-line p-4 sm:p-5">
                  <OrderTracker o={o} />
                </div>
                <p className="mt-4 break-all text-xs text-muted">Reference: {o.reference}</p>
                {(["processing", "pending", "pending_review", "cancelling"].includes(st) ||
                  ["completed", "partial"].includes(st)) && (
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    {["processing", "pending", "pending_review", "cancelling"].includes(st) && (
                      <>
                        <button disabled={orderAction?.reference === o.reference} onClick={() => act({ kind: "refresh", reference: o.reference })} className="btn-ghost min-h-11 px-5 text-sm disabled:opacity-60" aria-busy={orderAction?.reference === o.reference && orderAction?.kind === "refresh"}>
                          {orderAction?.reference === o.reference && orderAction?.kind === "refresh" ? "Refreshing…" : "Refresh status"}
                        </button>
                        <button disabled={orderAction?.reference === o.reference || o.status === "cancelling"} onClick={() => act({ kind: "cancel", reference: o.reference })} className="btn-ghost min-h-11 px-5 text-sm disabled:opacity-60" aria-busy={orderAction?.reference === o.reference && orderAction?.kind === "cancel"}>
                          {o.status === "cancelling" || (orderAction?.reference === o.reference && orderAction?.kind === "cancel") ? "Cancelling…" : "Cancel"}
                        </button>
                      </>
                    )}
                    {["completed", "partial"].includes(st) && o.refillAvailable === true && (
                      <button disabled={orderAction?.reference === o.reference} onClick={() => act({ kind: "refill", reference: o.reference })} className="btn-ghost min-h-11 px-5 text-sm disabled:opacity-60">
                          {orderAction?.reference === o.reference && orderAction?.kind === "refill" ? "Requesting…" : "Request refill"}
                        </button>
                    )}
                  </div>
                )}
                </>)}
              </article>
              );
            })}
          </div>
          {(filteredOrders.length > historyVisible || historyVisible > 5) && (
            <div className="mt-5 flex flex-wrap gap-2.5">
              {filteredOrders.length > historyVisible && (
                <>
                  <button onClick={() => setHistoryVisible((v) => v + 5)} className="btn-primary min-h-12 flex-1 px-5 text-sm">
                    Show 5 more ({filteredOrders.length - historyVisible} remaining)
                  </button>
                  <button onClick={() => setHistoryVisible(filteredOrders.length)} className="btn-ghost min-h-12 px-5 text-sm">
                    Show all {filteredOrders.length}
                  </button>
                </>
              )}
              {historyVisible > 5 && (
                <button onClick={() => { setHistoryVisible(5); ordersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  className="btn-ghost min-h-12 px-5 text-sm">
                  Show recent 5 only
                </button>
              )}
            </div>
          )}
          </>
        )}
      </section>
    </div>
  );
}
