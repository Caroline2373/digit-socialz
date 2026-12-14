"use client";
import { useState } from "react";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import CopyButton from "@/components/CopyButton";

interface TrackResult {
  id: string; status: string; totalNgn: number; createdAt: string;
  items: { productName: string; variantLabel: string; qty: number }[];
  deliveries: { productName: string; variantLabel: string; secret: string; deliveredAt: string }[];
}

export default function TrackPage() {
  const [orderId, setOrderId] = useState("");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setResult(null);
    const res = await fetch("/api/track", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, email }),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error || "Not found"); else setResult(json);
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-2xl py-12">
      <h1 className="text-center text-3xl font-extrabold">Track your order</h1>
      <p className="mt-2 text-center text-white/60">Delivery goes to your email + this order page. Enter your order ID and the email you paid with to view it again.</p>
      <form onSubmit={lookup} className="card mt-6 space-y-4 p-6">
        <input required className="input" placeholder="Order ID e.g. ORD-8F3K2A" value={orderId} onChange={(e) => setOrderId(e.target.value)} />
        <input required type="email" className="input" placeholder="Email used at checkout" value={email} onChange={(e) => setEmail(e.target.value)} />
        {error && <p className="rounded-xl bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-200">{error}</p>}
        <button disabled={busy} className="btn-primary w-full py-3.5">{busy ? "Searching…" : "Find My Order"}</button>
      </form>

      {result && (
        <div className="card mt-6 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-extrabold">{result.id}</p>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${result.status === "delivered" ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>
              {result.status.replace("_", " ").toUpperCase()}
            </span>
          </div>
          <p className="mt-1 text-sm text-white/55">{new Date(result.createdAt).toLocaleString("en-NG")} · {formatNgn(result.totalNgn)}</p>
          <ul className="mt-3 space-y-1 text-sm text-white/70">
            {result.items.map((i, n) => <li key={n}>• {i.productName} · {i.variantLabel} × {i.qty}</li>)}
          </ul>
          {result.deliveries.map((d, n) => (
            <div key={n} className="mt-4 rounded-2xl border border-emerald-400/30 p-4">
              <div className="flex items-center justify-between">
                <p className="font-bold">{d.productName} · {d.variantLabel}</p>
                <CopyButton text={d.secret} />
              </div>
              <pre className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-black/40 p-4 font-mono text-sm text-emerald-200">{d.secret}</pre>
            </div>
          ))}
          {result.status !== "delivered" && (
            <p className="mt-4 text-sm text-white/60">Not delivered yet. If you've paid, give it a minute, then <a className="font-semibold text-emerald-300" target="_blank" href={whatsappLink(`Hi! My order ${result.id} hasn't been delivered.`)}>message WhatsApp support ({WHATSAPP_DISPLAY})</a>.</p>
          )}
        </div>
      )}
    </div>
  );
}
