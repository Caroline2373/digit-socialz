"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";
import ProductLogo from "@/components/ProductLogo";
import AsyncButton from "@/components/AsyncButton";
import { fetchWithTimeout } from "@/components/fetchWithTimeout";
import TransactionPinPrompt from "@/components/TransactionPinPrompt";
import { BagIcon, BoltIcon, LockIcon, ShieldIcon, WalletIcon } from "@/components/icons";

type PaymentMethod = "paystack" | "wallet";
interface WalletState {
  loading: boolean;
  setupPending: boolean;
  balanceNgn: number | null;
}

export default function CheckoutPage() {
  const { lines, clear } = useCart();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", whatsapp: "" });
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [error, setError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("paystack");
  const [wallet, setWallet] = useState<WalletState>({
    loading: true,
    setupPending: false,
    balanceNgn: null,
  });
  const { findVariant, loading } = useCatalog();
  const detailed = lines
    .map((l) => ({ ...l, found: findVariant(l.variantId) }))
    .filter((l) => l.found);
  const total = detailed.reduce(
    (s, l) => s + l.found!.variant.priceNgn * l.qty,
    0,
  );
  const unavailableCount = loading ? 0 : lines.length - detailed.length;

  // Checkout requires sign-in (layout gate); prefill + lock the
  // email to the account so delivery/history always match. One
  // bootstrap call returns account + wallet balance together (was
  // separate /api/auth/me and /api/wallet fetches). If the wallet
  // is still being set up, that option is disabled and Paystack
  // checkout carries on unaffected.
  useEffect(() => {
    let live = true;
    fetchWithTimeout("/api/bootstrap", { cache: "no-store" }, 10_000)
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        if (j?.user?.email) {
          setAccountEmail(j.user.email);
          setForm((f) => ({
            ...f,
            email: f.email || j.user.email,
            name: f.name || j.user.name || "",
          }));
        }
        if (typeof j?.balanceNgn === "number" && !j.walletSetupPending)
          setWallet({ loading: false, setupPending: false, balanceNgn: j.balanceNgn });
        else
          setWallet({ loading: false, setupPending: true, balanceNgn: null });
      })
      .catch(() => {
        if (live)
          setWallet({ loading: false, setupPending: true, balanceNgn: null });
      });
    return () => {
      live = false;
    };
  }, []);

  const walletBalance = wallet.balanceNgn;
  const walletInsufficient =
    paymentMethod === "wallet" &&
    walletBalance !== null &&
    walletBalance < total;
  const walletShortBy =
    walletBalance !== null ? Math.max(0, total - walletBalance) : 0;

  // One idempotency key per checkout submission: kept across a
  // timeout/network retry (server returns the same order, never a
  // second charge), cleared once the server gives a definitive
  // answer so the next checkout is a fresh order.
  const idemKeyRef = useRef("");
  function pay(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPinOpen(true); // PIN confirms wallet AND Paystack payment
  }
  async function doPay(pin: string | null) {
    setBusy(true);
    setError("");
    if (!idemKeyRef.current)
      idemKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `ck_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
    try {
      const orderRes = await fetchWithTimeout("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idemKeyRef.current,
        },
        body: JSON.stringify({
          ...form, items: lines, paymentMethod, expectedTotalNgn: total, pin,
          idempotencyKey: idemKeyRef.current,
        }),
      }, 20_000);
      const order = await orderRes.json();
      idemKeyRef.current = ""; // definitive answer received
      if (!orderRes.ok) {
        // Server is authoritative on balance: refresh what we show.
        if (typeof order.balanceNgn === "number")
          setWallet({
            loading: false,
            setupPending: false,
            balanceNgn: order.balanceNgn,
          });
        if (order.setupPending) {
          setWallet({ loading: false, setupPending: true, balanceNgn: null });
          setPaymentMethod("paystack");
        }
        throw new Error(order.error || "Could not create order");
      }

      if (paymentMethod === "wallet") {
        // Already debited + delivered server-side.
        clear();
        router.push(
          `/order/${order.id}?email=${encodeURIComponent(form.email)}`,
        );
        return;
      }

      const initRes = await fetchWithTimeout("/api/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      }, 20_000);
      const init = await initRes.json();
      if (!initRes.ok) throw new Error(init.error || "Could not start payment");
      if (init.alreadyDelivered) {
        clear();
        router.push(`/order/${order.id}?email=${encodeURIComponent(form.email)}`);
        return;
      }

      if (!init.demo && init.authorizationUrl) {
        window.location.href = init.authorizationUrl; // -> Paystack hosted checkout
        return;
      }
      // DEMO MODE: simulate a successful payment (verification +
      // automated delivery happen on the server).
      const verifyRes = await fetchWithTimeout("/api/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: init.reference }),
      }, 20_000);
      const verify = await verifyRes.json();
      if (!verifyRes.ok)
        throw new Error(verify.error || "Payment verification failed");
      clear();
      router.push(`/order/${order.id}?email=${encodeURIComponent(form.email)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  if (loading && lines.length > 0)
    return (
      <div className="skeleton-enter mx-auto max-w-4xl pt-8" role="status" aria-busy="true" aria-label="Loading checkout">
        <div className="skeleton h-9 w-44" />
        <div className="skeleton mt-6 h-72 rounded-[24px]" />
      </div>
    );
  if (detailed.length === 0)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
          <BagIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-cream">
          Nothing to check out yet
        </h1>
        <p className="mt-2 text-sm text-muted">
          Your bag is empty. Pick a product and plan to get started.
        </p>
        <Link href="/shop" className="btn-primary mt-6 rounded-[14px] px-6 py-3 bg-accent hover:bg-accent-strong active:scale-[.98]">
          Browse products
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-4xl pt-6 sm:pt-8">
      <h1 className="section-title font-display text-[25px] font-bold tracking-tight text-cream sm:text-[32px]">
        Checkout
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
        Pay securely — your account is delivered to your email instantly after
        payment, and shown on your order page.
      </p>

      {unavailableCount > 0 && (
        <p role="status" className="mt-4 rounded-[14px] border border-pending/30 bg-pending/10 px-4 py-3 text-sm font-semibold text-cream">
          {unavailableCount} item{unavailableCount === 1 ? " is" : "s are"} no longer available and {unavailableCount === 1 ? "was" : "were"} removed from your total.
        </p>
      )}
      <ol className="mt-5 flex flex-wrap gap-2" aria-label="Checkout steps">
        {["Review order", "Choose payment", "Confirm"].map((step, i) => (
          <li key={step} className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-bold ${i === 1 ? "border-accent/60 bg-accent/10 text-cream" : "border-line bg-surface text-muted"}`}>
            <span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[11px] font-extrabold text-on-accent">{i + 1}</span>{step}
          </li>
        ))}
      </ol>
      <TransactionPinPrompt open={pinOpen} title={`Pay ${formatNgn(total)}`}
        onClose={() => setPinOpen(false)} onPin={(pin) => { setPinOpen(false); doPay(pin); }} />
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[1fr_360px]">
        <form onSubmit={pay} className="card space-y-5 rounded-[24px] border-line bg-surface p-5 shadow-none sm:p-6">
          <p
            role="status"
            className="rounded-[14px] border border-line bg-raised px-4 py-3 text-sm text-muted"
          >
            {accountEmail ? (
              <>
                Signed in as{" "}
                <b className="font-bold text-cream">{accountEmail}</b> —
                delivery goes to this email and the order appears in My
                purchases.
              </>
            ) : (
              "Loading your account…"
            )}
          </p>
          <div>
            <label className="label text-cream" htmlFor="co-name">
              Full name
            </label>
            <input
              id="co-name"
              required
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              className="input mt-1.5 rounded-[14px] border-line bg-base text-cream shadow-none placeholder:text-muted focus:border-accent focus:shadow-none"
              placeholder="e.g. Adaeze Okafor"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-cream" htmlFor="co-email">
              Email address
            </label>
            <input
              id="co-email"
              required
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              readOnly
              className="input mt-1.5 cursor-not-allowed rounded-[14px] border-line bg-raised text-muted shadow-none placeholder:text-muted focus:border-line focus:shadow-none"
              placeholder="you@example.com"
              value={form.email}
              aria-describedby="co-email-note"
            />
            <p
              id="co-email-note"
              className="mt-1.5 text-xs font-semibold text-success"
            >
              Your delivery is sent to your account email.
            </p>
          </div>
          <div>
            <label className="label text-cream" htmlFor="co-wa">
              WhatsApp number
            </label>
            <input
              id="co-wa"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="done"
              aria-describedby="co-wa-note"
              className="input mt-1.5 rounded-[14px] border-line bg-base text-cream shadow-none placeholder:text-muted focus:border-accent focus:shadow-none"
              placeholder="0803 123 4567"
              value={form.whatsapp}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
            />
            <p id="co-wa-note" className="mt-1.5 text-xs text-muted">
              For support only — delivery goes to your email and order page.
            </p>
          </div>
          <fieldset>
            <legend className="label text-cream">Payment method</legend>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
              <label
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-[14px] border p-4 transition-colors duration-150 active:scale-[.99] ${
                  paymentMethod === "paystack"
                    ? "border-accent bg-raised"
                    : "border-line bg-base hover:border-accent/60"
                }`}
              >
                <input
                  type="radio"
                  name="payment-method"
                  value="paystack"
                  checked={paymentMethod === "paystack"}
                  onChange={() => setPaymentMethod("paystack")}
                  className="mt-1 h-4 w-4 shrink-0 accent-accent"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-display font-bold text-cream">
                    <LockIcon className="h-4 w-4 text-accent" /> Paystack
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">
                    Card or bank transfer
                  </span>
                </span>
              </label>
              <label
                className={`flex min-h-11 items-start gap-3 rounded-[14px] border p-4 transition-colors duration-150 ${
                  wallet.setupPending || wallet.loading
                    ? "cursor-not-allowed border-line bg-base opacity-60"
                    : paymentMethod === "wallet"
                      ? "cursor-pointer border-accent bg-raised active:scale-[.99]"
                      : "cursor-pointer border-line bg-base hover:border-accent/60 active:scale-[.99]"
                }`}
              >
                <input
                  type="radio"
                  name="payment-method"
                  value="wallet"
                  checked={paymentMethod === "wallet"}
                  disabled={wallet.setupPending || wallet.loading}
                  onChange={() => setPaymentMethod("wallet")}
                  className="mt-1 h-4 w-4 shrink-0 accent-accent"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-display font-bold text-cream">
                    <WalletIcon className="h-4 w-4 text-accent" /> Wallet
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">
                    {wallet.loading ? (
                      "Loading balance…"
                    ) : wallet.setupPending ? (
                      "Wallet is being set up — pay with Paystack for now."
                    ) : (
                      <>
                        Balance{" "}
                        <b className="money font-bold text-cream">
                          {formatNgn(walletBalance ?? 0)}
                        </b>{" "}
                        · one-tap payment
                      </>
                    )}
                  </span>
                </span>
              </label>
            </div>
            {paymentMethod === "wallet" &&
              !wallet.setupPending &&
              walletBalance !== null &&
              (walletInsufficient ? (
                <p
                  role="status"
                  className="mt-3 rounded-[14px] border border-pending/40 bg-raised px-4 py-3 text-sm leading-relaxed text-pending"
                >
                  Your wallet balance ({formatNgn(walletBalance)}) is{" "}
                  <b className="font-bold">{formatNgn(walletShortBy)} short</b>{" "}
                  for this order.{" "}
                  <Link
                    href="/account/wallet?return=/checkout"
                    className="font-extrabold text-cream underline underline-offset-2 hover:text-accent-strong"
                  >
                    Top up your wallet
                  </Link>{" "}
                  — your bag will be saved here — or pay with Paystack instead.
                </p>
              ) : (
                <p
                  role="status"
                  className="mt-3 rounded-[14px] border border-success/40 bg-raised px-4 py-3 text-sm leading-relaxed text-muted"
                >
                  {formatNgn(total)} will be taken from your wallet, leaving{" "}
                  <b className="money font-bold text-cream">
                    {formatNgn(walletBalance - total)}
                  </b>
                  . Delivery is instant, as always.
                </p>
              ))}
          </fieldset>
          {error && (
            <p
              role="alert"
              className="rounded-[14px] border border-error/50 bg-raised px-4 py-3 text-sm font-semibold text-error"
            >
              {error}
            </p>
          )}
          <AsyncButton
            busy={busy}
            busyLabel="Processing…"
            disabled={walletInsufficient}
            className="btn-primary money w-full rounded-[14px] py-3.5 text-[15px] bg-accent hover:bg-accent-strong active:scale-[.98] disabled:bg-raised"
          >
            {paymentMethod === "wallet" ? (
              <WalletIcon className="h-4 w-4" />
            ) : (
              <LockIcon className="h-4 w-4" />
            )}
            {paymentMethod === "wallet"
              ? walletInsufficient
                ? `Top up ${formatNgn(walletShortBy)} more to pay from wallet`
                : `Pay ${formatNgn(total)} from wallet`
              : `Pay ${formatNgn(total)} securely`}
          </AsyncButton>
          <p className="text-center text-xs leading-relaxed text-muted">
            {paymentMethod === "wallet"
              ? "Paid instantly from your wallet balance. "
              : "Card & bank transfer via Paystack. "}
            By paying you agree to the warranty terms on the product page.
          </p>
        </form>

        <aside className="card rounded-[24px] border-line bg-surface p-5 shadow-none sm:p-6">
          <h2 className="font-display text-sm font-bold text-cream">Order summary</h2>
          <div className="mt-4 space-y-3.5">
            {detailed.map(({ variantId, qty, found }) => (
              <div key={variantId} className="flex items-center gap-3 text-sm">
                <ProductLogo name={found!.product.name} logoUrl={found!.product.logoUrl} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-cream">
                    {found!.product.name}
                  </span>
                  <span className="block text-xs text-muted">
                    {found!.variant.label} × {qty}
                  </span>
                </span>
                <span className="money font-extrabold text-cream">
                  {formatNgn(found!.variant.priceNgn * qty)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between border-t border-line pt-4 font-extrabold text-cream">
            <span>Total</span>
            <span className="money">{formatNgn(total)}</span>
          </div>
          <ul className="mt-4 space-y-2 border-t border-line pt-4 text-xs leading-relaxed text-muted">
            <li className="flex gap-2">
              <BoltIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />{" "}
              Delivered to your email instantly + shown on your order page
            </li>
            <li className="flex gap-2">
              <ShieldIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />{" "}
              Replacement warranty included
            </li>
            <li className="flex gap-2">
              <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <span>
                Need help?{" "}
                <Link className="font-bold text-accent hover:text-accent-strong" href="/contact">Raise a support ticket</Link>
                {" "}or WhatsApp {WHATSAPP_DISPLAY}
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
