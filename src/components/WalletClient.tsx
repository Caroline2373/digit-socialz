"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatKobo, formatNgn } from "@/lib/data";
import BalanceCountUp from "./BalanceCountUp";
import dynamic from "next/dynamic";

// Lazy sheet: only downloaded when first opened.
const BottomSheet = dynamic(() => import("./BottomSheet"), { ssr: false });
import AsyncButton from "./AsyncButton";
import { fetchWithTimeout } from "./fetchWithTimeout";
import TransactionPinPrompt from "./TransactionPinPrompt";
import { useToast } from "./Toast";
import { SkeletonRegion } from "./Skeleton";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  LockIcon,
  PlusIcon,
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
  pending: "status-pill status-pending",
  successful: "status-pill status-success",
  failed: "status-pill status-error",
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
  const [topUpOpen, setTopUpOpen] = useState(false);
  // Mirrors the page banner inside the sheet, where the banner
  // itself sits behind the overlay.
  const [depositError, setDepositError] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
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
    const res = await fetchWithTimeout("/api/wallet", { cache: "no-store" });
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
      const res = await fetchWithTimeout(`/api/wallet?offset=${offset}`, {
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
            verifyPromiseRef.current = fetchWithTimeout("/api/wallet/verify", {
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

  // /account links here as /account/wallet#top-up: open the
  // top-up sheet straight away instead of landing on a dead anchor.
  useEffect(() => {
    if (window.location.hash === "#top-up") setTopUpOpen(true);
  }, []);

  const amountNgn = Number(amount);
  const amountValid =
    Number.isInteger(amountNgn) &&
    amountNgn >= MIN_DEPOSIT &&
    amountNgn <= MAX_DEPOSIT;

  function deposit(e: React.FormEvent) {
    e.preventDefault();
    if (!amountValid) {
      const message = `Enter a whole amount between ${formatNgn(MIN_DEPOSIT)} and ${formatNgn(MAX_DEPOSIT)}.`;
      setBanner({ kind: "error", message }); setDepositError(message); return;
    }
    setPinOpen(true);
  }
  async function doDeposit(pin: string | null) {
    if (!amountValid) {
      const message = `Enter a whole amount between ${formatNgn(MIN_DEPOSIT)} and ${formatNgn(MAX_DEPOSIT)}.`;
      setBanner({ kind: "error", message });
      setDepositError(message);
      return;
    }
    setBusy(true);
    setBanner(null);
    setDepositError("");
    toast.success(`Starting your ${formatNgn(amountNgn)} top-up…`);
    try {
      const res = await fetchWithTimeout("/api/wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountNgn, pin, ...(returnTo ? { returnTo } : {}) }),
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
      const verifyRes = await fetchWithTimeout("/api/wallet/verify", {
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
      setTopUpOpen(false);
      await loadWallet();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.";
      setBanner({ kind: "error", message });
      setDepositError(message);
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
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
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
  // Money in / out is worked out from the successful rows in the
  // history loaded so far — pending and failed rows never count,
  // and older pages join the totals once loaded. The card labels
  // it as loaded-history figures, never as lifetime totals.
  const moneyInKobo = transactions.reduce(
    (sum, t) =>
      t.status === "successful" && t.amountKobo > 0
        ? sum + t.amountKobo
        : sum,
    0,
  );
  const moneyOutKobo = transactions.reduce(
    (sum, t) =>
      t.status === "successful" && t.amountKobo < 0
        ? sum - t.amountKobo
        : sum,
    0,
  );
  const moneyMovedKobo = moneyInKobo + moneyOutKobo;
  const moneyInPct =
    moneyMovedKobo > 0 ? (moneyInKobo / moneyMovedKobo) * 100 : 0;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[.18em] text-accent">
            Digit Socialz wallet
          </p>
          <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-[27px] font-extrabold leading-none tracking-tight text-cream sm:text-[32px]">
            <WalletIcon className="h-7 w-7 shrink-0 text-accent" /> My wallet
          </h1>
          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-muted">
            Add money once and pay for orders from your balance at checkout,
            without entering card details every time. Your delivery still
            arrives instantly by email and on your order page.
          </p>
        </div>
        <Link
          href="/account"
          className="inline-flex min-h-11 items-center text-sm font-bold text-muted transition-colors duration-150 hover:text-accent"
        >
          ← My account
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
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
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
          {/* Balance card follows the active theme (surface + line
              border) in both modes. Solid fill only — no blur. */}
          <section
            id="top-up"
            aria-label="Wallet balance"
            className="mt-6 min-w-0 max-w-full scroll-mt-36 rounded-2xl border border-line bg-surface p-6 text-cream shadow-card sm:p-7 md:scroll-mt-24"
          >
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <p className="flex min-w-0 items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-muted">
                <WalletIcon className="h-4 w-4 text-accent" /> Available
                balance
              </p>
              <span className="inline-flex min-w-0 shrink-0 items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-bold text-muted">
                <ShieldIcon className="h-3.5 w-3.5 text-accent" /> Never
                expires
              </span>
            </div>
            <p className="money mt-3 min-w-0 max-w-full truncate text-[clamp(2rem,10vw,3rem)] font-extrabold leading-none tracking-tight text-cream">
              <BalanceCountUp balanceKobo={balanceKobo} />
            </p>
            <p className="mt-2.5 min-w-0 max-w-full truncate text-sm text-muted">
              {email}
              {wallet?.demo ? " · Demo wallet (resets on restart)" : ""}
            </p>

            {/* Money in / out, from successful rows in the loaded
                history only — labelled as such below the bar. */}
            <div className="mt-6 min-w-0 border-t border-line pt-5">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] font-bold text-cream">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full bg-success"
                  />
                  Money in
                  <span className="money min-w-0 truncate font-extrabold">
                    {formatKobo(moneyInKobo)}
                  </span>
                </p>
                <p className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] font-bold text-cream">
                  Money out
                  <span className="money min-w-0 truncate font-extrabold">
                    {formatKobo(moneyOutKobo)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent"
                  />
                </p>
              </div>
              <div
                role="img"
                aria-label={
                  moneyMovedKobo > 0
                    ? `Money in ${formatKobo(moneyInKobo)}, money out ${formatKobo(moneyOutKobo)}, from successful transactions in the loaded history`
                    : "No successful money movement in the loaded history yet"
                }
                className="mt-2.5 flex h-2.5 w-full min-w-0 max-w-full overflow-hidden rounded-full bg-tile"
              >
                {moneyMovedKobo > 0 ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-full bg-success"
                      style={{ width: `${moneyInPct}%` }}
                    />
                    <span
                      aria-hidden="true"
                      className="h-full bg-accent"
                      style={{ width: `${100 - moneyInPct}%` }}
                    />
                  </>
                ) : null}
              </div>
              <p className="mt-2 min-w-0 text-xs leading-relaxed text-muted">
                {moneyMovedKobo > 0
                  ? `Successful transactions in the history loaded below${wallet?.hasMore ? " — load older activity to include more" : ""}. Pending and failed rows are not counted.`
                  : "No successful money movement in the history loaded below yet. Pending and failed rows are not counted."}
              </p>
            </div>

            <div className="mt-6 flex min-w-0 flex-wrap gap-2.5">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setDepositError("");
                  setTopUpOpen(true);
                }}
                className="btn-primary min-h-[52px] min-w-0 flex-1 basis-40 px-6 py-3.5 text-[15px] text-on-accent sm:flex-none sm:min-w-48"
              >
                <PlusIcon className="h-5 w-5" /> Add money
              </button>
              {returnTo && returnTo !== "/account/wallet" ? (
                <Link
                  href={returnTo}
                  className="inline-flex min-h-[52px] min-w-0 flex-1 basis-40 items-center justify-center gap-2 rounded-full border border-line bg-raised px-6 py-3.5 text-center text-[15px] font-bold text-cream transition-colors duration-150 hover:border-accent hover:text-accent sm:flex-none"
                >
                  {returnTo === "/checkout" ? "Back to checkout" : "Continue"}
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  href="/shop"
                  className="inline-flex min-h-[52px] min-w-0 flex-1 basis-40 items-center justify-center gap-2 rounded-full border border-line bg-raised px-6 py-3.5 text-center text-[15px] font-bold text-cream transition-colors duration-150 hover:border-accent hover:text-accent sm:flex-none"
                >
                  <BoltIcon className="h-4 w-4" /> Order now
                </Link>
              )}
            </div>
          </section>
        </>
      )}

      {/* History */}
      <section id="history" className="mt-8 scroll-mt-32" aria-labelledby="wallet-history-title">
        <h2
          id="wallet-history-title"
          className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-cream"
        >
          <ReceiptIcon className="h-5 w-5 text-accent" /> Wallet history
        </h2>
        {transactions.length === 0 ? (
          <div className="card mt-4 px-6 py-12 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
              <WalletIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 font-extrabold text-cream">
              No wallet activity yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
              {setupPending
                ? "Once the wallet is ready, your deposits and order payments will appear here."
                : "Add money above and your deposits, order payments and refunds will appear here."}
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {transactions.map((txn, i) => {
              const credit = txn.amountKobo > 0;
              const row = (
                <>
                  <span
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl border ${
                      credit
                        ? "border-success/30 bg-success/10 text-success"
                        : "border-line bg-tile text-muted"
                    }`}
                  >
                    <WalletIcon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words font-extrabold tracking-tight text-cream">
                        {txn.description || TYPE_LABEL[txn.type]}
                      </span>
                      <span
                        className={`shrink-0 ${STATUS_CLASS[txn.status]}`}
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
                    className={`money min-w-0 max-w-[45%] shrink-0 truncate text-right font-extrabold ${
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
                      <span className="money block truncate text-[11px] font-semibold text-muted no-underline">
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
                      className="card flex min-w-0 max-w-full items-center gap-3.5 p-4 hover:border-accent/50 sm:p-5"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="card flex min-w-0 max-w-full items-center gap-3.5 p-4 sm:p-5">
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
      {/* Top-up bottom sheet: quick chips + custom amount, then
          Paystack. The deposit/verify flow is unchanged — this
          form posts to /api/wallet/deposit and follows the
          authorization URL (or verifies immediately in demo). */}
      <BottomSheet
        open={topUpOpen && Boolean(wallet) && !setupPending}
        onClose={() => setTopUpOpen(false)}
        title="Add money"
      >
        <p className="-mt-1 text-[13px] leading-relaxed text-muted">
          Pay securely with Paystack by card or bank transfer. Your balance
          updates automatically once the payment is confirmed.
        </p>
        <TransactionPinPrompt open={pinOpen} title={`Top up ${formatNgn(amountNgn || 0)}`}
          onClose={() => setPinOpen(false)} onPin={(pin) => { setPinOpen(false); doDeposit(pin); }} />
        <form onSubmit={deposit} className="mt-5">
          <div
            className="grid grid-cols-3 gap-2"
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
                  onClick={() => {
                    setAmount(String(quick));
                    setDepositError("");
                  }}
                  className={`chip money min-h-12 min-w-0 px-1 text-[15px] ${selected ? "chip-active" : ""}`}
                >
                  {formatNgn(quick)}
                </button>
              );
            })}
          </div>
          <div className="mt-4">
            <label className="label" htmlFor="wallet-amount">
              Amount (₦)
            </label>
            <input
              id="wallet-amount"
              className="input money mt-1.5 bg-tile text-[16px]"
              type="text"
              pattern="[0-9]*"
              inputMode="numeric"
              min={MIN_DEPOSIT}
              max={MAX_DEPOSIT}
              step={1}
              required
              placeholder={`e.g. 5000 (min ${formatNgn(MIN_DEPOSIT)})`}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7));
                setDepositError("");
              }}
              aria-describedby="wallet-amount-note"
            />
            <p id="wallet-amount-note" className="mt-1.5 text-xs text-muted">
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
          {depositError ? (
            <p
              role="alert"
              className="mt-4 rounded-2xl border border-error/30 bg-error/10 px-4 py-3 text-sm font-semibold leading-relaxed text-error"
            >
              {depositError}
            </p>
          ) : null}
          <AsyncButton
            busy={busy}
            busyLabel="Processing…"
            disabled={!amountValid}
            className="btn-primary mt-5 min-h-[52px] w-full py-3.5 text-[15px]"
          >
            <LockIcon className="h-4 w-4" />
            {amountValid
              ? `Add ${formatNgn(amountNgn)} with Paystack`
              : "Add money with Paystack"}
          </AsyncButton>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs leading-relaxed text-muted">
            <ShieldIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
            Wallet money can only be spent in this store and never expires.
          </p>
        </form>
      </BottomSheet>
    </div>
  );
}
