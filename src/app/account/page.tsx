import Link from "next/link";
import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import BalanceCountUp from "./BalanceCountUp";
import ThemeToggle from "@/components/ThemeToggle";
import {
  getCurrentCustomer,
  hasRefreshCookie,
  isDemoAuth,
} from "@/lib/customer-auth";
import Avatar from "@/components/Avatar";
import { listOrdersForCustomer } from "@/lib/store";
import { getWallet, walletOwnerId } from "@/lib/wallet";
import { listTicketsForCustomer } from "@/lib/support";
import { getStoreForOwner } from "@/lib/seller-stores";
import SellerEntryCard from "@/components/SellerEntryCard";
import { smmStatus } from "@/lib/smm";
import { getSections } from "@/lib/sections";
import type { Order } from "@/lib/types";
import {
  ArrowRightIcon,
  PlusIcon,
  ReceiptIcon,
  SlidersIcon,
  WalletIcon, HeadsetIcon, SparklesIcon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My Account",
  description:
    "Your Digit Socialz account, wallet balance and seller store.",
  robots: { index: false, follow: false },
};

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
  const [ordersResult, wallet, support, sellerStore, boostRaw, sections] = await Promise.all([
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
    smmStatus().then((s) => s.enabled).catch(() => false),
    getSections(),
  ]);
  const boostEnabled = boostRaw && sections.boost;
  const { orders } = ordersResult;
  const unreadSupport = support.tickets.filter((t) => t.unreadForCustomer).length;

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl pb-32 pt-6 sm:pt-8 md:pb-10">
      {/* Profile header: avatar + name/email full width, actions in
          their own row below — never crammed into a right column. */}
      <section className="card pro-panel min-w-0 max-w-full">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar name={customer.name} email={customer.email} avatarUrl={customer.avatarUrl} className="h-14 w-14 shrink-0 text-xl" />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl font-extrabold leading-tight tracking-tight text-cream">
              {customer.name || "My account"}
            </h1>
            <p className="mt-0.5 break-all text-xs leading-snug text-muted">{customer.email}</p>
            {isDemoAuth() && (
              <p className="mt-0.5 text-xs text-muted">
                Demo mode: accounts are stored in memory only.
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Link
            href="/account/profile"
            className="btn-primary inline-flex min-h-12 items-center justify-center px-4 py-3 text-sm"
          >
            Edit profile
          </Link>
          <LogoutButton
            redirectTo="/"
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full border border-line bg-raised px-4 py-3 text-sm font-bold text-muted transition-colors duration-150 hover:border-accent/60 hover:text-cream disabled:text-faint"
          />
        </div>
      </section>

      {/* Dashboard stat cards */}
      <section aria-label="Dashboard" className="mt-4 grid grid-cols-2 gap-3">
        <Link href="/account/wallet" className="ds-stat ds-stat-navy">
          <span>Wallet balance</span>
          <b className="money">{!wallet || wallet.setupPending ? "—" : <BalanceCountUp balanceKobo={wallet.balanceKobo} />}</b>
          <small>Add fund</small>
        </Link>
        <Link href="/account/purchases" className="ds-stat ds-stat-purple">
          <span>Total orders</span><b>{orders.length}</b><small>View purchases</small>
        </Link>
        {sections.vtu && (
        <Link href="/services" className="ds-stat ds-stat-orange">
          <span>Data &amp; airtime</span><b>Top up</b><small>All networks</small>
        </Link>)}
        {sections.support && (
        <Link href="/account/support" className="ds-stat ds-stat-teal">
          <span>Support tickets</span><b>{support.tickets.length}</b><small>{unreadSupport > 0 ? `${unreadSupport} unread` : "We reply by ticket"}</small>
        </Link>)}
      </section>

      {/* Become a seller / My store — its own prominent card, right
          under the header so it cannot be missed. */}
      {sections.seller && (
      <div className="mt-3">
        <SellerEntryCard store={sellerStore} id="account-seller-title" />
      </div>
      )}

      {boostEnabled && (
        <Link href="/boost" className="card mt-3 flex min-h-[64px] min-w-0 items-center gap-3 border-accent/40 p-4 transition-colors duration-150 hover:border-accent/70 sm:p-5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
            <SparklesIcon className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-extrabold tracking-tight text-cream">Boost</span>
            <span className="mt-0.5 block text-xs text-muted">Followers, likes &amp; views</span>
          </span>
          <ArrowRightIcon className="h-4 w-4 shrink-0 text-faint" />
        </Link>
      )}

      {/* Wallet card follows the active theme (surface + line
          border), matching the wallet page balance card. */}
      <section className="hero-card wallet-card mt-5 min-w-0 max-w-full text-cream">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2 text-xs font-extrabold uppercase tracking-[.18em] text-muted">
            <WalletIcon className="h-4 w-4 text-accent" /> Wallet balance</p>
          <Link
            href="/account/wallet"
            className="inline-flex min-h-11 min-w-0 shrink-0 items-center gap-1 text-xs font-bold text-muted transition-colors duration-150 hover:text-accent"
          >
            History <ArrowRightIcon className="h-3.5 w-3.5" />
          </Link>
        </div>
        <p className="wallet-balance money mt-3 min-w-0 max-w-full truncate">
          {!wallet || wallet.setupPending ? (
            "Being set up"
          ) : (
            <BalanceCountUp balanceKobo={wallet.balanceKobo} />
          )}
        </p>
        {!wallet || wallet.setupPending ? (
          <p className="mt-2 min-w-0 text-xs leading-relaxed text-muted">
            Wallet top-ups are on the way — Paystack checkout works as normal.
          </p>
        ) : null}
        <div className="wallet-actions wallet-actions-2">
          <Link
            href="/account/wallet#top-up"
            className="btn-primary text-on-accent"
          >
            <PlusIcon className="h-5 w-5" /> Add money
          </Link>
          <Link
            href={sections.products ? "/shop" : "/services"}
            className="wallet-secondary"
          >
            {sections.products ? "Shop products" : "Buy data & airtime"}
          </Link>
        </div>
      </section>

      {/* Purchases live on their own standalone page — this is
          only a doorway to it, not the list itself. */}
      <Link
        href="/account/purchases"
        className="card mt-3 flex min-h-[64px] min-w-0 items-center gap-3 p-4 transition-colors duration-150 hover:border-accent/60 sm:p-5"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
          <ReceiptIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-extrabold tracking-tight text-cream">My purchases</span>
          <span className="mt-0.5 block text-xs text-muted">
            {orders.length === 0
              ? "No orders yet"
              : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
          </span>
        </span>
        <ArrowRightIcon className="h-4 w-4 shrink-0 text-faint" />
      </Link>

      {/* Support */}
      {sections.support && (
      <section aria-labelledby="account-support-title" className="mt-10">
        <div className="flex items-end justify-between gap-3">
          <h2 id="account-support-title" className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-cream">
            <HeadsetIcon className="h-5 w-5 text-accent" /> My support
            {unreadSupport > 0 && (
              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-extrabold text-on-accent">{unreadSupport}</span>
            )}
          </h2>
          <Link href="/account/support" className="inline-flex min-h-11 shrink-0 items-center text-xs font-bold text-accent">View all</Link>
        </div>
        {support.tickets.length === 0 ? (
          <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
            <p className="min-w-0 flex-1 text-sm leading-relaxed text-muted">
              No tickets yet.
            </p>
            <Link href="/contact" className="btn-primary min-h-12 shrink-0 px-5">Raise a ticket</Link>
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {support.tickets.slice(0, 3).map((t) => (
              <li key={t.ref}>
                <Link href={`/account/support/${t.ref}`} className={`card flex min-h-[64px] min-w-0 items-center gap-3 p-4 hover:border-accent/60 ${t.unreadForCustomer ? "border-accent/60" : ""}`}>
                  {t.unreadForCustomer && <span aria-label="Unread reply" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />}
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm text-cream ${t.unreadForCustomer ? "font-extrabold" : "font-bold"}`}>{t.subject}</span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {t.lastPublicMessage ? `${t.lastPublicMessage.senderType === "customer" ? "You: " : "Support: "}${t.lastPublicMessage.body}` : t.ref}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-extrabold capitalize text-accent">{t.status === "waiting" ? "Replied" : t.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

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
          <div className="mt-3">
            <ThemeToggle />
          </div>
        </div>
      </section>
    </div>
  );
}
