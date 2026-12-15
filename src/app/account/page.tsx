import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import PurchasesClient from "@/components/PurchasesClient";
import { getCurrentCustomer, hasRefreshCookie, isDemoAuth } from "@/lib/customer-auth";
import { formatNgn } from "@/lib/data";
import { listOrdersByEmail } from "@/lib/store";
import type { Order } from "@/lib/types";
import { BoltIcon, ReceiptIcon } from "@/components/icons";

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

  let orders: Order[] = [];
  let loadError = false;
  try {
    orders = await listOrdersByEmail(customer.email);
  } catch (e) {
    console.error("[account] listOrdersByEmail failed:", e instanceof Error ? e.message : e);
    loadError = true;
  }

  const delivered = orders.filter((o) => o.status === "delivered");
  const totalSpent = delivered.reduce((s, o) => s + o.totalNgn, 0);
  const initial = (customer.name || customer.email).slice(0, 1).toUpperCase();

  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
      {/* Profile hero */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-flame-700 via-flame-500 to-amber-500 p-6 shadow-glow sm:p-7">
        <span aria-hidden className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full bg-white/20 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-20 -left-8 h-44 w-44 rounded-full bg-black/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-black/25 text-2xl font-black text-white ring-2 ring-white/40 backdrop-blur-sm">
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
            className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-inset ring-white/30 backdrop-blur-sm transition duration-300 hover:bg-black/40 active:scale-95 disabled:opacity-60" />
        </div>
        <div className="relative mt-6 grid grid-cols-3 gap-2.5 text-center">
          {[
            [String(orders.length), "Orders"],
            [String(delivered.length), "Delivered"],
            [formatNgn(totalSpent), "Total spent"],
          ].map(([big, small]) => (
            <div key={small} className="rounded-2xl bg-black/20 px-2 py-3 ring-1 ring-inset ring-white/20 backdrop-blur-sm">
              <p className="truncate text-base font-extrabold text-white sm:text-lg">{big}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-white/80">{small}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight text-white">
            <ReceiptIcon className="h-5 w-5 text-flame-400" /> My purchases
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
            Every order placed with {customer.email} lives here. Tap one to re-open its delivery.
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
