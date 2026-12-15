"use client";
import { useState } from "react";
import Link from "next/link";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import DeliveryBox from "@/components/DeliveryBox";
import { PackageIcon } from "@/components/icons";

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
    try {
      const res = await fetch("/api/track", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, email }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error || "Not found"); else setResult(json);
    } catch {
      setError("Something went wrong — please try again.");
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-2xl py-12 sm:py-16">
      <div className="text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
          <PackageIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-3xl font-bold tracking-tight text-zinc-950">Track your order</h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-500 sm:text-base">
          Enter your order ID and the email you paid with to view your delivery again.
          Logged-in customers can also find every order in{" "}
          <Link href="/account" className="font-semibold text-emerald-700">their account</Link>.
        </p>
      </div>

      <form onSubmit={lookup} className="card mt-7 space-y-4 p-5 sm:p-6">
        <div>
          <label className="label" htmlFor="tr-id">Order ID</label>
          <input id="tr-id" required className="input mt-1.5 font-mono" placeholder="ORD-XXXXXX"
                 value={orderId} onChange={(e) => setOrderId(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="tr-email">Email used at checkout</label>
          <input id="tr-email" required type="email" className="input mt-1.5" placeholder="you@example.com"
                 value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>
        )}
        <button disabled={busy} className="btn-accent w-full py-3.5">
          {busy ? "Searching…" : "Find my order"}
        </button>
      </form>

      {result && (
        <div className="card mt-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm font-bold text-zinc-950">{result.id}</p>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
              result.status === "delivered" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
              {result.status.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-zinc-500">
            {new Date(result.createdAt).toLocaleString("en-NG")} · {formatNgn(result.totalNgn)}
          </p>
          <ul className="mt-4 space-y-1.5 border-t border-zinc-100 pt-4 text-sm text-zinc-700">
            {result.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3">
                <span>{i.productName} · {i.variantLabel}</span>
                <span className="text-zinc-500">× {i.qty}</span>
              </li>
            ))}
          </ul>
          {result.deliveries.length > 0 && (
            <div className="mt-5 space-y-3">
              {result.deliveries.map((d, n) => (
                <DeliveryBox key={n} title={`${d.productName} · ${d.variantLabel}`} secret={d.secret} />
              ))}
            </div>
          )}
          {result.status !== "delivered" && (
            <p className="mt-5 rounded-xl bg-zinc-50 px-4 py-3 text-sm leading-relaxed text-zinc-600">
              Not delivered yet. If you have paid, give it a minute, then{" "}
              <a className="font-semibold text-emerald-700" target="_blank" rel="noreferrer"
                 href={whatsappLink(`Hi! My order ${result.id} hasn't been delivered.`)}>
                message WhatsApp support ({WHATSAPP_DISPLAY})
              </a>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
