"use client";
import { useEffect, useState } from "react";
import { formatKobo } from "@/lib/data";
export default function VtuAdmin() {
  const [d, setD] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [draft, setDraft] = useState<any>({ service: "data", provider: "mtn", providerLabel: "MTN", name: "", providerCode: "", costNgn: "", priceNgn: "" });
  const [matches, setMatches] = useState<any[] | null>(null);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [vyMatches, setVyMatches] = useState<any[] | null>(null);
  const [vySelected, setVySelected] = useState<Record<string, string>>({});
  const fetchVtyield = async () => {
    setBusy("vy-fetch"); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "vtyield_preview" }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Could not fetch Vtyield MTN plans."); return; }
    setVyMatches(j.matches);
    setVySelected(Object.fromEntries(j.matches.filter((m: any) => m.recommendedCode).map((m: any) => [m.planId, m.recommendedCode])));
  };
  const applyVtyield = async () => {
    const selections = Object.entries(vySelected).filter(([, code]) => code).map(([planId, code]) => ({ planId, code }));
    if (!selections.length) { setMsg("Pick a Vtyield plan for at least one MTN plan first."); return; }
    setBusy("vy-apply"); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "vtyield_apply", selections }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Applying Vtyield plans failed."); return; }
    setMsg(`MTN data now routes via Vtyield for ${j.updated.length} plan${j.updated.length === 1 ? "" : "s"}: real cost saved, selling price = cost + ₦100 (rounded up to nearest ₦10).`);
    setVyMatches(null); setVySelected({}); load();
  };
  const fetchCodes = async () => {
    setBusy("fetch"); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "catalogue_preview" }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Could not fetch ClubKonnect codes."); return; }
    setMatches(j.matches);
    setSelected(Object.fromEntries(j.matches.filter((m: any) => m.recommendedCode).map((m: any) => [m.planId, m.recommendedCode])));
  };
  const applyCodes = async () => {
    const selections = Object.entries(selected).filter(([, code]) => code).map(([planId, code]) => ({ planId, code }));
    if (!selections.length) { setMsg("Pick a code for at least one plan first."); return; }
    setBusy("apply"); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "catalogue_apply", selections }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Applying codes failed."); return; }
    setMsg(`Saved ${j.updated.length} plan${j.updated.length === 1 ? "" : "s"}: real code + catalogue cost, selling price set to cost + ₦100 (rounded up to nearest ₦10).`);
    setMatches(null); setSelected({}); load();
  };
  const load = () => fetch("/api/admin/vtu").then(r => r.json()).then(setD).catch(() => {});
  const requery = async (reference: string) => {
    setBusy(`requery:${reference}`); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "requery", reference }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Requery failed."); return; }
    setMsg(j.action === "successful" ? `Provider confirmed delivery (${j.providerStatus}) — marked successful.`
      : j.action === "refunded" ? `Provider did not deliver (${j.providerStatus}) — wallet refunded automatically.`
      : j.action === "already_resolved" ? "That transaction was already resolved."
      : `Still pending at provider (${j.providerStatus}): ${j.providerMessage}. No refund yet — requery again in a few minutes.`);
    load();
  };
  useEffect(() => { load(); }, []);
  const post = async (body: any) => {
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Saved." : j.error || "Save failed."); if (r.ok) load();
  };
  if (!d) return <section className="card mt-6 p-5"><h2 className="text-lg font-extrabold text-cream">Data &amp; airtime (VTU)</h2><p className="mt-2 text-sm text-muted">Loading…</p></section>;
  const s = d.settings;
  /* Warning: a plan whose last 2 transactions both refunded /
     failed / stuck pending is probably a bad provider plan type
     (e.g. MTN SME, failed twice 2026-12-16) — suggest switching
     type via Fetch codes instead of retrying it. */
  const failingPlans = d.plans.filter((p: any) => {
    const last2 = d.transactions.filter((t: any) => t.planId === p.id).slice(0, 2);
    return last2.length === 2 && last2.every((t: any) =>
      ["refunded", "failed", "pending_review"].includes(t.status));
  });
  return (
    <section className="card mt-6 min-w-0 max-w-full p-5 sm:p-6">
      <h2 className="text-lg font-extrabold tracking-tight text-cream">Data &amp; airtime (VTU)</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Provider: {d.providerConfigured ? <span className="font-bold text-success">ClubKonnect connected</span>
          : d.demo ? <span className="font-bold text-pending">demo/mock mode</span>
          : <span className="font-bold text-pending">not connected — add CLUBKONNECT_USER_ID + CLUBKONNECT_API_KEY secrets; purchases stay closed until then</span>}
        {" · "}Float: <span className="money font-bold text-cream">{d.floatKobo == null ? "—" : formatKobo(d.floatKobo)}</span>
        {" · "}MTN data: {d.vtyieldConfigured ? <span className="font-bold text-success">Vtyield connected</span>
          : <span className="font-bold text-pending">Vtyield not connected — add VTYIELD_API_KEY secret</span>}
        {" · "}Vtyield float: <span className="money font-bold text-cream">{d.vtyieldFloatKobo == null ? "—" : formatKobo(d.vtyieldFloatKobo)}</span>
        {d.setupPending && <> · <span className="font-bold text-pending">run supabase/vtu.sql once</span></>}
      </p>
      {msg && <p className="mt-2 text-sm font-bold text-accent">{msg}</p>}
      {failingPlans.length > 0 && (
        <div role="alert" className="mt-4 rounded-2xl border border-pending/50 p-4">
          <p className="font-extrabold text-pending">⚠️ Plan type may be unreliable</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {failingPlans.map((p: any) => `${p.providerLabel} ${p.name}`).join(", ")} —
            the last 2 transactions refunded or failed to deliver. Don&apos;t keep retrying
            the same type: tap <span className="font-bold text-cream">Fetch ClubKonnect codes</span> below
            and Apply to switch to a different plan type (for MTN, CG/Gifting/Direct instead of SME).
          </p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {(["data", "airtime", "electricity", "cable", "exam"] as const).map(k => (
          <button key={k} disabled={k === "exam"}
            title={k === "exam" ? "Exam PINs stay off until the provider endpoints are verified" : undefined}
            onClick={() => post({ kind: "settings", settings: { ...s, [k]: !s[k] } })}
            className={`min-h-11 rounded-full border px-4 text-sm font-bold capitalize disabled:opacity-50 ${s[k] ? "border-success/40 text-success" : "border-line text-muted"}`}>
            {k}: {s[k] ? "on" : "off"}{k === "exam" ? " (locked)" : ""}
          </button>
        ))}
        <p className="w-full text-xs text-muted">Electricity and cable are off until tested — tap to re-enable when ready. Exam PINs stay locked off.</p>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-bold text-cream">Airtime markup %
          <input className="input mt-1" type="text" inputMode="decimal" defaultValue={s.airtimeMarkupPercent}
            onBlur={e => post({ kind: "settings", settings: { ...s, airtimeMarkupPercent: Number(e.target.value) || 0 } })} /></label>
        <label className="text-sm font-bold text-cream">Electricity fee ₦
          <input className="input mt-1" type="text" inputMode="numeric" defaultValue={s.electricityFeeKobo / 100}
            onBlur={e => post({ kind: "settings", settings: { ...s, electricityFeeKobo: (Number(e.target.value) || 0) * 100 } })} /></label>
      </div>
      <div className="mt-6 rounded-2xl border border-line p-4">
        <h3 className="font-extrabold text-cream">Real ClubKonnect plan codes</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Data and cable need ClubKonnect&apos;s own codes before they can sell. Fetch them here —
          the best match is pre-selected for every plan. MTN plans prefer CG/Gifting/Direct monthly
          types because MTN SME failed twice; SME is only a flagged fallback. Apply saves the real
          code and true catalogue cost, shows the plan type in the customer name (e.g. MTN 1GB CG ·
          30 days), and sets selling price to cost + ₦100 profit (rounded up to nearest ₦10),
          so prices stay affordable and every sale earns at least ₦100.
        </p>
        <button onClick={fetchCodes} disabled={busy !== ""} className="btn-primary mt-3 min-h-12 w-full disabled:opacity-60 sm:w-auto">
          {busy === "fetch" ? "Fetching codes…" : matches ? "Fetch codes again" : "Fetch ClubKonnect codes"}
        </button>
        {matches && (
          <div className="mt-4 grid gap-3">
            {matches.map((m: any) => (
              <div key={m.planId} className="min-w-0 rounded-xl border border-line p-3">
                <p className="font-bold text-cream">{m.planName}
                  <span className="block text-xs font-semibold capitalize text-muted">
                    {m.service} · current code <span className="font-mono">{m.currentCode || "—"}</span>
                    {m.status === "already" && " · already real ✓ — Apply still fixes cost + price"}
                    {m.status === "exact" && " · exact match found"}
                    {m.status === "choose" && " · pick the right one"}
                    {m.status === "switch" && " · switching away from SME"}
                    {m.status === "none" && " · no match in catalogue"}
                  </span>
                </p>
                {m.note && <p className={`mt-1 text-sm font-bold ${m.unreliable ? "text-pending" : "text-accent"}`}>{m.note}</p>}
                {m.candidates.length > 0 && (
                  <select aria-label={`ClubKonnect code for ${m.planName}`} className="input mt-2 w-full"
                    value={selected[m.planId] || ""} onChange={e => setSelected({ ...selected, [m.planId]: e.target.value })}>
                    <option value="">Don&apos;t change this plan</option>
                    {m.candidates.map((c: any) => (
                      <option key={c.code} value={c.code}>
                        {c.type ? `[${c.type}] ` : ""}{c.name} — cost {formatKobo(c.amountKobo)} → sell {formatKobo(c.sellPriceKobo)} (profit {formatKobo(c.profitKobo)}) · code {c.code}
                      </option>
                    ))}
                  </select>
                )}
                {(() => { const c = m.candidates.find((x: any) => x.code === selected[m.planId]);
                  return c ? <p className="money mt-2 text-sm font-bold text-success">
                    Will save as {c.planName}: cost {formatKobo(c.amountKobo)} → sell {formatKobo(c.sellPriceKobo)} · profit {formatKobo(c.profitKobo)}
                  </p> : null; })()}
              </div>
            ))}
            <button onClick={applyCodes} disabled={busy !== ""} className="btn-primary min-h-12 w-full disabled:opacity-60 sm:w-auto">
              {busy === "apply" ? "Saving codes + prices…" : "Apply codes + set prices (cost + ₦100)"}
            </button>
          </div>
        )}
      </div>
      <div className="mt-6 rounded-2xl border border-line p-4">
        <h3 className="font-extrabold text-cream">MTN data via Vtyield</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          ClubKonnect MTN SME failed twice and has no CG type, so MTN data routes through
          Vtyield instead. Fetch their real MTN plans — CG 30-day types are pre-selected —
          check cost → sell → profit, then Apply. Other networks stay on ClubKonnect.
        </p>
        <button onClick={fetchVtyield} disabled={busy !== ""} className="btn-primary mt-3 min-h-12 w-full disabled:opacity-60 sm:w-auto">
          {busy === "vy-fetch" ? "Fetching Vtyield plans…" : vyMatches ? "Fetch Vtyield plans again" : "Fetch Vtyield MTN plans"}
        </button>
        {vyMatches && (
          <div className="mt-4 grid gap-3">
            {vyMatches.map((m: any) => (
              <div key={m.planId} className="min-w-0 rounded-xl border border-line p-3">
                <p className="font-bold text-cream">{m.planName}
                  <span className="block text-xs font-semibold text-muted">
                    current code <span className="font-mono">{m.currentCode || "—"}</span>
                    {m.status === "already" && " · already on Vtyield ✓ — Apply still fixes cost + price"}
                    {m.status === "none" && " · no match in Vtyield catalogue"}
                  </span>
                </p>
                {m.note && <p className="mt-1 text-sm font-bold text-pending">{m.note}</p>}
                {m.candidates.length > 0 && (
                  <select aria-label={`Vtyield plan for ${m.planName}`} className="input mt-2 w-full"
                    value={vySelected[m.planId] || ""} onChange={e => setVySelected({ ...vySelected, [m.planId]: e.target.value })}>
                    <option value="">Don&apos;t change this plan</option>
                    {m.candidates.map((c: any) => (
                      <option key={c.code} value={c.code}>
                        {c.type ? `[${c.type}] ` : ""}{c.name} — cost {formatKobo(c.amountKobo)} → sell {formatKobo(c.sellPriceKobo)} (profit {formatKobo(c.profitKobo)})
                      </option>
                    ))}
                  </select>
                )}
                {(() => { const c = m.candidates.find((x: any) => x.code === vySelected[m.planId]);
                  return c ? <p className="money mt-2 text-sm font-bold text-success">
                    Will save as {c.planName} via Vtyield: cost {formatKobo(c.amountKobo)} → sell {formatKobo(c.sellPriceKobo)} · profit {formatKobo(c.profitKobo)}
                  </p> : null; })()}
              </div>
            ))}
            <button onClick={applyVtyield} disabled={busy !== ""} className="btn-primary min-h-12 w-full disabled:opacity-60 sm:w-auto">
              {busy === "vy-apply" ? "Saving Vtyield plans…" : "Apply Vtyield MTN plans (cost + ₦100)"}
            </button>
          </div>
        )}
      </div>
      <h3 className="mt-6 font-extrabold text-cream">Plans &amp; prices</h3>
      <div className="mt-3 grid min-w-0 gap-3">
        {d.plans.map((p: any) => (
          <div key={p.id} className="min-w-0 rounded-xl border border-line p-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 font-bold text-cream">{p.providerLabel} {p.name}
                <span className="block text-xs capitalize text-muted">{p.service}</span></p>
              <span className={`money text-sm font-extrabold ${p.priceKobo - p.costKobo >= 10000 ? "text-success" : "text-pending"}`}>
                Profit {formatKobo(p.priceKobo - p.costKobo)}</span>
              <button onClick={() => post({ kind: "plan", plan: { ...p, active: !p.active } })}
                className={`min-h-10 shrink-0 rounded-full border px-3 text-xs font-extrabold ${p.active ? "border-success/40 text-success" : "border-line text-muted"}`}>{p.active ? "On" : "Off"}</button>
            </div>
            {failingPlans.some((f: any) => f.id === p.id) && (
              <p className="mt-2 text-sm font-bold text-pending">
                ⚠️ Last 2 transactions refunded/failed — switch this plan&apos;s type via Fetch codes above.
              </p>
            )}
            <div className="mt-3 grid min-w-0 grid-cols-2 gap-2">
              <label className="col-span-2 min-w-0 text-xs font-bold text-muted">Provider code
                <input className="input mt-1 w-full min-w-0 font-mono text-sm" defaultValue={p.providerCode}
                  onBlur={e => e.target.value !== p.providerCode && post({ kind: "plan", plan: { ...p, providerCode: e.target.value } })} /></label>
              <label className="min-w-0 text-xs font-bold text-muted">Cost ₦
                <input className="input mt-1 w-full min-w-0" type="text" inputMode="numeric" defaultValue={p.costKobo / 100}
                  onBlur={e => post({ kind: "plan", plan: { ...p, costKobo: (Number(e.target.value) || 0) * 100 } })} /></label>
              <label className="min-w-0 text-xs font-bold text-muted">Sell ₦
                <input className="input mt-1 w-full min-w-0" type="text" inputMode="numeric" defaultValue={p.priceKobo / 100}
                  onBlur={e => post({ kind: "plan", plan: { ...p, priceKobo: (Number(e.target.value) || 0) * 100 } })} /></label>
            </div>
          </div>))}
      </div>
      <form className="mt-4 grid gap-2 sm:grid-cols-4" onSubmit={e => { e.preventDefault();
        post({ kind: "plan", plan: { ...draft, costKobo: (Number(draft.costNgn) || 0) * 100, priceKobo: (Number(draft.priceNgn) || 0) * 100 } }); }}>
        <select className="input" value={draft.service} onChange={e => setDraft({ ...draft, service: e.target.value })}>
          <option value="data">Data</option><option value="cable">Cable</option><option value="exam">Exam PIN</option></select>
        <input className="input" placeholder="Provider e.g. mtn" value={draft.provider} onChange={e => setDraft({ ...draft, provider: e.target.value, providerLabel: e.target.value.toUpperCase() })} />
        <input className="input" placeholder="Plan name e.g. 3GB · 30 days" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <input className="input" placeholder="Provider code" value={draft.providerCode} onChange={e => setDraft({ ...draft, providerCode: e.target.value })} />
        <input className="input" placeholder="Cost ₦" inputMode="numeric" value={draft.costNgn} onChange={e => setDraft({ ...draft, costNgn: e.target.value })} />
        <input className="input" placeholder="Sell ₦" inputMode="numeric" value={draft.priceNgn} onChange={e => setDraft({ ...draft, priceNgn: e.target.value })} />
        <button className="btn-primary min-h-12">Add plan</button>
      </form>
      <h3 className="mt-6 font-extrabold text-cream">Recent VTU transactions</h3>
      {d.transactions.length === 0 ? <p className="mt-2 text-sm text-muted">None yet.</p> : (
        <ul className="mt-2 divide-y divide-line text-sm">{d.transactions.map((t: any) => (
          <li key={t.reference} className="flex flex-wrap gap-x-3 py-2.5">
            <span className="font-bold text-cream">{t.planName}</span><span className="text-muted">{t.recipient} · {t.email}</span>
            <span className="money ml-auto font-bold text-cream">{formatKobo(t.amountKobo)}</span>
            <span className="capitalize text-muted">{t.status.replace(/_/g, " ")}</span>
            <span className="w-full text-xs text-muted">{t.reference} · {new Date(t.createdAt).toLocaleString("en-GB")}{t.message ? ` · ${t.message}` : ""}</span>
            {(t.status === "pending_review" || t.status === "pending") && (
              <button onClick={() => requery(t.reference)} disabled={busy !== ""}
                className="btn-primary min-h-11 w-full disabled:opacity-60 sm:w-auto">
                {busy === `requery:${t.reference}` ? "Checking provider…" : "Requery provider"}
              </button>)}
          </li>))}</ul>)}
    </section>
  );
}
