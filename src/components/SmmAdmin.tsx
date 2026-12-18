"use client";
import { useEffect, useRef, useState } from "react";
import { formatKobo } from "@/lib/data";

export default function SmmAdmin() {
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(true);
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [confirmKey, setConfirmKey] = useState("");
  const msgRef = useRef<HTMLParagraphElement>(null);
  const load = () => fetch("/api/admin/smm").then((r) => r.json()).then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  function show(text: string, ok: boolean) {
    setMsg(text); setMsgOk(ok);
    // The message sits inside the bulk card; bring it into view so
    // a tap never looks like it did nothing.
    requestAnimationFrame(() => msgRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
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
  if (!d) return <section className="card p-4"><h2 className="text-base font-extrabold text-cream">Boost / SMM</h2><p className="mt-1 text-sm text-muted">Loading…</p></section>;
  const s = d.settings ?? {};
  const allServices: any[] = d.services ?? [];
  const services = allServices.filter((x: any) => !q || `${x.platform} ${x.name} ${x.category}`.toLowerCase().includes(q.toLowerCase()));
  const onCount = allServices.filter((x: any) => x.active).length;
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
    if (j) show(`✅ Done: ${j.changed} changed — ${j.on}/${j.total} on${j.platform ? ` (${j.platform})` : ""}. Boost is still ${d.enabled ? "ON" : "OFF / hidden"} for customers.`, true);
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
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="text-base font-extrabold text-cream">Boost / SMM</h2>
        <span className={`badge ${d.enabled ? "badge-accent" : ""}`}>{d.enabled ? "🟢 ON" : "🔴 OFF / hidden"}</span>
        <span className="badge">{onCount}/{allServices.length} services on</span>
        {d.balance ? <span className="badge">Balance {d.balance.balance} {d.balance.currency}</span> : null}
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        Key {d.configured ? "set" : "not set"} · Env {d.envEnabled ? "on" : "off"} · SQL {d.setupPending ? "run supabase/smm.sql" : "ready"}.
        Keep OFF until a small test order delivers. Sell price always above cost (markup ≥{d.minMarginPercent ?? 10}%, ≥{formatKobo(d.minProfitKobo ?? 5000)} profit/order).
      </p>
      {!d.pricingSafe && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-pending/40 bg-pending/10 px-3 py-2">
          <p className="min-w-0 flex-1 text-[13px] font-semibold text-cream">Pricing not set yet — provider rates are in ₦, so FX = 1.</p>
          <button disabled={busy === "fx1"} onClick={async () => { const j = await post({ kind: "settings", settings: { fxNgnPerUnit: 1 } }, "fx1"); if (j) show("✅ FX set to 1 — pricing safe. Now switch services on.", true); }}
            className="btn-primary min-h-11 px-3 text-[13px]">{busy === "fx1" ? "Setting…" : "Set FX = 1"}</button>
        </div>
      )}
      {d.pricingSafe && <p className="mt-1.5 text-[13px] font-semibold text-success">🟢 Pricing safe — FX {s.fxNgnPerUnit}, markup {s.markupPercent}%.</p>}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-[13px] font-semibold text-cream">
          <input type="checkbox" checked={Boolean(s.enabled)} onChange={async (e) => { const j = await post({ kind: "settings", settings: { enabled: e.target.checked } }, "enabled"); if (j) show(e.target.checked ? "Admin enable ON (Env must also be on for customers)." : "Admin enable OFF.", true); }} />
          Admin enable
        </label>
        <button disabled={busy === "sync"} onClick={async () => { const j = await post({ kind: "sync" }, "sync"); if (j) show(`Synced ${j.synced} provider services.`, true); }}
          className="btn-ghost min-h-11 px-3 text-[13px]">{busy === "sync" ? "Syncing…" : "Sync services"}</button>
        <label className="text-[13px] font-semibold text-cream">Markup % (min {d.minMarginPercent ?? 10})
          <input type="number" key={`m-${s.markupPercent}`} defaultValue={s.markupPercent ?? 50} min={d.minMarginPercent ?? 10}
            onBlur={async (e) => { if (Number(e.target.value) !== s.markupPercent) { const j = await post({ kind: "settings", settings: { markupPercent: Number(e.target.value) } }, "markup"); if (j) show("Markup saved.", true); } }}
            className="input mt-1 h-11 min-h-11 px-3" />
        </label>
        <label className="text-[13px] font-semibold text-cream">FX (₦ per unit)
          <input type="number" key={`fx-${s.fxNgnPerUnit}`} defaultValue={s.fxNgnPerUnit ?? 0} min={0} step="0.01"
            onBlur={async (e) => { if (Number(e.target.value) !== s.fxNgnPerUnit) { const j = await post({ kind: "settings", settings: { fxNgnPerUnit: Number(e.target.value) } }, "fx"); if (j) show("FX saved.", true); } }}
            className="input mt-1 h-11 min-h-11 px-3" />
        </label>
        <label className="text-[13px] font-semibold text-cream">Fixed fee / order (₦)
          <input type="number" key={`f-${s.markupFixedKobo}`} defaultValue={Math.round((s.markupFixedKobo ?? 0) / 100)} min={0}
            onBlur={async (e) => { const v = Math.round(Number(e.target.value) * 100); if (v !== s.markupFixedKobo) { const j = await post({ kind: "settings", settings: { markupFixedKobo: v } }, "fixed"); if (j) show("Fixed fee saved.", true); } }}
            className="input mt-1 h-11 min-h-11 px-3" />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {Object.keys(s.platforms ?? {}).map((p) => (
          <label key={p} className="flex min-h-9 items-center gap-1.5 rounded-full border border-line px-2.5 text-[13px] font-semibold capitalize text-cream">
            <input type="checkbox" checked={s.platforms[p] !== false}
              onChange={(e) => post({ kind: "settings", settings: { platforms: { [p]: e.target.checked } } }, p)} />
            {p}
          </label>
        ))}
      </div>

      <h3 className="mt-4 text-sm font-extrabold text-cream">Services — {onCount} on / {allServices.length} synced</h3>
      <div className="mt-2 rounded-lg border border-line p-3">
        <p className="text-[13px] font-bold text-cream">Bulk switch</p>
        <p className="mt-0.5 text-[13px] text-muted">Switching on does not open Boost to customers — Env + Admin enable stay separate.</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {bulkBtn(true, undefined, `Switch all on (${allServices.length})`, true)}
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

      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search platform or service…"
        className="input mt-2 h-11 min-h-11 px-3" />
      <div className="mt-2 max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
        {services.slice(0, 200).map((x: any) => (
          <div key={x.providerServiceId} className="rounded-lg border border-line p-3">
            <p className="text-[13px] font-bold leading-snug text-cream">{x.active ? "🟢" : "⚪"} {x.name}</p>
            <p className="mt-0.5 text-xs capitalize text-muted">{x.platform} · {x.category} · #{x.providerServiceId} · min {x.minQty.toLocaleString()} · max {x.maxQty.toLocaleString()}{x.refill ? " · refill" : ""}{x.cancel ? " · cancel" : ""}</p>
            <p className="mt-0.5 text-[13px] text-cream">Cost {x.costPer1000Kobo ? formatKobo(x.costPer1000Kobo) : "set FX = 1"} · Sell {x.pricePer1000Kobo ? formatKobo(x.pricePer1000Kobo) : "—"} · <b>Profit {x.profitPer1000Kobo ? formatKobo(x.profitPer1000Kobo) : "—"}</b> /1,000</p>
            <button disabled={busy === x.providerServiceId} onClick={async () => { const j = await post({ kind: "service_active", id: x.providerServiceId, active: !x.active }, x.providerServiceId); if (j) show(`${x.name} switched ${x.active ? "off" : "on"}.`, true); }}
              className="btn-ghost mt-2 min-h-10 px-3 text-[13px]">{busy === x.providerServiceId ? "Switching…" : x.active ? "Switch off" : "Switch on"}</button>
          </div>
        ))}
        {services.length === 0 && <p className="text-sm text-muted">No services yet. Add provider key, then Sync.</p>}
        {services.length > 200 && <p className="text-xs text-muted">Showing first 200 — search to narrow down.</p>}
      </div>

      <h3 className="mt-4 text-sm font-extrabold text-cream">Recent Boost orders</h3>
      <div className="mt-2 space-y-2">
        {(d.orders ?? []).map((o: any) => (
          <div key={o.reference} className="rounded-lg border border-line p-3">
            <p className="text-[13px] font-bold text-cream">{o.serviceName}</p>
            <p className="mt-0.5 break-all text-xs text-muted">{o.link}</p>
            <p className="mt-0.5 text-[13px] text-cream">{o.quantity.toLocaleString()} · {formatKobo(o.amountKobo)} · cost {formatKobo(o.costKobo)} · <b>{String(o.status).replace(/_/g, " ")}</b>{o.refundedKobo ? ` · refunded ${formatKobo(o.refundedKobo)}` : ""}</p>
            <p className="mt-0.5 break-all text-xs text-muted">{o.email} · Ref {o.reference}{o.providerOrderId ? ` · Provider #${o.providerOrderId}` : ""}</p>
            <button disabled={busy === o.reference} onClick={() => post({ kind: "refresh", reference: o.reference }, o.reference)} className="btn-ghost mt-2 min-h-10 px-3 text-[13px]">Refresh status</button>
          </div>
        ))}
        {(d.orders ?? []).length === 0 && <p className="text-sm text-muted">No Boost orders yet.</p>}
      </div>
    </section>
  );
}
