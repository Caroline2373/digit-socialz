import { redirect } from "next/navigation";
import PurchasesClient from "@/components/PurchasesClient";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import { listOrdersForCustomer } from "@/lib/store";
import { walletOwnerId } from "@/lib/wallet";
import type { Order } from "@/lib/types";
import { BoltIcon, ReceiptIcon } from "@/components/icons";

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

/* Standalone Purchases page: ONLY the purchases/transactions list.
   Wallet, profile and seller live in their own places — nothing
   else belongs here. */
export default async function PurchasesPage() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    if (await hasRefreshCookie())
      redirect("/api/auth/refresh?next=/account/purchases");
    redirect("/login?next=/account/purchases&reason=signin");
  }

  const { orders, loadError } = await listOrdersForCustomer({
    id: walletOwnerId(customer),
    email: customer.email,
  })
    .then((orders) => ({ orders, loadError: false }))
    .catch((e) => {
      console.error(
        "[purchases] listOrdersForCustomer failed:",
        e instanceof Error ? e.message : e,
      );
      return { orders: [] as Order[], loadError: true };
    });

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-32 pt-6 sm:pt-8 md:pb-10">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-cream">
            <ReceiptIcon className="h-6 w-6 shrink-0 text-accent" /> My
            purchases
          </h1>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            Every order on your account lives here. Tap one to re-open its
            delivery.
          </p>
        </div>
        <p className="hidden shrink-0 items-center gap-1 text-[12px] font-bold text-success sm:inline-flex">
          <BoltIcon className="h-3.5 w-3.5" /> Instant delivery
        </p>
      </div>

      <div className="mt-5">
        {loadError ? (
          <div className="card p-6 text-sm leading-relaxed text-muted">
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
              logoUrl: o.items[0]?.logoUrl ?? null,
              productName: o.items[0]?.productName,
            }))}
          />
        )}
      </div>
    </div>
  );
}
