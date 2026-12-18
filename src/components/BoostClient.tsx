"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo } from "@/lib/data";
import { fetchWithTimeout } from "./fetchWithTimeout";

const PLATFORMS = [
  { id: "instagram", label: "Instagram" }, { id: "tiktok", label: "TikTok" },
  { id: "youtube", label: "YouTube" }, { id: "x", label: "X" },
  { id: "facebook", label: "Facebook" }, { id: "telegram", label: "Telegram" },
];
export default function BoostClient() {
  const [d, setD] = useState<any>(null);
  const [platform, setPlatform] = useState("instagram");
  const [serviceId, setServiceId] = useState("");
  const [link, setLink] = useState("");
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const idem = useRef("");
  const load = () => fetchWithTimeout("/api/smm", { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => setErr("Could not load Boost."));
  useEffect(() => { load(); }, []);
  const services = useMemo(() => (d?.services ?? []).filter((s: any) => s.platform === platform), [d, platform]);
  const svc = services.find((s: any) => s.id === serviceId) ?? services[0];
  const quantity = Math.floor(Number(qty)) || 0;
  const priceKobo = svc && quantity ? Math.max(1000, Math.ceil(((svc.pricePer1000Kobo / 1000) * quantity) / 1000) * 1000) : 0;
  const balance = d?.balanceKobo ?? 0;

  async function act(body: any) {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await fetchWithTimeout("/api/smm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && !j.order) { setErr(j.error || "Something went wrong."); return; }
      setMsg(j.order?.message || "Done.");
      idem.current = "";
      await load();
    } catch { setErr("Network problem. Check your orders below before trying again."); }
    finally { setBusy(false); }
  }
  if (!d) return <div className="card mt-5 p-6 text-muted">Loading Boost…</div>;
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
      <p className="mt-2 text-sm text-muted">Wallet balance: <span className="money font-bold text-cream">{formatKobo(balance)}</span></p>
      {err && <p role="alert" className="card mt-4 p-4 text-sm font-semibold text-error">{err}</p>}
      {msg && <p className="card mt-4 p-4 text-sm font-semibold">{msg}</p>}
      <section className="card mt-4 p-5 sm:p-6">
        <h2 className="font-extrabold">1. Choose platform</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLATFORMS.map((p) => (
            <button key={p.id} onClick={() => { setPlatform(p.id); setServiceId(""); }}
              className={platform === p.id ? "btn-primary min-h-11 px-4 text-sm" : "btn-ghost min-h-11 px-4 text-sm"}>{p.label}</button>
          ))}
        </div>
        <h2 className="mt-6 font-extrabold">2. Choose service</h2>
        {services.length === 0 ? <p className="mt-2 text-sm text-muted">No services switched on for this platform yet.</p> : (
          <select aria-label="Service" value={svc?.id ?? ""} onChange={(e) => setServiceId(e.target.value)}
            className="mt-3 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base">
            {services.map((s: any) => (
              <option key={s.id} value={s.id}>{s.name} — {formatKobo(s.pricePer1000Kobo)} per 1,000{s.refill ? " · refill" : ""}</option>
            ))}
          </select>
        )}
        {svc && <p className="mt-2 text-xs text-muted">Minimum {svc.minQty.toLocaleString()} · Maximum {svc.maxQty.toLocaleString()}{svc.refill ? " · Refill included if count drops within the refill period" : " · No refill on this service"}</p>}
        <h2 className="mt-6 font-extrabold">3. Public link and quantity</h2>
        <label className="mt-3 block text-sm font-semibold">Public link or username
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… or @username"
            className="mt-1 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base" autoCapitalize="none" />
        </label>
        <p className="mt-1 text-xs text-muted">Never enter your password. We only need the public link. Make sure the account/post is public.</p>
        <label className="mt-3 block text-sm font-semibold">Quantity
          <input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder={svc ? String(svc.minQty) : ""}
            className="mt-1 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-base" />
        </label>
        {svc && quantity > 0 && (
          <p className="mt-4 text-sm">You are buying <b>{quantity.toLocaleString()} × {svc.name}</b> for <b>{link || "your link"}</b> — <b className="money text-accent">{formatKobo(priceKobo)}</b> from your wallet.</p>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted">Counts can drop when platforms remove inactive accounts. Refill services are refilled free within their refill period; other services carry no refill. Partial or cancelled orders refund the undelivered part to your wallet automatically.</p>
        {priceKobo > balance ? (
          <Link href={`/account/wallet?return=${encodeURIComponent("/boost")}`} className="btn-primary mt-5 flex min-h-12 w-full items-center justify-center">Top up wallet — you need {formatKobo(priceKobo - balance)} more</Link>
        ) : (
          <button disabled={busy || !svc || !link || !quantity || d.adminPreview}
            onClick={() => { if (!idem.current) idem.current = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; act({ serviceId: svc.id, link, quantity, idempotencyKey: idem.current }); }}
            className="btn-primary mt-5 min-h-12 w-full disabled:opacity-50">
            {busy ? "Processing…" : `Pay ${priceKobo ? formatKobo(priceKobo) : ""} from wallet`}
          </button>
        )}
      </section>
      <section className="card mt-5 p-5 sm:p-6">
        <h2 className="font-extrabold">My Boost orders</h2>
        {(d.orders ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">No Boost orders yet.</p> : (
          <div className="mt-3 space-y-4">
            {d.orders.map((o: any) => (
              <div key={o.reference} className="rounded-xl border border-border p-4">
                <p className="font-bold">{o.serviceName}</p>
                <p className="mt-1 break-all text-sm text-muted">{o.link}</p>
                <p className="mt-1 text-sm">{o.quantity.toLocaleString()} · <span className="money">{formatKobo(o.amountKobo)}</span> · <b>{String(o.status).replace(/_/g, " ")}</b>{o.refundedKobo ? ` · refunded ${formatKobo(o.refundedKobo)}` : ""}</p>
                {o.message && <p className="mt-1 text-sm text-muted">{o.message}</p>}
                <p className="mt-1 text-xs text-muted">Ref {o.reference}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button disabled={busy} onClick={() => act({ kind: "refresh", reference: o.reference })} className="btn-ghost min-h-11 px-4 text-sm">Refresh status</button>
                  <button disabled={busy} onClick={() => act({ kind: "refill", reference: o.reference })} className="btn-ghost min-h-11 px-4 text-sm">Request refill</button>
                  <button disabled={busy} onClick={() => act({ kind: "cancel", reference: o.reference })} className="btn-ghost min-h-11 px-4 text-sm">Cancel</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
