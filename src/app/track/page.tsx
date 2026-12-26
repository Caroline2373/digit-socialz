"use client";
import { useState } from "react";
import Link from "next/link";
import { TELEGRAM_SUPPORT_DISPLAY, formatNgn, telegramSupportLink } from "@/lib/data";
import DeliveryBox from "@/components/DeliveryBox";
import ProductLogo from "@/components/ProductLogo";
import AsyncButton from "@/components/AsyncButton";
import { PackageIcon } from "@/components/icons";

interface TrackResult {
  id: string;
  status: string;
  totalNgn: number;
  createdAt: string;
  items: { productName: string; logoUrl?: string | null; variantLabel: string; qty: number }[];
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
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
          <PackageIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-cream">
          Track your order
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted sm:text-base">
          Enter your order ID and the email you paid with to view your delivery
          again. Logged-in customers can also find every order in{" "}
          <Link
            href="/account/purchases"
            className="font-extrabold text-accent hover:text-accent"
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
            placeholder="ORD-XXXXXXXXXX"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
          />
          <p id="tr-id-help" className="mt-1.5 text-xs text-muted">
            From your delivery email or order page, e.g. ORD-AB12CD34EF.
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
            className="rounded-2xl border border-error/30 bg-error/10 px-4 py-3 text-sm font-semibold text-error"
          >
            <p>{error}</p>
            <p className="mt-2 font-medium text-cream/85">
              Check the order ID and email match your payment, or find it in{" "}
              <Link
                href="/account/purchases"
                className="font-bold text-success underline underline-offset-4 hover:text-cream"
              >
                My purchases
              </Link>{" "}
              — still stuck?{" "}
              <a
                href={telegramSupportLink("Hi Digit Socialz! I can't find my order.")}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-success underline underline-offset-4 hover:text-cream"
              >
                Telegram support ({TELEGRAM_SUPPORT_DISPLAY})
              </a>
            </p>
          </div>
        )}
        <AsyncButton
          busy={busy}
          busyLabel="Searching…"
          className="btn-primary w-full py-3.5 text-sm"
        >
          Find my order
        </AsyncButton>
      </form>

      {result && (
        <div className="card mt-4 p-5 sm:p-6" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm font-extrabold text-cream">
              {result.id}
            </p>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold capitalize ${
                result.status === "delivered"
                  ? "badge status-success border border-success/30 bg-success/10 text-success"
                  : "badge status-pending border border-pending/30 bg-pending/10 text-pending"
              }`}
            >
              {result.status.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {new Date(result.createdAt).toLocaleString("en-GB")} ·{" "}
            <span className="money font-bold text-cream">
              {formatNgn(result.totalNgn)}
            </span>
          </p>
          <ul className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm text-cream/85">
            {result.items.map((i, n) => (
              <li key={n} className="flex items-center justify-between gap-3 py-1">
                <span className="flex min-w-0 items-center gap-3">
                  <ProductLogo name={i.productName} logoUrl={i.logoUrl} size="sm" />
                  <span className="min-w-0">
                    {i.productName} · {i.variantLabel}
                  </span>
                </span>
                <span className="money shrink-0 text-muted">× {i.qty}</span>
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
            <p className="mt-5 rounded-2xl bg-base px-4 py-3 text-sm leading-relaxed text-muted border border-line">
              Not delivered yet. If you have paid, give it a minute, then{" "}
              <a
                className="font-extrabold text-accent hover:text-accent"
                target="_blank"
                rel="noreferrer"
                href={telegramSupportLink(
                  `Hi! My order ${result.id} hasn't been delivered.`,
                )}
              >
                message Telegram support ({TELEGRAM_SUPPORT_DISPLAY})
              </a>
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
