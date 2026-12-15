"use client";
import { useState } from "react";
import Link from "next/link";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import DeliveryBox from "@/components/DeliveryBox";
import { PackageIcon } from "@/components/icons";

interface TrackResult {
  id: string;
  status: string;
  totalNgn: number;
  createdAt: string;
  items: { productName: string; variantLabel: string; qty: number }[];
  deliveries: {
    productName: string;
    variantLabel: string;
    secret: string;
    deliveredAt: string;
  }[];
}

export default function TrackPage() {
  const [orderId, setOrderId] = useState("");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, email }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error || "Not found");
      else setResult(json);
    } catch {
      setError("Something went wrong — please try again.");
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-2xl py-10 sm:py-14">
      <div className="text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg bg-flame-600 text-white">
          <PackageIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white">
          Track your order
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-400 sm:text-base">
          Enter your order ID and the email you paid with to view your delivery
          again. Logged-in customers can also find every order in{" "}
          <Link
            href="/account"
            className="font-extrabold text-flame-400 transition hover:text-flame-300"
          >
            My purchases
          </Link>
          .
        </p>
      </div>

      <form onSubmit={lookup} className="card mt-7 space-y-4 p-5 sm:p-6">
        <div>
          <label className="label" htmlFor="tr-id">
            Order ID
          </label>
          <input
            id="tr-id"
            required
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            aria-describedby="tr-id-help"
            className="input mt-1.5 font-mono"
            placeholder="ORD-XXXXXX"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
          />
          <p id="tr-id-help" className="mt-1.5 text-xs text-zinc-400">
            From your delivery email or order page, e.g. ORD-AB12CD.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="tr-email">
            Account email
          </label>
          <input
            id="tr-email"
            required
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="input mt-1.5"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300"
          >
            <p>{error}</p>
            <p className="mt-2 font-medium text-zinc-300">
              Check the order ID and email match your payment, or find it in{" "}
              <Link
                href="/account"
                className="font-bold text-flame-300 underline underline-offset-4 transition hover:text-flame-200"
              >
                My purchases
              </Link>{" "}
              — still stuck?{" "}
              <a
                href={whatsappLink("Hi Digit Socialz! I can't find my order.")}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-flame-300 underline underline-offset-4 transition hover:text-flame-200"
              >
                WhatsApp support ({WHATSAPP_DISPLAY})
              </a>
            </p>
          </div>
        )}
        <button
          disabled={busy}
          className="btn-primary w-full py-3.5 text-[15px]"
        >
          {busy ? "Searching…" : "Find my order"}
        </button>
      </form>

      {result && (
        <div className="card mt-4 p-5 sm:p-6" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm font-extrabold text-white">
              {result.id}
            </p>
            <span
              className={`rounded-lg px-3 py-1 text-xs font-extrabold capitalize border ${
                result.status === "delivered"
                  ? "bg-flame-500/15 text-flame-300 border-flame-500/30"
                  : "bg-amber-400/10 text-amber-300 border-amber-400/25"
              }`}
            >
              {result.status.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-zinc-500">
            {new Date(result.createdAt).toLocaleString("en-NG")} ·{" "}
            {formatNgn(result.totalNgn)}
          </p>
          <ul className="mt-4 space-y-1.5 border-t border-white/[.07] pt-4 text-sm text-zinc-300">
            {result.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3">
                <span>
                  {i.productName} · {i.variantLabel}
                </span>
                <span className="text-zinc-500">× {i.qty}</span>
              </li>
            ))}
          </ul>
          {result.deliveries.length > 0 && (
            <div className="mt-5 space-y-3">
              {result.deliveries.map((d, n) => (
                <DeliveryBox
                  key={n}
                  title={`${d.productName} · ${d.variantLabel}`}
                  secret={d.secret}
                />
              ))}
            </div>
          )}
          {result.status !== "delivered" && (
            <p className="mt-5 rounded-2xl bg-white/[.03] px-4 py-3 text-sm leading-relaxed text-zinc-400 border border-white/[.07]">
              Not delivered yet. If you have paid, give it a minute, then{" "}
              <a
                className="font-extrabold text-flame-400 transition hover:text-flame-300"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(
                  `Hi! My order ${result.id} hasn't been delivered.`,
                )}
              >
                message WhatsApp support ({WHATSAPP_DISPLAY})
              </a>
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
