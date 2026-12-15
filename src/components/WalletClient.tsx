"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import {
  ArrowRightIcon, BoltIcon, CheckIcon, ChevronRightIcon, ClockIcon,
  LockIcon, ReceiptIcon, ShieldIcon,
} from "./icons";

/**
 * Wallet page client: animated balance, Paystack top-up (quick
 * amounts + custom), and the transaction ledger. All money decisions
 * happen server-side (/api/wallet*); this only displays and submits.
 * Returning from Paystack with ?reference=wdep_… verifies the
 * deposit here and shows the confirmation.
 */

interface WalletTxn {
  id: string;
  type: "deposit" | "payment" | "refund" | "adjustment";
  amountKobo: number;
  amountNgn: number;
  balanceAfterKobo: number | null;
  status: "pending" | "successful" | "failed";
  reference: string;
  orderCode: string | null;
  description: string | null;
  createdAt: string;
}

interface WalletData {
  setupPending: boolean;
  demo: boolean;
  balanceKobo: number;
  balanceNgn: number;
  message?: string;
  transactions: WalletTxn[];
  hasMore?: boolean;
  nextOffset?: number;
}

const QUICK_AMOUNTS = [1000, 2500, 5000, 10000, 20000];
const MIN_DEPOSIT = 100;
const MAX_DEPOSIT = 500_000;

const formatKobo = (kobo: number) => {
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(Math.round(kobo));
  const rem = abs % 100;
  return `${sign}₦${Math.floor(abs / 100).toLocaleString("en-NG")}${
    rem ? `.${String(rem).padStart(2, "0")}` : ""
  }`;
};

const TYPE_LABEL: Record<WalletTxn["type"], string> = {
  deposit: "Wallet deposit",
  payment: "Order payment",
  refund: "Refund to wallet",
  adjustment: "Adjustment",
};

const STATUS_LABEL: Record<WalletTxn["status"], string> = {
  pending: "Pending",
  successful: "Successful",
  failed: "Failed",
};

const STATUS_CLASS: Record<WalletTxn["status"], string> = {
  pending: "bg-amber-400/10 text-amber-300 ring-amber-400/25",
  successful: "bg-flame-500/15 text-flame-300 ring-flame-500/30",
  failed: "bg-red-500/10 text-red-300 ring-red-500/25",
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos",
  }).format(new Date(iso));

function WalletIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="square" strokeLinejoin="miter" className={className} aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
      <path d="M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" />
      <path d="M16.5 14h.01" strokeWidth="2.5" />
    </svg>
  );
}

/** Animated balance count-up; instant when reduced motion is preferred. */
function AnimatedBalance({ balanceKobo }: { balanceKobo: number }) {
  const [displayKobo, setDisplayKobo] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    const to = balanceKobo;
    if (from === to) { setDisplayKobo(to); return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      fromRef.current = to;
      setDisplayKobo(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 700;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = Math.round(from + (to - from) * eased);
      setDisplayKobo(value);
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); fromRef.current = to; };
  }, [balanceKobo]);

  return (
    <span className="tabular-nums" aria-label={`Wallet balance ${formatKobo(balanceKobo)}`}>
      {formatKobo(displayKobo)}
    </span>
  );
}

type Banner = { kind: "success" | "pending" | "error"; message: string } | null;

export default function WalletClient({
  email,
  initialReference,
  depositSuccess,
  returnTo,
}: {
  email: string;
  initialReference?: string;
  depositSuccess?: boolean;
  returnTo?: string;
}) {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [banner, setBanner] = useState<Banner>(
    depositSuccess
      ? { kind: "success", message: "Deposit successful — your wallet balance has been updated." }
      : null
  );
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [verifying, setVerifying] = useState(Boolean(initialReference));
  /* Cache the verify request itself, not a "done" flag: under
     StrictMode double-effects the first run is cleaned up (live =
     false) while its fetch is in flight, and a boolean guard made
     the second run skip verification entirely — no banner, stale
     balance racing the credit. Both runs now await one request
     (verification is idempotent server-side regardless). */
  const verifyPromiseRef = useRef<Promise<any> | null>(null);

  const loadWallet = useCallback(async () => {
    const res = await fetch("/api/wallet", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Could not load your wallet.");
    setWallet(json as WalletData);
    return json as WalletData;
  }, []);

  // Older history pages (50 at a time). Offset paging can repeat a
  // row if a new transaction lands between pages — dedupe by id.
  const loadMore = useCallback(async () => {
    if (!wallet?.hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const offset = wallet.nextOffset ?? wallet.transactions.length;
      const res = await fetch(`/api/wallet?offset=${offset}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as WalletData & { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not load older activity.");
      setWallet((w) => {
        if (!w) return w;
        const seen = new Set(w.transactions.map((t) => t.id));
        return {
          ...w,
          balanceKobo: json.balanceKobo ?? w.balanceKobo,
          balanceNgn: json.balanceNgn ?? w.balanceNgn,
          transactions: [
            ...w.transactions,
            ...(json.transactions ?? []).filter((t) => !seen.has(t.id)),
          ],
          hasMore: json.hasMore ?? false,
          nextOffset: json.nextOffset ?? offset,
        };
      });
    } catch (e) {
      setBanner({
        kind: "error",
        message: e instanceof Error ? e.message : "Could not load older activity.",
      });
    } finally {
      setLoadingMore(false);
    }
  }, [wallet, loadingMore]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (initialReference) {
          if (!verifyPromiseRef.current)
            verifyPromiseRef.current = fetch("/api/wallet/verify", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reference: initialReference }),
            }).then(async (res) => ({ ok: res.ok, json: await res.json().catch(() => ({})) }));
          const { ok, json } = await verifyPromiseRef.current;
          if (!live) return;
          if (ok && json.status === "successful") {
            setBanner({
              kind: "success",
              message: `Deposit successful — ${formatNgn(json.amountNgn)} added to your wallet.`,
            });
          } else if (json.status === "pending") {
            setBanner({
              kind: "pending",
              message: "Your deposit is still being confirmed. Your balance will update shortly — refresh in a moment.",
            });
          } else if (json.status === "failed") {
            setBanner({
              kind: "error",
              message: "That deposit did not go through, so nothing was added. You can try again below.",
            });
          } else if (json.error) {
            setBanner({ kind: "error", message: json.error });
          }
          // Clean the reference out of the URL so a refresh does not
          // re-verify (verification is idempotent regardless).
          const url = new URL(window.location.href);
          url.searchParams.delete("reference");
          window.history.replaceState(null, "", url.toString());
        }
        await loadWallet();
      } catch (e) {
        if (live) setLoadError(e instanceof Error ? e.message : "Could not load your wallet.");
      } finally {
        if (live) { setLoading(false); setVerifying(false); }
      }
    })();
    return () => { live = false; };
  }, [initialReference, loadWallet]);

  const amountNgn = Number(amount);
  const amountValid =
    Number.isInteger(amountNgn) && amountNgn >= MIN_DEPOSIT && amountNgn <= MAX_DEPOSIT;

  async function deposit(e: React.FormEvent) {
    e.preventDefault();
    if (!amountValid) {
      setBanner({
        kind: "error",
        message: `Enter a whole amount between ${formatNgn(MIN_DEPOSIT)} and ${formatNgn(MAX_DEPOSIT)}.`,
      });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wallet/deposit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountNgn, ...(returnTo ? { returnTo } : {}) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.setupPending)
          setWallet((w) => (w ? { ...w, setupPending: true } : w));
        throw new Error(json.error || "Could not start the deposit.");
      }
      if (!json.demo && json.authorizationUrl) {
        window.location.href = json.authorizationUrl; // -> Paystack hosted checkout
        return;
      }
      // DEMO MODE: verify immediately (server credits the demo wallet).
      const verifyRes = await fetch("/api/wallet/verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: json.reference }),
      });
      const verify = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || verify.status !== "successful")
        throw new Error(verify.error || "Deposit verification failed.");
      setBanner({
        kind: "success",
        message: `Deposit successful — ${formatNgn(amountNgn)} added to your wallet.`,
      });
      setAmount("");
      await loadWallet();
    } catch (err) {
      setBanner({
        kind: "error",
        message: err instanceof Error ? err.message : "Something went wrong. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div aria-label="Loading your wallet">
        <div className="skeleton h-9 w-44" />
        <div className="skeleton mt-6 h-44 rounded-xl" />
        <div className="skeleton mt-4 h-64 rounded-xl" />
      </div>
    );
  }

  if (loadError && !wallet) {
    return (
      <div className="card p-6 text-center sm:p-8">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg bg-flame-500/12 text-flame-400 ring-1 ring-inset ring-flame-500/20">
          <WalletIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-white">My wallet</h1>
        <p role="alert" className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
          {loadError}
        </p>
        <button
          type="button"
          className="btn-primary mt-5 px-6 py-3"
          onClick={() => {
            setLoading(true); setLoadError("");
            loadWallet()
              .catch((e) => setLoadError(e instanceof Error ? e.message : "Could not load your wallet."))
              .finally(() => setLoading(false));
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  const setupPending = wallet?.setupPending === true;
  const balanceKobo = wallet?.balanceKobo ?? 0;
  const transactions = wallet?.transactions ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[28px] font-extrabold tracking-tight text-white sm:text-4xl">
            <WalletIcon className="h-7 w-7 text-flame-400" /> My wallet
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-zinc-400">
            Top up once, then pay for orders in one tap at checkout — delivery is still
            instant to your email and order page.
          </p>
        </div>
        <Link href="/account" className="text-sm font-bold text-zinc-400 transition hover:text-flame-300">
          ← My purchases
        </Link>
      </div>

      {banner && (
        <p
          role={banner.kind === "error" ? "alert" : "status"}
          className={`mt-5 flex items-start gap-2.5 rounded-2xl px-4 py-3.5 text-sm font-semibold ring-1 ring-inset ${
            banner.kind === "success"
              ? "bg-flame-500/10 text-flame-200 ring-flame-500/25"
              : banner.kind === "pending"
                ? "bg-amber-400/10 text-amber-200 ring-amber-400/25"
                : "border border-red-500/30 bg-red-500/10 text-red-300 ring-transparent"
          }`}
        >
          {banner.kind === "success"
            ? <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
            : <ClockIcon className="mt-0.5 h-4 w-4 shrink-0" />}
          {banner.message}
        </p>
      )}

      {verifying && (
        <p role="status" className="mt-5 rounded-2xl bg-white/[.04] px-4 py-3.5 text-sm font-semibold text-zinc-300 ring-1 ring-inset ring-white/10">
          Confirming your deposit…
        </p>
      )}

      {setupPending ? (
        <section className="card mt-6 p-6 text-center sm:p-8">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg bg-flame-500/12 text-flame-400 ring-1 ring-inset ring-flame-500/20">
            <WalletIcon className="h-7 w-7" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold tracking-tight text-white">
            Wallet is being set up
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
            We are putting the finishing touches on wallet payments. You can still order
            as normal and pay securely with Paystack — check back here shortly to top up.
          </p>
          <Link href="/shop" className="btn-primary mt-6 px-6 py-3">
            Browse products <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </section>
      ) : (
        <>
          {/* Balance */}
          <section className="relative mt-6 overflow-hidden rounded-xl bg-gradient-to-br from-flame-700 via-flame-500 to-amber-500 p-6 shadow-glow sm:p-7">
            <span aria-hidden className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full" style={{ background: "radial-gradient(closest-side, rgba(255,255,255,.22), transparent)" }} />
            <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-8 h-44 w-44 rounded-full" style={{ background: "radial-gradient(closest-side, rgba(0,0,0,.22), transparent)" }} />
            <div className="relative">
              <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-white/85">
                <WalletIcon className="h-4 w-4" /> Wallet balance
              </p>
              <p className="mt-2 text-[40px] font-black leading-none tracking-tight text-white sm:text-5xl">
                <AnimatedBalance balanceKobo={balanceKobo} />
              </p>
              <p className="mt-2.5 truncate text-sm font-medium text-white/85">
                {email}
                {wallet?.demo ? " · Demo wallet (resets on restart)" : ""}
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {returnTo && returnTo !== "/account/wallet" ? (
                  <Link href={returnTo} className="btn-white px-5 py-3">
                    {returnTo === "/checkout" ? "Back to checkout" : "Continue"}
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : null}
                <Link
                  href="/shop"
                  className={returnTo && returnTo !== "/account/wallet"
                    ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-black/35 px-5 py-3 text-sm font-bold text-white ring-1 ring-inset ring-white/30 transition duration-300 hover:bg-black/50 active:scale-95"
                    : "btn-white px-5 py-3"}
                >
                  <BoltIcon className="h-4 w-4" /> Order now
                </Link>
              </div>
            </div>
          </section>

          {/* Deposit */}
          <section className="card mt-4 p-5 sm:p-6" aria-labelledby="wallet-deposit-title">
            <h2 id="wallet-deposit-title" className="text-lg font-extrabold tracking-tight text-white">
              Top up your wallet
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
              Pay securely with Paystack (card or bank transfer). Your balance updates
              automatically once the payment is confirmed.
            </p>
            <form onSubmit={deposit} className="mt-5">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="group" aria-label="Quick top-up amounts">
                {QUICK_AMOUNTS.map((quick) => {
                  const selected = amountNgn === quick;
                  return (
                    <button
                      key={quick}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAmount(String(quick))}
                      className={`chip min-h-11 px-2 tabular-nums ${selected ? "chip-active" : ""}`}
                    >
                      {formatNgn(quick)}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4">
                <label className="label" htmlFor="wallet-amount">Amount (₦)</label>
                <input
                  id="wallet-amount"
                  className="input mt-1.5 tabular-nums"
                  type="number"
                  inputMode="numeric"
                  min={MIN_DEPOSIT}
                  max={MAX_DEPOSIT}
                  step={1}
                  required
                  placeholder={`e.g. 5000 (min ${formatNgn(MIN_DEPOSIT)})`}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
                  aria-describedby="wallet-amount-note"
                />
                <p id="wallet-amount-note" className="mt-1.5 text-xs text-zinc-400">
                  Whole naira, {formatNgn(MIN_DEPOSIT)}–{formatNgn(MAX_DEPOSIT)} per top-up.
                  {amountValid ? (
                    <> New balance after top-up:{" "}
                      <b className="font-bold text-zinc-200">
                        {formatKobo(balanceKobo + amountNgn * 100)}
                      </b>
                    </>
                  ) : null}
                </p>
              </div>
              <button disabled={busy || !amountValid} className="btn-primary mt-5 w-full py-3.5 text-[15px]">
                <LockIcon className="h-4 w-4" />
                {busy
                  ? "Processing…"
                  : amountValid
                    ? `Top up ${formatNgn(amountNgn)} with Paystack`
                    : "Top up with Paystack"}
              </button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs leading-relaxed text-zinc-500">
                <ShieldIcon className="h-3.5 w-3.5 shrink-0 text-flame-400" />
                Wallet money can only be spent in this store and never expires.
              </p>
            </form>
          </section>
        </>
      )}

      {/* History */}
      <section className="mt-8" aria-labelledby="wallet-history-title">
        <h2 id="wallet-history-title" className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight text-white">
          <ReceiptIcon className="h-5 w-5 text-flame-400" /> Wallet history
        </h2>
        {transactions.length === 0 ? (
          <div className="card mt-4 px-6 py-12 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg bg-flame-500/12 text-flame-400 ring-1 ring-inset ring-flame-500/20">
              <WalletIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 font-extrabold text-white">No wallet activity yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-zinc-500">
              {setupPending
                ? "Once the wallet is ready, your deposits and order payments will appear here."
                : "Top up above and your deposits, order payments and refunds will appear here."}
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {transactions.map((txn) => {
              const credit = txn.amountKobo > 0;
              const row = (
                <>
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ring-1 ring-inset ${
                    credit
                      ? "bg-gradient-to-br from-flame-500 to-amber-400 text-white ring-white/20"
                      : "bg-white/[.04] text-zinc-400 ring-white/[.08]"
                  }`}>
                    <WalletIcon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold tracking-tight text-white">
                        {txn.description || TYPE_LABEL[txn.type]}
                      </span>
                      <span className={`inline-flex rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ring-1 ring-inset ${STATUS_CLASS[txn.status]}`}>
                        {STATUS_LABEL[txn.status]}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[13px] text-zinc-500">
                      {TYPE_LABEL[txn.type]}
                      {txn.orderCode ? ` · ${txn.orderCode}` : ""} · {formatDate(txn.createdAt)}
                    </span>
                  </span>
                  <span className={`shrink-0 text-right font-extrabold tabular-nums ${
                    txn.status === "failed"
                      ? "text-zinc-500 line-through"
                      : credit ? "text-flame-300" : "text-white"
                  }`}>
                    {credit ? "+" : "−"}{formatKobo(Math.abs(txn.amountKobo))}
                    {txn.balanceAfterKobo !== null && txn.status === "successful" ? (
                      <span className="block text-[11px] font-semibold text-zinc-500 no-underline">
                        Balance {formatKobo(txn.balanceAfterKobo)}
                      </span>
                    ) : null}
                  </span>
                  {txn.orderCode ? (
                    <ChevronRightIcon className="h-5 w-5 shrink-0 text-zinc-600" />
                  ) : null}
                </>
              );
              return (
                <li key={txn.id}>
                  {txn.orderCode ? (
                    <Link
                      href={`/account/orders/${encodeURIComponent(txn.orderCode)}`}
                      className="card flex items-center gap-3.5 p-4 transition duration-300 sm:hover:-translate-y-0.5 hover:border-flame-500/40 sm:p-5"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="card flex items-center gap-3.5 p-4 sm:p-5">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {wallet?.hasMore && transactions.length > 0 ? (
          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="btn-ghost px-6 py-3 disabled:opacity-60"
            >
              {loadingMore ? "Loading…" : "Load older activity"}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
