import Link from "next/link";
import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import PurchasesClient from "@/components/PurchasesClient";
import {
  getCurrentCustomer,
  hasRefreshCookie,
  isDemoAuth,
} from "@/lib/customer-auth";
import { formatNgn } from "@/lib/data";
import { listOrdersForCustomer } from "@/lib/store";
import { formatKobo, getWallet, walletOwnerId } from "@/lib/wallet";
import type { Order } from "@/lib/types";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ReceiptIcon,
} from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My Purchases",
  description:
    "Your Digit Socialz orders and delivered account details, ready to re-open any time.",
  robots: { index: false, follow: false },
};

const itemsSummary = (order: Order) =>
  order.items
    .map(
      (i) =>
        `${i.productName} ${i.variantLabel}${i.qty > 1 ? ` × ${i.qty}` : ""}`,
    )
    .join(", ");

export default async function AccountPage() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    // Access cookie expired but refresh cookie remains: renew silently.
    if (await hasRefreshCookie()) redirect("/api/auth/refresh?next=/account");
    redirect("/login?next=/account&reason=signin");
  }

  const ownerId = walletOwnerId(customer);
  // Orders + wallet summary in parallel (was sequential round trips).
  // Each fails independently: wallet trouble never blocks purchases.
  const [ordersResult, wallet] = await Promise.all([
    // Account-id orders + legacy guest orders for this email only.
    listOrdersForCustomer({ id: ownerId, email: customer.email })
      .then((orders) => ({ orders, loadError: false }))
      .catch((e) => {
        console.error(
          "[account] listOrdersForCustomer failed:",
          e instanceof Error ? e.message : e,
        );
        return { orders: [] as Order[], loadError: true };
      }),
    getWallet(ownerId, customer.email).catch((e) => {
      console.error(
        "[account] getWallet failed:",
        e instanceof Error ? e.message : e,
      );
      return null;
    }),
  ]);
  const { orders, loadError } = ordersResult;

  const delivered = orders.filter((o) => o.status === "delivered");
  const totalSpent = delivered.reduce((s, o) => s + o.totalNgn, 0);
  const initial = (customer.name || customer.email).slice(0, 1).toUpperCase();

  return (
    <div className="mx-auto max-w-3xl pb-16 pt-6 sm:pt-8 md:pb-6">
      {/* Profile hero — premium dark card, flame glow accent */}
      <section className="hero-card p-5 sm:p-7">
        <div className="flex items-center gap-4">
          <span className="avatar-orb grid h-16 w-16 shrink-0 place-items-center text-2xl">
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <p className="eyebrow">My account</p>
            <h1 className="mt-1 truncate text-[22px] font-extrabold leading-tight tracking-tight text-white sm:text-2xl">
              {customer.name || "My purchases"}
            </h1>
            <p className="truncate text-sm text-zinc-400">{customer.email}</p>
            {isDemoAuth() && (
              <p className="mt-0.5 text-xs text-zinc-500">
                Demo mode: accounts are stored in memory only.
              </p>
            )}
          </div>
          <LogoutButton
            redirectTo="/"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-white/[.05] px-4 py-2 text-sm font-bold text-zinc-100 transition duration-150 hover:border-flame-500/60 hover:text-white active:scale-95 disabled:text-[#a89c90]"
          />
        </div>
        <div className="mt-6 grid grid-cols-3 divide-x divide-white/[.07] rounded-2xl border border-white/[.07] bg-black/25">
          {[
            { icon: ReceiptIcon, big: String(orders.length), small: "Orders", money: false },
            { icon: CheckIcon, big: String(delivered.length), small: "Delivered", money: false },
            { icon: BoltIcon, big: formatNgn(totalSpent), small: "Total spent", money: true },
          ].map(({ icon: Icon, big, small, money }) => (
            <div key={small} className="min-w-0 px-2 py-4 text-center sm:px-4">
              <Icon className="mx-auto h-4 w-4 text-flame-400" />
              <p
                className={`mt-1.5 truncate text-lg font-extrabold tabular-nums text-white sm:text-xl ${money ? "money" : ""}`}
              >
                {big}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                {small}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Wallet summary */}
      <Link
        href="/account/wallet"
        className="card group mt-4 flex items-center gap-4 p-5 transition duration-150 hover:border-flame-500/50 sm:p-6"
      >
        <span className="avatar-orb grid h-12 w-12 shrink-0 place-items-center">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="square"
            strokeLinejoin="miter"
            className="h-6 w-6"
            aria-hidden="true"
          >
            <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
            <path d="M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" />
            <path d="M16.5 14h.01" strokeWidth="2.5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-extrabold uppercase tracking-[.18em] text-flame-400">
            My wallet
          </span>
          <span className="money mt-0.5 block truncate text-[22px] font-extrabold leading-tight text-white">
            {!wallet || wallet.setupPending
              ? "Being set up"
              : formatKobo(wallet.balanceKobo)}
          </span>
          <span className="block text-[13px] text-zinc-500">
            {!wallet || wallet.setupPending
              ? "Wallet top-ups are on the way — Paystack checkout works as normal."
              : "Top up once, then pay for orders in one tap at checkout."}
          </span>
        </span>
        <span className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-flame-500/40 bg-flame-500/12 px-3.5 py-2 text-[13px] font-extrabold text-flame-200 transition duration-150 group-hover:bg-flame-500/20">
          Open wallet{" "}
          <ArrowRightIcon className="h-4 w-4" />
        </span>
      </Link>

      <div className="mt-8 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight text-white">
            <ReceiptIcon className="h-5 w-5 text-flame-400" /> My purchases
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
            Every order on your account lives here. Tap one to re-open its
            delivery.
          </p>
        </div>
        <p className="hidden shrink-0 items-center gap-1 text-[12px] font-bold text-flame-300 sm:inline-flex">
          <BoltIcon className="h-3.5 w-3.5" /> Instant delivery
        </p>
      </div>

      <div className="mt-4">
        {loadError ? (
          <div className="card p-6 text-sm leading-relaxed text-zinc-400">
            We could not load your orders right now. Please refresh in a moment
            — your delivered accounts are also in your email.
          </div>
        ) : (
          <PurchasesClient
            orders={orders.map((o) => ({
              id: o.id,
              status: o.status,
              totalNgn: o.totalNgn,
              createdAt: o.createdAt,
              summary: itemsSummary(o),
            }))}
          />
        )}
      </div>
    </div>
  );
}
