"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo, formatNgn } from "@/lib/data";
import BalanceCountUp from "./BalanceCountUp";
import BottomSheet from "./BottomSheet";
import AsyncButton from "./AsyncButton";
import { useToast } from "./Toast";
import { SkeletonRegion } from "./Skeleton";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  LockIcon,
  ReceiptIcon,
  ShieldIcon,
  WalletIcon,
} from "./icons";

/**
 * Wallet page client: one-shot count-up balance, Paystack top-up (quick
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
  pending: "badge status-pending border border-pending/30 bg-pending/10 text-pending",
  successful: "badge status-success border border-success/30 bg-success/10 text-success",
  failed: "badge status-error border border-error/30 bg-error/10 text-error",
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(new Date(iso));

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
      ? {
          kind: "success",
          message: "Deposit successful — your wallet balance has been updated.",
        }
      : null,
  );
  const [amount, setAmount] = useState("");
  const [amountSheetOpen, setAmountSheetOpen] = useState(false);
  const toast = useToast();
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
      const res = await fetch(`/api/wallet?offset=${offset}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as WalletData & {
        error?: string;
      };
      if (!res.ok)
        throw new Error(json.error || "Could not load older activity.");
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
        message:
          e instanceof Error ? e.message : "Could not load older activity.",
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
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reference: initialReference }),
            }).then(async (res) => ({
              ok: res.ok,
              json: await res.json().catch(() => ({})),
            }));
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
              message:
                "Your deposit is still being confirmed. Your balance will update shortly — refresh in a moment.",
            });
          } else if (json.status === "failed") {
            setBanner({
              kind: "error",
              message:
                "That deposit did not go through, so nothing was added. You can try again below.",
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
        if (live)
          setLoadError(
            e instanceof Error ? e.message : "Could not load your wallet.",
          );
      } finally {
        if (live) {
          setLoading(false);
          setVerifying(false);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [initialReference, loadWallet]);

  const amountNgn = Number(amount);
  const amountValid =
    Number.isInteger(amountNgn) &&
    amountNgn >= MIN_DEPOSIT &&
    amountNgn <= MAX_DEPOSIT;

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
    toast.success(`Starting your ${formatNgn(amountNgn)} top-up…`);
    try {
      const res = await fetch("/api/wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: json.reference }),
      });
      const verify = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || verify.status !== "successful")
        throw new Error(verify.error || "Deposit verification failed.");
      setBanner({
        kind: "success",
        message: `Deposit successful — ${formatNgn(amountNgn)} added to your wallet.`,
      });
      toast.success(`Deposit successful — ${formatNgn(amountNgn)} added.`);
      setAmount("");
      await loadWallet();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.";
      setBanner({ kind: "error", message });
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <SkeletonRegion label="Loading your wallet">
        <div aria-hidden="true" className="skeleton h-9 w-44" />
        <div aria-hidden="true" className="skeleton mt-6 h-44 rounded-xl" />
        <div aria-hidden="true" className="skeleton mt-4 h-64 rounded-xl" />
      </SkeletonRegion>
    );
  }

  if (loadError && !wallet) {
    return (
      <div className="card p-6 text-center sm:p-8">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
          <WalletIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-cream">
          My wallet
        </h1>
        <p
          role="alert"
          className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted"
        >
          {loadError}
        </p>
        <button
          type="button"
          className="btn-primary mt-5 px-6 py-3"
          onClick={() => {
            setLoading(true);
            setLoadError("");
            loadWallet()
              .catch((e) =>
                setLoadError(
                  e instanceof Error
                    ? e.message
                    : "Could not load your wallet.",
                ),
              )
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
          <h1 className="flex items-center gap-2 text-[28px] font-extrabold tracking-tight text-cream sm:text-4xl">
            <WalletIcon className="h-7 w-7 text-accent" /> My wallet
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
            Top up once, then pay for orders in one tap at checkout — delivery
            is still instant to your email and order page.
          </p>
        </div>
        <Link
          href="/account"
          className="text-sm font-bold text-muted hover:text-accent"
        >
          ← My purchases
        </Link>
      </div>

      {banner && (
        <p
          role={banner.kind === "error" ? "alert" : "status"}
          className={`mt-5 flex items-start gap-2.5 rounded-2xl px-4 py-3.5 text-sm font-semibold border ${
            banner.kind === "success"
              ? "border border-success/30 bg-success/10 text-cream"
              : banner.kind === "pending"
                ? "border border-pending/30 bg-pending/10 text-pending"
                : "border border-error/30 bg-error/10 text-error"
          }`}
        >
          {banner.kind === "success" ? (
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <ClockIcon className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          {banner.message}
        </p>
      )}

      {verifying && (
        <p
          role="status"
          className="mt-5 rounded-2xl border border-line bg-surface px-4 py-3.5 text-sm font-semibold text-cream/85"
        >
          Confirming your deposit…
        </p>
      )}

      {setupPending ? (
        <section className="card mt-6 p-6 text-center sm:p-8">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
            <WalletIcon className="h-7 w-7" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold tracking-tight text-cream">
            Wallet is being set up
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            We are putting the finishing touches on wallet payments. You can
            still order as normal and pay securely with Paystack — check back
            here shortly to top up.
          </p>
          <Link href="/shop" className="btn-primary mt-6 px-6 py-3">
            Browse products <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </section>
      ) : (
        <>
          {/* Balance */}
          <section className="mt-6 rounded-2xl border border-line bg-raised p-6 sm:p-7">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-accent">
                <WalletIcon className="h-4 w-4" /> Wallet balance
              </p>
              <p className="money mt-2 text-[40px] font-extrabold leading-none tracking-tight text-cream sm:text-5xl">
                <BalanceCountUp balanceKobo={balanceKobo} />
              </p>
              <p className="mt-2.5 truncate text-sm text-muted">
                {email}
                {wallet?.demo ? " · Demo wallet (resets on restart)" : ""}
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {returnTo && returnTo !== "/account/wallet" ? (
                  <Link href={returnTo} className="btn-primary px-5 py-3">
                    {returnTo === "/checkout" ? "Back to checkout" : "Continue"}
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : null}
                <Link
                  href="/shop"
                  className={
                    returnTo && returnTo !== "/account/wallet"
                      ? "btn-ghost px-5 py-3"
                      : "btn-primary px-5 py-3"
                  }
                >
                  <BoltIcon className="h-4 w-4" /> Order now
                </Link>
              </div>
            </div>
          </section>

          {/* Deposit */}
          <section
            id="top-up"
            className="card mt-4 scroll-mt-36 p-5 sm:p-6 md:scroll-mt-24"
            aria-labelledby="wallet-deposit-title"
          >
            <h2
              id="wallet-deposit-title"
              className="text-lg font-extrabold tracking-tight text-cream"
            >
              Top up your wallet
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">
              Pay securely with Paystack (card or bank transfer). Your balance
              updates automatically once the payment is confirmed.
            </p>
            <form onSubmit={deposit} className="mt-5">
              <div
                className="grid grid-cols-3 gap-2 sm:grid-cols-5"
                role="group"
                aria-label="Quick top-up amounts"
              >
                {QUICK_AMOUNTS.map((quick) => {
                  const selected = amountNgn === quick;
                  return (
                    <button
                      key={quick}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAmount(String(quick))}
                      className={`chip money min-h-11 px-2 ${selected ? "chip-active" : ""}`}
                    >
                      {formatNgn(quick)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn-ghost mt-3 w-full sm:hidden"
                aria-haspopup="dialog"
                onClick={() => setAmountSheetOpen(true)}
              >
                Choose a quick amount
              </button>
              <div className="mt-4">
                <label className="label" htmlFor="wallet-amount">
                  Amount (₦)
                </label>
                <input
                  id="wallet-amount"
                  className="input money mt-1.5 text-[16px]"
                  type="text"
                  pattern="[0-9]*"
                  inputMode="numeric"
                  min={MIN_DEPOSIT}
                  max={MAX_DEPOSIT}
                  step={1}
                  required
                  placeholder={`e.g. 5000 (min ${formatNgn(MIN_DEPOSIT)})`}
                  value={amount}
                  onChange={(e) =>
                    setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7))
                  }
                  aria-describedby="wallet-amount-note"
                />
                <p
                  id="wallet-amount-note"
                  className="mt-1.5 text-xs text-muted"
                >
                  Whole naira, {formatNgn(MIN_DEPOSIT)}–{formatNgn(MAX_DEPOSIT)}{" "}
                  per top-up.
                  {amountValid ? (
                    <>
                      {" "}
                      New balance after top-up:{" "}
                      <b className="money font-bold text-cream">
                        {formatKobo(balanceKobo + amountNgn * 100)}
                      </b>
                    </>
                  ) : null}
                </p>
              </div>
              <AsyncButton
                busy={busy}
                busyLabel="Processing…"
                disabled={!amountValid}
                className="btn-primary mt-5 w-full py-3.5 text-[15px]"
              >
                <LockIcon className="h-4 w-4" />
                {amountValid
                  ? `Top up ${formatNgn(amountNgn)} with Paystack`
                  : "Top up with Paystack"}
              </AsyncButton>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs leading-relaxed text-muted">
                <ShieldIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                Wallet money can only be spent in this store and never expires.
              </p>
            </form>
          </section>
        </>
      )}

      {/* History */}
      <section className="mt-8" aria-labelledby="wallet-history-title">
        <h2
          id="wallet-history-title"
          className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight text-cream"
        >
          <ReceiptIcon className="h-5 w-5 text-accent" /> Wallet history
        </h2>
        {transactions.length === 0 ? (
          <div className="card mt-4 px-6 py-12 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
              <WalletIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 font-extrabold text-cream">
              No wallet activity yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
              {setupPending
                ? "Once the wallet is ready, your deposits and order payments will appear here."
                : "Top up above and your deposits, order payments and refunds will appear here."}
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {transactions.map((txn, i) => {
              const credit = txn.amountKobo > 0;
              const row = (
                <>
                  <span
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl border ${
                      credit
                        ? "border-success/30 bg-success/10 text-success"
                        : "border-line bg-raised text-muted"
                    }`}
                  >
                    <WalletIcon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold tracking-tight text-cream">
                        {txn.description || TYPE_LABEL[txn.type]}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${STATUS_CLASS[txn.status]}`}
                      >
                        {STATUS_LABEL[txn.status]}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {TYPE_LABEL[txn.type]}
                      {txn.orderCode ? ` · ${txn.orderCode}` : ""} ·{" "}
                      {formatDate(txn.createdAt)}
                    </span>
                  </span>
                  <span
                    className={`money shrink-0 text-right font-extrabold ${
                      txn.status === "failed"
                        ? "text-muted line-through"
                        : credit
                          ? "text-success"
                          : "text-cream"
                    }`}
                  >
                    {credit ? "+" : "−"}
                    {formatKobo(Math.abs(txn.amountKobo))}
                    {txn.balanceAfterKobo !== null &&
                    txn.status === "successful" ? (
                      <span className="money block text-[11px] font-semibold text-muted no-underline">
                        Balance {formatKobo(txn.balanceAfterKobo)}
                      </span>
                    ) : null}
                  </span>
                  {txn.orderCode ? (
                    <ChevronRightIcon className="h-5 w-5 shrink-0 text-faint" />
                  ) : null}
                </>
              );
              return (
                <li
                  key={txn.id}
                  className={i < 8 ? "stagger-item" : undefined}
                  style={
                    i < 8
                      ? ({ "--stagger-delay": `${i * 30}ms` } as React.CSSProperties)
                      : undefined
                  }
                >
                  {txn.orderCode ? (
                    <Link
                      href={`/account/orders/${encodeURIComponent(txn.orderCode)}`}
                      className="card flex items-center gap-3.5 p-4 hover:border-accent/50 sm:p-5"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="card flex items-center gap-3.5 p-4 sm:p-5">
                      {row}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {wallet?.hasMore && transactions.length > 0 ? (
          <div className="mt-5 text-center">
            <AsyncButton
              type="button"
              onClick={loadMore}
              busy={loadingMore}
              busyLabel="Loading…"
              className="btn-ghost px-6 py-3 disabled:bg-raised disabled:text-faint"
            >
              Load older activity
            </AsyncButton>
          </div>
        ) : null}
      </section>
      <BottomSheet
        open={amountSheetOpen}
        onClose={() => setAmountSheetOpen(false)}
        title="Choose top-up amount"
      >
        <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Quick top-up amounts">
          {QUICK_AMOUNTS.map((quick) => (
            <button
              key={quick}
              type="button"
              aria-pressed={amountNgn === quick}
              onClick={() => {
                setAmount(String(quick));
                setAmountSheetOpen(false);
                document
                  .getElementById("top-up")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={`chip money min-h-12 px-3 text-base ${amountNgn === quick ? "chip-active" : ""}`}
            >
              {formatNgn(quick)}
            </button>
          ))}
        </div>
        <p className="mt-3 text-center text-[13px] text-muted">
          Or enter any whole amount from {formatNgn(MIN_DEPOSIT)} to{" "}
          {formatNgn(MAX_DEPOSIT)} in the form.
        </p>
      </BottomSheet>
    </div>
  );
}
