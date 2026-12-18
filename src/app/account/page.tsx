import Link from "next/link";
import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import BalanceCountUp from "./BalanceCountUp";
import PurchasesClient from "@/components/PurchasesClient";
import ThemeToggle from "@/components/ThemeToggle";
import {
  getCurrentCustomer,
  hasRefreshCookie,
  isDemoAuth,
} from "@/lib/customer-auth";
import { formatNgn } from "@/lib/data";
import Avatar from "@/components/Avatar";
import { listOrdersForCustomer } from "@/lib/store";
import { getWallet, walletOwnerId } from "@/lib/wallet";
import { listTicketsForCustomer } from "@/lib/support";
import { getStoreForOwner } from "@/lib/seller-stores";
import type { Order } from "@/lib/types";
import {
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  PlusIcon,
  ReceiptIcon,
  SlidersIcon,
  WalletIcon, HeadsetIcon } from "@/components/icons";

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
  const [ordersResult, wallet, support, sellerStore] = await Promise.all([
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
    // Support tickets in the same parallel batch (was a third,
    // sequential round trip after orders + wallet).
    listTicketsForCustomer(customer).catch(() => ({ tickets: [], setupPending: true })),
    // Seller application state for the Become a seller / My store card.
    getStoreForOwner(customer.id).catch(() => null),
  ]);
  const { orders, loadError } = ordersResult;
  const unreadSupport = support.tickets.filter((t) => t.unreadForCustomer).length;

  const delivered = orders.filter((o) => o.status === "delivered");
  const totalSpent = delivered.reduce((s, o) => s + o.totalNgn, 0);

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-16 pt-6 sm:pt-8 md:pb-6">
      {/* Compact profile header */}
      <section className="card flex min-w-0 max-w-full items-center gap-3.5 p-4 sm:p-5">
        <Avatar name={customer.name} email={customer.email} avatarUrl={customer.avatarUrl} className="h-12 w-12 text-lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-extrabold leading-tight tracking-tight text-cream">
            {customer.name || "My purchases"}
          </h1>
          <p className="truncate text-[13px] text-muted">{customer.email}</p>
          {isDemoAuth() && (
            <p className="mt-0.5 text-xs text-muted">
              Demo mode: accounts are stored in memory only.
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
          <Link
            href="/account/profile"
            className="btn-primary inline-flex min-h-11 items-center px-4 py-2 text-[13px]"
          >
            Edit profile
          </Link>
          <Link href="/account/store" className="btn-secondary inline-flex min-h-11 items-center px-4 py-2 text-[13px]">
            {sellerStore ? "My store" : "Become a seller"}
          </Link>
          <LogoutButton
            redirectTo="/"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-raised px-3.5 py-2 text-[13px] font-bold text-muted transition-colors duration-150 hover:border-accent/60 hover:text-cream disabled:text-faint"
          />
        </div>
      </section>

      {/* Stat tiles */}
      <section
        aria-label="Account summary"
        className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3"
      >
        {[
          {
            icon: ReceiptIcon,
            big: String(orders.length),
            small: "Orders",
            money: false,
            tile: "border-accent/30 bg-accent/10 text-accent",
          },
          {
            icon: CheckIcon,
            big: String(delivered.length),
            small: "Delivered",
            money: false,
            tile: "border-success/30 bg-success/10 text-success",
          },
          {
            icon: BoltIcon,
            big: formatNgn(totalSpent),
            small: "Total spent",
            money: true,
            tile: "border-accent/30 bg-accent/10 text-accent",
          },
        ].map(({ icon: Icon, big, small, money, tile }) => (
          <div key={small} className="card min-w-0 p-3.5 sm:p-4">
            <span
              className={`grid h-8 w-8 place-items-center rounded-lg border ${tile}`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <p
              className={`mt-2.5 truncate text-lg font-extrabold leading-none tabular-nums text-cream sm:text-xl ${money ? "money" : ""}`}
            >
              {big}
            </p>
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              {small}
            </p>
          </div>
        ))}
      </section>

      {/* Wallet card follows the active theme (surface + line
          border), matching the wallet page balance card. */}
      <section className="hero-card mt-3 min-w-0 max-w-full rounded-2xl p-5 text-cream shadow-pop sm:p-6">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.18em] text-muted">
            <WalletIcon className="h-4 w-4 text-accent" /> Wallet balance
          </p>
          <Link
            href="/account/wallet"
            className="inline-flex min-h-11 min-w-0 shrink-0 items-center gap-1 text-[13px] font-bold text-muted transition-colors duration-150 hover:text-accent"
          >
            History <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>
        <p className="money mt-1 min-w-0 max-w-full truncate text-[clamp(1.625rem,8vw,2rem)] font-extrabold leading-none tracking-tight text-cream">
          {!wallet || wallet.setupPending ? (
            "Being set up"
          ) : (
            <BalanceCountUp balanceKobo={wallet.balanceKobo} />
          )}
        </p>
        <p className="mt-2 min-w-0 text-[13px] leading-relaxed text-muted">
          {!wallet || wallet.setupPending
            ? "Wallet top-ups are on the way — Paystack checkout works as normal."
            : "Add money once, then pay for orders from your balance at checkout."}
        </p>
        <div className="mt-5 flex min-w-0 flex-wrap gap-2.5">
          <Link
            href="/account/wallet#top-up"
            className="btn-primary min-h-[52px] min-w-0 flex-1 basis-36 px-5 py-3 text-on-accent sm:flex-none sm:min-w-40"
          >
            <PlusIcon className="h-5 w-5" /> Add money
          </Link>
          <Link
            href="/shop"
            className="inline-flex min-h-[52px] min-w-0 flex-1 basis-36 items-center justify-center gap-2 rounded-full border border-line bg-raised px-5 py-3 text-center text-sm font-bold text-cream transition-colors duration-150 hover:border-accent hover:text-accent sm:flex-none sm:min-w-40"
          >
            Shop products
          </Link>
        </div>
      </section>

      {/* Become a seller / My store */}
      <section aria-labelledby="account-seller-title" className="card mt-3 min-w-0 max-w-full p-5 sm:p-6">
        <h2 id="account-seller-title" className="text-lg font-extrabold tracking-tight text-cream">
          {sellerStore ? "My store" : "Become a seller"}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          {!sellerStore && "Open your own free online store on Digit Socialz — your store link, your products and prices, orders straight to your WhatsApp. Apply from your account; admin reviews every store before it opens."}
          {sellerStore?.status === "pending" && `${sellerStore.name} (${sellerStore.slug}.digitsocialz.com.ng) is pending admin approval. Your store stays hidden until approved — you can add draft products meanwhile.`}
          {sellerStore?.status === "active" && `${sellerStore.name} is approved and open at ${sellerStore.slug}.digitsocialz.com.ng. Manage products, orders and plans.`}
          {sellerStore?.status === "rejected" && `Your application for ${sellerStore.name} needs changes${sellerStore.rejectionReason ? `: ${sellerStore.rejectionReason}` : "."} Fix the details and resubmit.`}
          {sellerStore?.status === "suspended" && `${sellerStore.name} is suspended. Contact support for help.`}
        </p>
        <Link href="/account/store" className="btn-primary mt-4 inline-flex min-h-[52px] w-full items-center justify-center px-5 py-3 sm:w-auto sm:min-w-48">
          {!sellerStore ? "Become a seller" : sellerStore.status === "rejected" ? "Fix & resubmit application" : sellerStore.status === "pending" ? "View application status" : "Open my store"}
        </Link>
      </section>

      <div className="mt-8 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-cream">
            <ReceiptIcon className="h-5 w-5 text-accent" /> My purchases
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            Every order on your account lives here. Tap one to re-open its
            delivery.
          </p>
        </div>
        <p className="hidden shrink-0 items-center gap-1 text-[12px] font-bold text-success sm:inline-flex">
          <BoltIcon className="h-3.5 w-3.5" /> Instant delivery
        </p>
      </div>

      <div className="mt-4">
        {loadError ? (
          <div className="card p-6 text-sm leading-relaxed text-muted">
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
              logoUrl: o.items[0]?.logoUrl ?? null,
              productName: o.items[0]?.productName,
            }))}
          />
        )}
      </div>

      {/* Support */}
      <section aria-labelledby="account-support-title" className="mt-10">
        <div className="flex items-end justify-between gap-3">
          <h2 id="account-support-title" className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-cream">
            <HeadsetIcon className="h-5 w-5 text-accent" /> My support
            {unreadSupport > 0 && (
              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-extrabold text-on-accent">{unreadSupport}</span>
            )}
          </h2>
          <Link href="/account/support" className="inline-flex min-h-11 shrink-0 items-center text-[13px] font-bold text-accent">View all</Link>
        </div>
        {support.tickets.length === 0 ? (
          <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted">
              Problem with an order or data purchase? Raise a ticket and the reply will appear here.
            </p>
            <Link href="/contact" className="btn-primary min-h-[52px] shrink-0 px-5">Raise a ticket</Link>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {support.tickets.slice(0, 3).map((t) => (
              <li key={t.ref}>
                <Link href={`/account/support/${t.ref}`} className={`card flex min-h-[64px] min-w-0 items-center gap-3 p-4 hover:border-accent/60 ${t.unreadForCustomer ? "border-accent/60" : ""}`}>
                  {t.unreadForCustomer && <span aria-label="Unread reply" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />}
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] text-cream ${t.unreadForCustomer ? "font-extrabold" : "font-bold"}`}>{t.subject}</span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {t.lastPublicMessage ? `${t.lastPublicMessage.senderType === "customer" ? "You: " : "Support: "}${t.lastPublicMessage.body}` : t.ref}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-extrabold capitalize text-accent">{t.status === "waiting" ? "Replied" : t.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Settings */}
      <section aria-labelledby="account-settings-title" className="mt-10">
        <h2
          id="account-settings-title"
          className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-cream"
        >
          <SlidersIcon className="h-5 w-5 text-accent" /> Settings
        </h2>
        <div className="card mt-4 p-4 sm:p-5">
          <p className="nav-group-label !px-0">Appearance</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Choose light, dark, or follow your phone. Your choice is
            remembered on this device.
          </p>
          <div className="mt-4">
            <ThemeToggle />
          </div>
        </div>
      </section>
    </div>
  );
}
