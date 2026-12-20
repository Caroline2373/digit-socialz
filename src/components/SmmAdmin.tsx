"use client";
import { useEffect, useRef, useState } from "react";
import { formatKobo } from "@/lib/data";
import AdminToggle from "./AdminToggle";

export default function SmmAdmin() {
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(true);
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [confirmKey, setConfirmKey] = useState("");
  const msgRef = useRef<HTMLParagraphElement>(null);
  const load = () => fetch("/api/admin/smm").then((r) => r.json()).then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  function show(text: string, ok: boolean) {
    setMsg(text); setMsgOk(ok);
    // The message sits inside the bulk card; bring it into view so
    // a tap never looks like it did nothing.
    requestAnimationFrame(() => msgRef.current?.scrollIntoView({ block: "nearest" }));
  }
  async function post(body: any, label: string) {
    setBusy(label);
    try {
      const r = await fetch("/api/admin/smm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { show(j.error || "Failed — check connection and try again.", false); return null; }
      await load();
      return j;
    } catch {
      show("Network error — nothing was changed. Try again.", false);
      return null;
    } finally { setBusy(""); }
  }
  if (!d) return <section className="card"><h2 className="font-extrabold text-cream">Boost / SMM</h2><p className="admin-help">Loading…</p></section>;
  const s = d.settings ?? {};
  const allServices: any[] = d.services ?? [];
  const services = allServices.filter((x: any) => !q || `${x.platform} ${x.name} ${x.category}`.toLowerCase().includes(q.toLowerCase()));
  const onCount = allServices.filter((x: any) => x.active).length;
  const PAGE = 20;
  const pageCount = Math.max(1, Math.ceil(services.length / PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const pageServices = services.slice(safePage * PAGE, safePage * PAGE + PAGE);
  const platformRows = [...new Set(allServices.map((x: any) => x.platform))].sort().map((p: string) => ({
    platform: p,
    total: allServices.filter((x: any) => x.platform === p).length,
    on: allServices.filter((x: any) => x.platform === p && x.active).length,
  }));
  async function bulk(active: boolean, platform?: string) {
    const key = `bulk-${platform ?? "all"}-${active}`;
    // Inline two-tap confirm (window.confirm is easy to miss/block
    // on phones and made the switch look dead).
    if (confirmKey !== key) { setConfirmKey(key); setMsg(""); return; }
    setConfirmKey("");
    const j = await post({ kind: "bulk_service_active", active, platform }, key);
    if (j) show(`✅ Done: ${j.changed} changed — ${j.on}/${j.total} on${j.platform ? ` (${j.platform})` : ""}${j.skippedNonOrderable ? ` · ${j.skippedNonOrderable} non-Default hidden` : ""}${j.skippedAutoOff ? ` · ${j.skippedAutoOff} auto-off kept off` : ""}. Boost is ${d.enabled ? "ON" : "OFF / hidden"} for customers.`, true);
  }
  const bulkBtn = (active: boolean, platform: string | undefined, label: string, primary = false) => {
    const key = `bulk-${platform ?? "all"}-${active}`;
    const confirming = confirmKey === key;
    const working = busy === key;
    return (
      <button key={key} disabled={busy.startsWith("bulk-") || allServices.length === 0}
        onClick={() => bulk(active, platform)}
        className={`${confirming ? "btn-primary" : primary ? "btn-primary" : "btn-ghost"} min-h-11 px-2 text-[13px] leading-tight`}>
        {working ? "Switching…" : confirming ? "Tap again to confirm" : label}
      </button>
    );
  };
  const msgBox = msg ? (
    <p ref={msgRef} role="alert" className={`mt-2 rounded-lg border px-3 py-2 text-[13px] font-semibold ${msgOk ? "border-success/30 bg-success/10 text-success" : "border-error/30 bg-error/10 text-error"}`}>{msg}</p>
  ) : null;
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="font-extrabold text-cream">Boost / SMM panel</h2>
        <span className={`badge ${d.enabled ? "badge-accent" : ""}`}>{d.enabled ? "🟢 ON" : "🔴 OFF / hidden"}</span>
        <span className="badge">{d.syncRequired ? "Sync required" : `${d.stability?.orderableOn ?? onCount}/${d.stability?.orderableTotal ?? allServices.length} orderable services on`}</span>
        {d.stability?.autoOffCount ? <span className="badge">🛡️ {d.stability.autoOffCount} auto-off (unstable)</span> : null}
        {d.balance ? <span className="badge">Balance {d.balanceDisplay ?? `${d.balance.balance} ${d.balance.currency}`}</span> : null}
      </div>
      <p className="admin-help">Sell followers, likes and views. Customers pay from wallet; the provider delivers to their public link. Stability protection is always on: weak services switch off automatically and stuck orders refund automatically.</p>
      <p className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold text-muted">
        <span className="badge">Provider key: {d.configured ? "SET ✓" : "NOT SET"}</span>
        <span className="badge">Customer switch (Env): {d.envEnabled ? "ON ✓" : "OFF"}</span>
        <span className="badge">Database: {d.setupPending ? "run supabase/smm.sql" : "ready ✓"}</span>
      </p>
      {!d.pricingSafe && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-pending/40 bg-pending/10 px-3 py-2">
          <p className="min-w-0 flex-1 text-[13px] font-semibold text-cream">{d.syncRequired ? "Provider changed — sync required. Boost is blocked until sync reads the real provider currency, removes the old catalogue and sets safe conversion. All synced services will start OFF." : "Pricing not safe yet. Tap Sync services — it reads the real provider currency from the balance reply and sets safe conversion."}</p>
          <button disabled={busy === "sync"} onClick={async () => { const j = await post({ kind: "sync" }, "sync"); if (j) show(`✅ Synced ${j.synced} services (${j.currency}, conversion ${j.fxNgnPerUnit}). ${j.removed} old services removed. Boost stays OFF — switch on only the test service.`, true); }}
            className="btn-primary px-3">{busy === "sync" ? "Syncing…" : "Sync + set safe conversion"}</button>
        </div>
      )}
      {d.pricingSafe && <p className="mt-2 text-[13px] font-semibold text-success">🟢 Pricing safe — fixed sell rate per 1,000 = provider cost + {s.markupPercent}% (provider currency {s.providerCurrency || "?"}, conversion {s.fxNgnPerUnit} ₦ per unit). Quantity price is proportional and exact to the kobo: sell rate × quantity ÷ 1,000 (e.g. ₦754/1,000 × 10 = ₦7.54). No per-order fee or profit floor.</p>}

      <div className="admin-panel">
        <h3 className="font-extrabold text-cream">Pricing &amp; switches</h3>
        <p className="admin-help">Fields save when you tap outside them. There is no Save button.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <AdminToggle label="Admin enable" help="Your switch. Customers also need the Env switch on." checked={Boolean(s.enabled)} disabled={busy==="enabled"}
          onChange={async (v) => { const j = await post({ kind: "settings", settings: { enabled: v } }, "enabled"); if (j) show(v ? "Admin enable ON (Env must also be on for customers)." : "Admin enable OFF.", true); }} />
        <button disabled={busy === "sync"} onClick={async () => { const j = await post({ kind: "sync" }, "sync"); if (j) show(`Synced ${j.synced} provider services (${j.currency}, conversion ${j.fxNgnPerUnit}). ${j.removed} old services removed${j.providerChanged ? "; provider changed, so all services start OFF and Boost stays OFF" : ""}.`, true); }}
          className="btn-ghost px-3"><span>{busy === "sync" ? "Syncing…" : "Sync services"}<span className="admin-help block">Pull latest list + rates from provider</span></span></button>
        <label className="admin-field-label">Your profit markup %<span className="admin-help block">Sets the fixed sell rate per 1,000: cost × (1 + markup). 30 = cost × 1.30, rounded to nearest ₦1 per 1,000. Minimum {d.minMarginPercent ?? 15}%.</span>
          <input type="number" key={`m-${s.markupPercent}`} defaultValue={s.markupPercent ?? 30} min={d.minMarginPercent ?? 15}
            onBlur={async (e) => { if (Number(e.target.value) !== s.markupPercent) { const j = await post({ kind: "settings", settings: { markupPercent: Number(e.target.value) } }, "markup"); if (j) show("Markup saved.", true); } }}
            className="input mt-1 h-11 min-h-11 px-3" />
        </label>
        <label className="admin-field-label">Provider rate conversion (FX)<span className="admin-help block">{d.syncRequired ? "Sync first — conversion is set from the provider balance currency." : `Turns provider rates (${s.providerCurrency || "provider currency"}) into ₦.${s.providerCurrency === "NGN" ? " NGN conversion is exactly 1." : ""}`}</span>
          <input type="number" key={`fx-${d.syncRequired ? "sync" : s.fxNgnPerUnit}`} defaultValue={d.syncRequired ? "" : (s.fxNgnPerUnit ?? 0)} placeholder={d.syncRequired ? "Sync first" : undefined} disabled={Boolean(d.syncRequired) || s.providerCurrency === "NGN"} min={0} step="0.01"
            onBlur={async (e) => { if (Number(e.target.value) !== s.fxNgnPerUnit) { const j = await post({ kind: "settings", settings: { fxNgnPerUnit: Number(e.target.value) } }, "fx"); if (j) show("Conversion (FX) saved.", true); } }}
            className="input mt-1 h-11 min-h-11 px-3" />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.keys(s.platforms ?? {}).map((p) => (
          <button key={p} type="button" aria-pressed={s.platforms[p] !== false}
            onClick={() => post({ kind: "settings", settings: { platforms: { [p]: s.platforms[p] === false } } }, p)}
            className={`min-h-9 rounded-full border px-3 text-[13px] font-bold capitalize ${s.platforms[p] !== false ? "border-success/40 bg-success/10 text-success" : "border-line text-muted"}`}>
            {p} · {s.platforms[p] !== false ? "ON" : "OFF"}
          </button>
        ))}
      </div>
      <p className="admin-help mt-2">Platforms marked ON are the ones customers can choose when Boost is on. Tap to switch.</p>
      </div>

      {d.syncRequired ? (
        <p className="mt-4 rounded-lg border border-line p-3 text-[13px] font-semibold text-cream">Old catalogue hidden. Sync services to remove it and load the current provider catalogue.</p>
      ) : (<>
      <div className="mt-4 rounded-lg border border-success/30 bg-success/10 p-3">
        <p className="text-[13px] font-bold text-cream">🛡️ Stability protection — ON</p>
        <p className="mt-0.5 text-[13px] text-muted">All orderable services can stay on. A service auto-switches OFF after 2+ failures, repeated partials, or orders stuck 6h+ with no progress (you get a Telegram alert with the reason). Orders stuck 12h+ with no progress auto-cancel and refund the undelivered part. {d.stability?.nonOrderable ?? 0} non-Default services stay hidden — they need extra details our form does not collect.{d.stability?.lastSweepAt ? ` Last check ${new Date(d.stability.lastSweepAt).toLocaleString("en-GB")}.` : ""}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button disabled={busy === "enable-all"} onClick={async () => {
              if (confirmKey !== "enable-all") { setConfirmKey("enable-all"); return; }
              setConfirmKey("");
              const j = await post({ kind: "enable_all" }, "enable-all");
              if (j) show(`✅ ${j.on}/${j.orderable} orderable services ON. ${j.skippedNonOrderable} non-Default hidden, ${j.skippedAutoOff} auto-off kept off. Stability check cancelled ${j.sweepCancelled} stuck, switched off ${j.sweepAutoOff} weak.`, true);
            }} className="btn-primary min-h-11 px-2 text-[13px] leading-tight">
            {busy === "enable-all" ? "Switching on…" : confirmKey === "enable-all" ? "Tap again to confirm" : `Switch ALL orderable ON (${d.stability?.orderableTotal ?? allServices.length})`}
          </button>
          <button disabled={busy === "sweep"} onClick={async () => { const j = await post({ kind: "stability_sweep" }, "sweep"); if (j) show(`🛡️ Stability check done: ${j.cancelled} stuck order(s) cancelled/refunded, ${j.autoOff} weak service(s) switched off.`, true); }}
            className="btn-ghost min-h-11 px-2 text-[13px] leading-tight">{busy === "sweep" ? "Checking…" : "Run stability check now"}</button>
        </div>
        {allServices.filter((x: any) => x.health?.label === "auto-off").length > 0 && (
          <div className="mt-2 space-y-1">
            {allServices.filter((x: any) => x.health?.label === "auto-off").slice(0, 10).map((x: any) => (
              <p key={x.providerServiceId} className="text-[13px] text-cream">🔴 <b>{x.name}</b> — auto-off: {x.health.autoOffReason}. Switch it on manually below to give it another chance.</p>
            ))}
          </div>
        )}
      </div>
      <h3 className="mt-4 font-extrabold text-cream">Services — {onCount} on / {allServices.length} synced</h3>
      <div className="mt-2 rounded-lg border border-line p-3">
        <p className="text-[13px] font-bold text-cream">Bulk switch</p>
        <p className="mt-0.5 text-[13px] text-muted">Bulk on enables orderable services only — non-Default stay hidden and auto-off (unstable) services stay off until you revive one manually.</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {bulkBtn(true, undefined, `Switch all orderable on (${d.stability?.orderableTotal ?? allServices.length})`, true)}
          {bulkBtn(false, undefined, "Switch all off")}
        </div>
        {msgBox}
        <div className="mt-2 divide-y divide-line">
          {platformRows.map((r) => (
            <div key={r.platform} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold capitalize text-cream">{r.platform} <span className="text-muted">· {r.on}/{r.total} on</span></span>
              <span className="grid shrink-0 grid-cols-2 gap-1.5">
                {bulkBtn(true, r.platform, "All on")}
                {bulkBtn(false, r.platform, "All off")}
              </span>
            </div>
          ))}
        </div>
      </div>

      <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search services — e.g. instagram followers" aria-label="Search Boost services"
        className="input mt-2 h-11 min-h-11 px-3" />
      <p className="admin-help mt-1">Showing {pageServices.length} of {services.length} matching services, {PAGE} per page. Cost → Sell → Profit is per 1,000.</p>
      <div className="mt-2 space-y-2">
        {pageServices.map((x: any) => (
          <div key={x.providerServiceId} className="rounded-lg border border-line p-3">
            <p className="text-[13px] font-bold leading-snug text-cream">{x.active ? "🟢" : "⚪"} {x.name}</p>
            <p className="mt-0.5 text-xs capitalize text-muted">{x.platform} · {x.category} · #{x.providerServiceId} · min {x.minQty.toLocaleString()} · max {x.maxQty.toLocaleString()}{x.refill ? " · refill" : ""}{x.cancel ? " · cancel" : ""}</p>
            {x.orderable === false
              ? <p className="mt-0.5 text-[13px] font-semibold text-muted">Hidden from customers — {x.serviceType} type needs extra details.</p>
              : x.health ? <p className="mt-0.5 text-[13px] text-cream">Health: <b>{x.health.label === "auto-off" ? "🔴 auto-off (unstable)" : x.health.label === "proven" ? "🟢 proven" : x.health.label === "weak" ? "🟠 weak" : x.health.label === "watch" ? "🟡 watch" : "⚪ new"}{x.health.score != null ? ` · ${x.health.score}/100` : ""}</b> · {x.health.completed} completed · {x.health.partial} partial · {x.health.failed} failed · {x.health.stuck} stuck{x.health.autoOffReason ? ` · ${x.health.autoOffReason}` : ""}</p> : null}
            <p className="mt-0.5 text-[13px] text-cream">Cost {x.costPer1000Kobo ? formatKobo(x.costPer1000Kobo) : "sync to set conversion"} · Sell {x.pricePer1000Kobo ? formatKobo(x.pricePer1000Kobo) : "—"} · <b>Profit {x.profitPer1000Kobo ? formatKobo(x.profitPer1000Kobo) : "—"}</b> /1,000</p>
            <div className="mt-2"><AdminToggle label={x.active ? "Service is ON" : "Service is OFF"} checked={Boolean(x.active)} disabled={busy === x.providerServiceId}
              onChange={async (v) => { const j = await post({ kind: "service_active", id: x.providerServiceId, active: v }, x.providerServiceId); if (j) show(`${x.name} switched ${v ? "on" : "off"}.`, true); }} /></div>
          </div>
        ))}
        {services.length === 0 && <p className="text-sm text-muted">No services yet. Add provider key, then Sync.</p>}
        {pageCount > 1 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <button className="btn-ghost px-3" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>← Previous</button>
            <span className="text-xs font-bold text-muted">Page {safePage + 1} of {pageCount}</span>
            <button className="btn-ghost px-3" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>Next →</button>
          </div>
        )}
      </div>
      </>)}

      <details className="admin-fold" open={(d.orders ?? []).some((o:any)=>["processing","pending","pending_review","cancelling"].includes(o.status))}>
        <summary>Recent Boost orders ({(d.orders ?? []).length})</summary>
        <div className="admin-fold-body space-y-2">
        {(d.orders ?? []).map((o: any) => (
          <div key={o.reference} className="rounded-lg border border-line p-3">
            <p className="text-[13px] font-bold text-cream">{o.serviceName}</p>
            <p className="mt-0.5 break-all text-xs text-muted">{o.link}</p>
            <p className="mt-0.5 text-[13px] text-cream">{o.quantity.toLocaleString()} · {formatKobo(o.amountKobo)} · cost {formatKobo(o.costKobo)} · <b>{String(o.status).replace(/_/g, " ")}</b>{o.refundedKobo ? ` · refunded ${formatKobo(o.refundedKobo)}` : ""}</p>
            <p className="mt-0.5 break-all text-xs text-muted">{o.email} · Ref {o.reference}{o.providerOrderId ? ` · Provider #${o.providerOrderId}` : ""}</p>
            <p className="mt-0.5 text-xs text-muted">{o.remains == null ? "Delivered unknown" : `Delivered ${Math.max(0, o.quantity - o.remains).toLocaleString()} / ${o.quantity.toLocaleString()} · remaining ${Number(o.remains).toLocaleString()}`} · ordered {new Date(o.createdAt).toLocaleString("en-GB")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button disabled={busy === o.reference} onClick={() => post({ kind: "refresh", reference: o.reference }, o.reference)} className="btn-ghost min-h-10 px-3 text-[13px]">{busy === o.reference ? "Working…" : "Refresh status"}</button>
              {["processing","pending","pending_review","cancelling"].includes(o.status) && (
                <button disabled={busy === `force-${o.reference}`}
                  onClick={async () => {
                    const key = `force-${o.reference}`;
                    if (confirmKey !== key) { setConfirmKey(key); return; }
                    setConfirmKey("");
                    const j = await post({ kind: "force_cancel", reference: o.reference }, key);
                    if (j) show(`Force-cancelled ${o.reference}: ${j.order.status}, refunded ${formatKobo(j.order.refundedKobo)} to customer wallet. Provider balance was debited — claim it back from the provider.`, true);
                  }}
                  className="btn-primary min-h-10 px-3 text-[13px]">
                  {busy === `force-${o.reference}` ? "Cancelling…" : confirmKey === `force-${o.reference}` ? "Tap again: refund undelivered part" : "Force cancel / refund"}
                </button>
              )}
            </div>
          </div>
        ))}
        {(d.orders ?? []).length === 0 && <p className="text-sm text-muted">No Boost orders yet.</p>}
        </div>
      </details>
    </section>
  );
}
