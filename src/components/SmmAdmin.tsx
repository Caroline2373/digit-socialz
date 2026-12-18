"use client";
import { useEffect, useState } from "react";
import { formatKobo } from "@/lib/data";

export default function SmmAdmin() {
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const load = () => fetch("/api/admin/smm").then((r) => r.json()).then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  async function post(body: any, label: string) {
    setBusy(label); setMsg("");
    const r = await fetch("/api/admin/smm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Failed."); return null; }
    await load();
    return j;
  }
  if (!d) return <section className="card p-5"><h2 className="text-xl font-extrabold">Boost / SMM</h2><p className="mt-2 text-sm text-muted">Loading…</p></section>;
  const s = d.settings ?? {};
  const services = (d.services ?? []).filter((x: any) => !q || `${x.platform} ${x.name} ${x.category}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="text-xl font-extrabold">Boost / SMM</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Status: <b>{d.enabled ? "🟢 ON for customers" : "🔴 OFF / hidden"}</b> ·
        Provider key: {d.configured ? "set" : "not set"} ·
        Env SMM_ENABLED: {d.envEnabled ? "true" : "off"} ·
        SQL: {d.setupPending ? "run supabase/smm.sql" : "ready"}
        {d.balance ? <> · Provider balance: <b>{d.balance.balance} {d.balance.currency}</b></> : null}
      </p>
      <p className="mt-2 text-sm text-muted">Keep OFF until a small test order on your own link delivers. Provider rates are per 1,000 in provider currency (docs show USD) — set the real FX rate before pricing.</p>
      {msg && <p role="alert" className="mt-3 rounded-xl border border-border p-3 text-sm font-semibold">{msg}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3 text-sm font-semibold">
          <input type="checkbox" checked={Boolean(s.enabled)} onChange={(e) => post({ kind: "settings", settings: { enabled: e.target.checked } }, "enabled")} />
          Admin enable Boost
        </label>
        <button disabled={busy === "sync"} onClick={async () => { const j = await post({ kind: "sync" }, "sync"); if (j) setMsg(`Synced ${j.synced} provider services. New services start OFF — switch on only tested ones.`); }}
          className="btn-primary min-h-12 px-4 text-sm">{busy === "sync" ? "Syncing…" : "Sync provider services"}</button>
        <label className="text-sm font-semibold">Markup %
          <input type="number" defaultValue={s.markupPercent ?? 50} min={0}
            onBlur={(e) => post({ kind: "settings", settings: { markupPercent: Number(e.target.value) } }, "markup")}
            className="mt-1 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base" />
        </label>
        <label className="text-sm font-semibold">FX — ₦ per 1 provider unit (e.g. per $1)
          <input type="number" defaultValue={s.fxNgnPerUnit ?? 0} min={0} step="0.01"
            onBlur={(e) => post({ kind: "settings", settings: { fxNgnPerUnit: Number(e.target.value) } }, "fx")}
            className="mt-1 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base" />
        </label>
        <label className="text-sm font-semibold">Fixed fee per order (₦)
          <input type="number" defaultValue={Math.round((s.markupFixedKobo ?? 0) / 100)} min={0}
            onBlur={(e) => post({ kind: "settings", settings: { markupFixedKobo: Math.round(Number(e.target.value) * 100) } }, "fixed")}
            className="mt-1 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base" />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {Object.keys(s.platforms ?? {}).map((p) => (
          <label key={p} className="flex min-h-11 items-center gap-2 rounded-full border border-border px-3 text-sm font-semibold capitalize">
            <input type="checkbox" checked={s.platforms[p] !== false}
              onChange={(e) => post({ kind: "settings", settings: { platforms: { [p]: e.target.checked } } }, p)} />
            {p}
          </label>
        ))}
      </div>
      <h3 className="mt-6 font-extrabold">Services ({(d.services ?? []).filter((x: any) => x.active).length} on / {(d.services ?? []).length} synced)</h3>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search platform or service…"
        className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base" />
      <div className="mt-3 max-h-[520px] space-y-3 overflow-y-auto pr-1">
        {services.slice(0, 200).map((x: any) => (
          <div key={x.providerServiceId} className="rounded-xl border border-border p-4">
            <p className="font-bold">{x.active ? "🟢" : "⚪"} {x.name}</p>
            <p className="mt-1 text-sm capitalize text-muted">{x.platform} · {x.category} · #{x.providerServiceId}</p>
            <p className="mt-1 text-sm">Rate {x.rate}/1,000 · Cost {x.costPer1000Kobo ? formatKobo(x.costPer1000Kobo) : "set FX"} · Sell {x.pricePer1000Kobo ? formatKobo(x.pricePer1000Kobo) : "—"} per 1,000</p>
            <p className="mt-1 text-sm text-muted">Min {x.minQty.toLocaleString()} · Max {x.maxQty.toLocaleString()}{x.refill ? " · refill" : ""}{x.cancel ? " · cancel" : ""}</p>
            <button onClick={() => post({ kind: "service_active", id: x.providerServiceId, active: !x.active }, x.providerServiceId)}
              className="btn-ghost mt-3 min-h-11 px-4 text-sm">{x.active ? "Switch off" : "Switch on"}</button>
          </div>
        ))}
        {services.length === 0 && <p className="text-sm text-muted">No services yet. Add provider key, then Sync.</p>}
      </div>
      <h3 className="mt-6 font-extrabold">Recent Boost orders</h3>
      <div className="mt-3 space-y-3">
        {(d.orders ?? []).map((o: any) => (
          <div key={o.reference} className="rounded-xl border border-border p-4">
            <p className="font-bold">{o.serviceName}</p>
            <p className="mt-1 break-all text-sm text-muted">{o.link}</p>
            <p className="mt-1 text-sm">{o.quantity.toLocaleString()} · {formatKobo(o.amountKobo)} · cost {formatKobo(o.costKobo)} · <b>{String(o.status).replace(/_/g, " ")}</b>{o.refundedKobo ? ` · refunded ${formatKobo(o.refundedKobo)}` : ""}</p>
            <p className="mt-1 text-xs text-muted">{o.email} · Ref {o.reference}{o.providerOrderId ? ` · Provider #${o.providerOrderId}` : ""}</p>
            <button onClick={() => post({ kind: "refresh", reference: o.reference }, o.reference)} className="btn-ghost mt-3 min-h-11 px-4 text-sm">Refresh status</button>
          </div>
        ))}
        {(d.orders ?? []).length === 0 && <p className="text-sm text-muted">No Boost orders yet.</p>}
      </div>
    </section>
  );
}
