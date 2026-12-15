import Link from "next/link";
import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import { getCurrentCustomer, hasRefreshCookie, isDemoAuth } from "@/lib/customer-auth";
import { formatNgn } from "@/lib/data";
import { listOrdersByEmail } from "@/lib/store";
import type { Order, OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "My account — Digit Socialz" };

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Pending payment",
  paid: "Paid",
  delivered: "Delivered",
  failed: "Failed",
  refunded: "Refunded",
};

const STATUS_CLASS: Record<OrderStatus, string> = {
  pending_payment: "border-amber-200 bg-amber-50 text-amber-700",
  paid: "border-zinc-200 bg-zinc-50 text-zinc-700",
  delivered: "border-emerald-200 bg-emerald-50 text-emerald-700",
  failed: "border-red-200 bg-red-50 text-red-700",
  refunded: "border-zinc-200 bg-zinc-50 text-zinc-700",
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos",
  }).format(new Date(iso));

const itemsSummary = (order: Order) =>
  order.items
    .map((i) => `${i.productName} ${i.variantLabel}${i.qty > 1 ? ` × ${i.qty}` : ""}`)
    .join(", ");

export default async function AccountPage() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    // Access cookie expired but refresh cookie remains: renew silently.
    if (await hasRefreshCookie()) redirect("/api/auth/refresh?next=/account");
    redirect("/login?next=/account");
  }

  let orders: Order[] = [];
  let loadError = false;
  try {
    orders = await listOrdersByEmail(customer.email);
  } catch (e) {
    console.error("[account] listOrdersByEmail failed:", e instanceof Error ? e.message : e);
    loadError = true;
  }

  return (
    <div className="mx-auto max-w-3xl py-10 sm:py-14">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">My account</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {customer.name ? `${customer.name} · ` : ""}{customer.email}
          </p>
          {isDemoAuth() && (
            <p className="mt-1 text-sm text-zinc-500">
              Demo mode: accounts are stored in memory only.
            </p>
          )}
        </div>
        <LogoutButton redirectTo="/" />
      </div>

      <h2 className="mt-10 text-lg font-semibold tracking-tight text-zinc-900">Order history</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Orders placed with {customer.email} appear here, including guest
        checkouts with the same email.
      </p>

      {loadError ? (
        <div className="card mt-6 p-6 text-sm text-zinc-600">
          We could not load your orders right now. Please refresh in a
          moment — your delivered accounts are also in your email.
        </div>
      ) : orders.length === 0 ? (
        <div className="card mt-6 p-8 text-center">
          <p className="font-semibold text-zinc-900">No orders yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
            When you buy with this email, your orders and delivered
            accounts will show up here.
          </p>
          <Link href="/shop" className="btn-primary mt-5">Browse the shop</Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/account/orders/${encodeURIComponent(order.id)}`}
                className="card block p-5 transition hover:border-zinc-300"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-zinc-900">{order.id}</p>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS[order.status]}`}
                  >
                    {STATUS_LABEL[order.status]}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-600">{itemsSummary(order)}</p>
                <p className="mt-2 text-sm text-zinc-500">
                  {formatDate(order.createdAt)} ·{" "}
                  <span className="font-medium text-zinc-900">{formatNgn(order.totalNgn)}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
