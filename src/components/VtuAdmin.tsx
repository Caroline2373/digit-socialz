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
  const fetchCodes = async () => {
    setBusy("fetch"); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "catalogue_preview" }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Could not fetch ClubKonnect codes."); return; }
    setMatches(j.matches);
    setSelected(Object.fromEntries(j.matches.filter((m: any) => m.status === "exact").map((m: any) => [m.planId, m.candidates[0].code])));
  };
  const applyCodes = async () => {
    const selections = Object.entries(selected).filter(([, code]) => code).map(([planId, code]) => ({ planId, code }));
    if (!selections.length) { setMsg("Pick a code for at least one plan first."); return; }
    setBusy("apply"); setMsg("");
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "catalogue_apply", selections }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg(j.error || "Applying codes failed."); return; }
    setMsg(`Real ClubKonnect codes saved for ${j.updated.length} plan${j.updated.length === 1 ? "" : "s"}. Prices unchanged.`);
    setMatches(null); setSelected({}); load();
  };
  const load = () => fetch("/api/admin/vtu").then(r => r.json()).then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  const post = async (body: any) => {
    const r = await fetch("/api/admin/vtu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? "Saved." : j.error || "Save failed."); if (r.ok) load();
  };
  if (!d) return <section className="card mt-6 p-5"><h2 className="text-lg font-extrabold text-cream">Data, airtime &amp; bills (VTU)</h2><p className="mt-2 text-sm text-muted">Loading…</p></section>;
  const s = d.settings;
  return (
    <section className="card mt-6 min-w-0 max-w-full p-5 sm:p-6">
      <h2 className="text-lg font-extrabold tracking-tight text-cream">Data, airtime &amp; bills (VTU)</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Provider: {d.providerConfigured ? <span className="font-bold text-success">ClubKonnect connected</span>
          : d.demo ? <span className="font-bold text-pending">demo/mock mode</span>
          : <span className="font-bold text-pending">not connected — add CLUBKONNECT_USER_ID + CLUBKONNECT_API_KEY secrets; purchases stay closed until then</span>}
        {" · "}Float: <span className="money font-bold text-cream">{d.floatKobo == null ? "—" : formatKobo(d.floatKobo)}</span>
        {d.setupPending && <> · <span className="font-bold text-pending">run supabase/vtu.sql once</span></>}
      </p>
      {msg && <p className="mt-2 text-sm font-bold text-accent">{msg}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {(["data", "airtime", "electricity", "cable", "exam"] as const).map(k => (
          <button key={k} onClick={() => post({ kind: "settings", settings: { ...s, [k]: !s[k] } })}
            className={`min-h-11 rounded-full border px-4 text-sm font-bold capitalize ${s[k] ? "border-success/40 text-success" : "border-line text-muted"}`}>
            {k}: {s[k] ? "on" : "off"}
          </button>
        ))}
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
          Data and cable need ClubKonnect&apos;s own codes before they can sell. Fetch them here,
          check each match, then apply — nothing changes until you tap Apply, and your prices stay as set.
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
                    {m.status === "already" && " · already real ✓"}
                    {m.status === "exact" && " · exact match found"}
                    {m.status === "choose" && " · pick the right one"}
                    {m.status === "none" && " · no match in catalogue"}
                  </span>
                </p>
                {m.status !== "already" && m.candidates.length > 0 && (
                  <select aria-label={`ClubKonnect code for ${m.planName}`} className="input mt-2 w-full"
                    value={selected[m.planId] || ""} onChange={e => setSelected({ ...selected, [m.planId]: e.target.value })}>
                    <option value="">Don&apos;t change this plan</option>
                    {m.candidates.map((c: any) => (
                      <option key={c.code} value={c.code}>
                        {c.name} — {formatKobo(c.amountKobo)}{c.type ? ` · ${c.type}` : ""} · code {c.code}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
            <button onClick={applyCodes} disabled={busy !== ""} className="btn-primary min-h-12 w-full disabled:opacity-60 sm:w-auto">
              {busy === "apply" ? "Saving codes…" : "Apply selected codes"}
            </button>
          </div>
        )}
      </div>
      <h3 className="mt-6 font-extrabold text-cream">Plans &amp; prices</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead><tr className="text-[11px] font-extrabold uppercase tracking-wide text-muted"><th className="py-2 pr-2">Plan</th><th className="pr-2">Provider code</th><th className="pr-2">Cost ₦</th><th className="pr-2">Sell ₦</th><th className="pr-2">Margin</th><th>Live</th></tr></thead>
          <tbody>{d.plans.map((p: any) => (
            <tr key={p.id} className="border-t border-line">
              <td className="py-2 pr-2 font-semibold text-cream">{p.providerLabel} {p.name}<span className="block text-xs capitalize text-muted">{p.service}</span></td>
              <td className="pr-2"><input className="input !h-10 font-mono text-sm" defaultValue={p.providerCode}
                onBlur={e => e.target.value !== p.providerCode && post({ kind: "plan", plan: { ...p, providerCode: e.target.value } })} /></td>
              <td className="pr-2"><input className="input !h-10 w-24" type="text" inputMode="numeric" defaultValue={p.costKobo / 100}
                onBlur={e => post({ kind: "plan", plan: { ...p, costKobo: (Number(e.target.value) || 0) * 100 } })} /></td>
              <td className="pr-2"><input className="input !h-10 w-24" type="text" inputMode="numeric" defaultValue={p.priceKobo / 100}
                onBlur={e => post({ kind: "plan", plan: { ...p, priceKobo: (Number(e.target.value) || 0) * 100 } })} /></td>
              <td className="money pr-2 font-bold text-accent">{formatKobo(p.priceKobo - p.costKobo)}</td>
              <td><button onClick={() => post({ kind: "plan", plan: { ...p, active: !p.active } })}
                className={`min-h-10 rounded-full border px-3 text-xs font-extrabold ${p.active ? "border-success/40 text-success" : "border-line text-muted"}`}>{p.active ? "On" : "Off"}</button></td>
            </tr>))}</tbody>
        </table>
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
          </li>))}</ul>)}
    </section>
  );
}
