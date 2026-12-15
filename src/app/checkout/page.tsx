"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";
import ProductTile from "@/components/ProductTile";
import { BagIcon, BoltIcon, LockIcon, ShieldIcon } from "@/components/icons";

function WalletIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
      <path d="M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" />
      <path d="M16.5 14h.01" strokeWidth="2.5" />
    </svg>
  );
}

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

  // Checkout requires sign-in (layout gate); prefill + lock the email
  // to the account so delivery/history always match.
  useEffect(() => {
    let live = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => {
        if (!live || !j?.user?.email) return;
        setAccountEmail(j.user.email);
        setForm((f) => ({
          ...f,
          email: f.email || j.user.email,
          name: f.name || j.user.name || "",
        }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // Wallet balance for the payment-method choice. If the wallet is
  // still being set up (or cannot load), that option is disabled and
  // Paystack checkout carries on unaffected.
  useEffect(() => {
    let live = true;
    fetch("/api/wallet", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (r.ok && !j.setupPending)
          setWallet({
            loading: false,
            setupPending: false,
            balanceNgn: j.balanceNgn ?? 0,
          });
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

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, items: lines, paymentMethod }),
      });
      const order = await orderRes.json();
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

      const initRes = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      });
      const init = await initRes.json();
      if (!initRes.ok) throw new Error(init.error || "Could not start payment");

      if (!init.demo && init.authorizationUrl) {
        window.location.href = init.authorizationUrl; // -> Paystack hosted checkout
        return;
      }
      // DEMO MODE: simulate a successful payment (verification +
      // automated delivery happen on the server).
      const verifyRes = await fetch("/api/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: init.reference }),
      });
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
      <div className="mx-auto max-w-4xl pt-8" aria-label="Loading checkout">
        <div className="skeleton h-9 w-44" />
        <div className="skeleton mt-6 h-72 rounded-[16px]" />
      </div>
    );
  if (detailed.length === 0)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-[16px] border border-[#2A2320] bg-[#161211] text-[#F97316]">
          <BagIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-[#F7F2EE]">
          Nothing to check out yet
        </h1>
        <p className="mt-2 text-sm text-[#B8ABA3]">
          Your bag is empty. Pick a product and plan to get started.
        </p>
        <Link href="/shop" className="btn-primary mt-6 rounded-[12px] px-6 py-3 shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98]">
          Browse products
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-4xl pt-6 sm:pt-8">
      <h1 className="section-title font-display text-[28px] font-bold tracking-tight text-[#F7F2EE] sm:text-4xl">
        Checkout
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#B8ABA3] sm:text-base">
        Pay securely — your account is delivered to your email instantly after
        payment, and shown on your order page.
      </p>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-[1fr_360px]">
        <form onSubmit={pay} className="card space-y-5 rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none sm:p-6">
          <p
            role="status"
            className="rounded-[12px] border border-[#2A2320] bg-[#1E1917] px-4 py-3 text-sm text-[#B8ABA3]"
          >
            {accountEmail ? (
              <>
                Signed in as{" "}
                <b className="font-bold text-[#F7F2EE]">{accountEmail}</b> —
                delivery goes to this email and the order appears in My
                purchases.
              </>
            ) : (
              "Loading your account…"
            )}
          </p>
          <div>
            <label className="label text-[#F7F2EE]" htmlFor="co-name">
              Full name
            </label>
            <input
              id="co-name"
              required
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              className="input mt-1.5 rounded-[12px] border-[#2A2320] bg-[#0B0908] text-[#F7F2EE] shadow-none placeholder:text-[#B8ABA3] focus:border-[#F97316] focus:shadow-none"
              placeholder="e.g. Adaeze Okafor"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-[#F7F2EE]" htmlFor="co-email">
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
              className="input mt-1.5 cursor-not-allowed rounded-[12px] border-[#2A2320] bg-[#1E1917] text-[#B8ABA3] shadow-none placeholder:text-[#B8ABA3] focus:border-[#2A2320] focus:shadow-none"
              placeholder="you@example.com"
              value={form.email}
              aria-describedby="co-email-note"
            />
            <p
              id="co-email-note"
              className="mt-1.5 text-xs font-semibold text-[#34D399]"
            >
              Your delivery is sent to your account email.
            </p>
          </div>
          <div>
            <label className="label text-[#F7F2EE]" htmlFor="co-wa">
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
              className="input mt-1.5 rounded-[12px] border-[#2A2320] bg-[#0B0908] text-[#F7F2EE] shadow-none placeholder:text-[#B8ABA3] focus:border-[#F97316] focus:shadow-none"
              placeholder="0803 123 4567"
              value={form.whatsapp}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
            />
            <p id="co-wa-note" className="mt-1.5 text-xs text-[#B8ABA3]">
              For support only — delivery goes to your email and order page.
            </p>
          </div>
          <fieldset>
            <legend className="label text-[#F7F2EE]">Payment method</legend>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
              <label
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-[12px] border p-4 transition-colors duration-150 active:scale-[.99] ${
                  paymentMethod === "paystack"
                    ? "border-[#F97316] bg-[#1E1917]"
                    : "border-[#2A2320] bg-[#0B0908] hover:border-[#F97316]/60"
                }`}
              >
                <input
                  type="radio"
                  name="payment-method"
                  value="paystack"
                  checked={paymentMethod === "paystack"}
                  onChange={() => setPaymentMethod("paystack")}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#F97316]"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-display font-bold text-[#F7F2EE]">
                    <LockIcon className="h-4 w-4 text-[#F97316]" /> Paystack
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-[#B8ABA3]">
                    Card or bank transfer
                  </span>
                </span>
              </label>
              <label
                className={`flex min-h-11 items-start gap-3 rounded-[12px] border p-4 transition-colors duration-150 ${
                  wallet.setupPending || wallet.loading
                    ? "cursor-not-allowed border-[#2A2320] bg-[#0B0908] opacity-60"
                    : paymentMethod === "wallet"
                      ? "cursor-pointer border-[#F97316] bg-[#1E1917] active:scale-[.99]"
                      : "cursor-pointer border-[#2A2320] bg-[#0B0908] hover:border-[#F97316]/60 active:scale-[.99]"
                }`}
              >
                <input
                  type="radio"
                  name="payment-method"
                  value="wallet"
                  checked={paymentMethod === "wallet"}
                  disabled={wallet.setupPending || wallet.loading}
                  onChange={() => setPaymentMethod("wallet")}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#F97316]"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-display font-bold text-[#F7F2EE]">
                    <WalletIcon className="h-4 w-4 text-[#F97316]" /> Wallet
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-[#B8ABA3]">
                    {wallet.loading ? (
                      "Loading balance…"
                    ) : wallet.setupPending ? (
                      "Wallet is being set up — pay with Paystack for now."
                    ) : (
                      <>
                        Balance{" "}
                        <b className="money font-bold text-[#F7F2EE]">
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
                  className="mt-3 rounded-[12px] border border-[#F5B544]/40 bg-[#1E1917] px-4 py-3 text-sm leading-relaxed text-[#F5B544]"
                >
                  Your wallet balance ({formatNgn(walletBalance)}) is{" "}
                  <b className="font-bold">{formatNgn(walletShortBy)} short</b>{" "}
                  for this order.{" "}
                  <Link
                    href="/account/wallet?return=/checkout"
                    className="font-extrabold text-[#F7F2EE] underline underline-offset-2 hover:text-[#FDBA74]"
                  >
                    Top up your wallet
                  </Link>{" "}
                  — your bag will be saved here — or pay with Paystack instead.
                </p>
              ) : (
                <p
                  role="status"
                  className="mt-3 rounded-[12px] border border-[#34D399]/40 bg-[#1E1917] px-4 py-3 text-sm leading-relaxed text-[#B8ABA3]"
                >
                  {formatNgn(total)} will be taken from your wallet, leaving{" "}
                  <b className="money font-bold text-[#F7F2EE]">
                    {formatNgn(walletBalance - total)}
                  </b>
                  . Delivery is instant, as always.
                </p>
              ))}
          </fieldset>
          {error && (
            <p
              role="alert"
              className="rounded-[12px] border border-[#F87171]/50 bg-[#1E1917] px-4 py-3 text-sm font-semibold text-[#F87171]"
            >
              {error}
            </p>
          )}
          <button
            disabled={busy || walletInsufficient}
            className="btn-primary money w-full rounded-[12px] py-3.5 text-[15px] shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98] disabled:[background:#1E1917]"
          >
            {paymentMethod === "wallet" ? (
              <WalletIcon className="h-4 w-4" />
            ) : (
              <LockIcon className="h-4 w-4" />
            )}
            {busy
              ? "Processing…"
              : paymentMethod === "wallet"
                ? walletInsufficient
                  ? `Top up ${formatNgn(walletShortBy)} more to pay from wallet`
                  : `Pay ${formatNgn(total)} from wallet`
                : `Pay ${formatNgn(total)} securely`}
          </button>
          <p className="text-center text-xs leading-relaxed text-[#B8ABA3]">
            {paymentMethod === "wallet"
              ? "Paid instantly from your wallet balance. "
              : "Card & bank transfer via Paystack. "}
            By paying you agree to the warranty terms on the product page.
          </p>
        </form>

        <aside className="card rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none sm:p-6">
          <h2 className="font-display text-sm font-bold text-[#F7F2EE]">Order summary</h2>
          <div className="mt-4 space-y-3.5">
            {detailed.map(({ variantId, qty, found }) => (
              <div key={variantId} className="flex items-center gap-3 text-sm">
                <ProductTile name={found!.product.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-[#F7F2EE]">
                    {found!.product.name}
                  </span>
                  <span className="block text-xs text-[#B8ABA3]">
                    {found!.variant.label} × {qty}
                  </span>
                </span>
                <span className="money font-extrabold text-[#F7F2EE]">
                  {formatNgn(found!.variant.priceNgn * qty)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between border-t border-[#2A2320] pt-4 font-extrabold text-[#F7F2EE]">
            <span>Total</span>
            <span className="money">{formatNgn(total)}</span>
          </div>
          <ul className="mt-4 space-y-2 border-t border-[#2A2320] pt-4 text-xs leading-relaxed text-[#B8ABA3]">
            <li className="flex gap-2">
              <BoltIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]" />{" "}
              Delivered to your email instantly + shown on your order page
            </li>
            <li className="flex gap-2">
              <ShieldIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]" />{" "}
              Replacement warranty included
            </li>
            <li className="flex gap-2">
              <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]" />
              <span>
                WhatsApp support:{" "}
                <a
                  className="font-bold text-[#F97316] hover:text-[#FDBA74]"
                  target="_blank"
                  rel="noreferrer"
                  href={whatsappLink(
                    "Hi Digit Socialz! I need help with checkout.",
                  )}
                >
                  {WHATSAPP_DISPLAY}
                </a>
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
