import Link from "next/link";
import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import PurchasesClient from "@/components/PurchasesClient";
import { getCurrentCustomer, hasRefreshCookie, isDemoAuth } from "@/lib/customer-auth";
import { formatNgn } from "@/lib/data";
import { listOrdersForCustomer } from "@/lib/store";
import { formatKobo, getWallet, walletOwnerId } from "@/lib/wallet";
import type { Order } from "@/lib/types";
import { ArrowRightIcon, BoltIcon, ReceiptIcon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My Purchases",
  description: "Your Digit Socialz orders and delivered account details, ready to re-open any time.",
  robots: { index: false, follow: false },
};

const itemsSummary = (order: Order) =>
  order.items
    .map((i) => `${i.productName} ${i.variantLabel}${i.qty > 1 ? ` × ${i.qty}` : ""}`)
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
        console.error("[account] listOrdersForCustomer failed:", e instanceof Error ? e.message : e);
        return { orders: [] as Order[], loadError: true };
      }),
    getWallet(ownerId, customer.email).catch((e) => {
      console.error("[account] getWallet failed:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  const { orders, loadError } = ordersResult;

  const delivered = orders.filter((o) => o.status === "delivered");
  const totalSpent = delivered.reduce((s, o) => s + o.totalNgn, 0);
  const initial = (customer.name || customer.email).slice(0, 1).toUpperCase();

  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
      {/* Profile hero */}
      <section className="relative overflow-hidden rounded-xl bg-gradient-to-br from-flame-700 via-flame-500 to-amber-500 p-6 shadow-glow sm:p-7">
        <span aria-hidden className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full" style={{ background: "radial-gradient(closest-side, rgba(255,255,255,.22), transparent)" }} />
        <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-8 h-44 w-44 rounded-full" style={{ background: "radial-gradient(closest-side, rgba(0,0,0,.22), transparent)" }} />
        <div className="relative flex flex-wrap items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-black/35 text-2xl font-black text-white ring-2 ring-white/40">
            {initial}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-extrabold tracking-tight text-white">
              {customer.name || "My purchases"}
            </h1>
            <p className="truncate text-sm font-medium text-white/85">{customer.email}</p>
            {isDemoAuth() && (
              <p className="mt-0.5 text-xs font-medium text-white/75">
                Demo mode: accounts are stored in memory only.
              </p>
            )}
          </div>
          <LogoutButton redirectTo="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-black/35 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-inset ring-white/30 transition duration-300 hover:bg-black/50 active:scale-95 disabled:opacity-60" />
        </div>
        <div className="relative mt-6 grid grid-cols-3 gap-2.5 text-center">
          {[
            [String(orders.length), "Orders"],
            [String(delivered.length), "Delivered"],
            [formatNgn(totalSpent), "Total spent"],
          ].map(([big, small]) => (
            <div key={small} className="rounded-2xl bg-black/30 px-2 py-3 ring-1 ring-inset ring-white/20">
              <p className="truncate text-base font-extrabold text-white sm:text-lg">{big}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-white/80">{small}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Wallet summary */}
      <Link
        href="/account/wallet"
        className="card group mt-4 flex items-center gap-4 p-5 transition duration-300 sm:hover:-translate-y-0.5 hover:border-flame-500/40 sm:p-6"
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-flame-500 to-amber-400 text-white ring-1 ring-inset ring-white/20">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
            strokeLinecap="square" strokeLinejoin="miter" className="h-6 w-6" aria-hidden="true">
            <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
            <path d="M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" />
            <path d="M16.5 14h.01" strokeWidth="2.5" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-extrabold uppercase tracking-[.18em] text-flame-400">
            My wallet
          </span>
          <span className="mt-0.5 block truncate text-xl font-extrabold tracking-tight tabular-nums text-white">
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
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-extrabold text-flame-300 transition group-hover:text-flame-200">
          Open wallet <ArrowRightIcon className="h-4 w-4 transition duration-300 group-hover:translate-x-0.5" />
        </span>
      </Link>

      <div className="mt-8 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight text-white">
            <ReceiptIcon className="h-5 w-5 text-flame-400" /> My purchases
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
            Every order on your account lives here. Tap one to re-open its delivery.
          </p>
        </div>
        <p className="hidden shrink-0 items-center gap-1 text-[12px] font-bold text-flame-300 sm:inline-flex">
          <BoltIcon className="h-3.5 w-3.5" /> Instant delivery
        </p>
      </div>

      <div className="mt-4">
        {loadError ? (
          <div className="card p-6 text-sm leading-relaxed text-zinc-400">
            We could not load your orders right now. Please refresh in a
            moment — your delivered accounts are also in your email.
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
