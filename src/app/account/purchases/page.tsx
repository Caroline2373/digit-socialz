import { redirect } from "next/navigation";
import PurchasesClient from "@/components/PurchasesClient";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import { listOrdersForCustomer } from "@/lib/store";
import { walletOwnerId } from "@/lib/wallet";
import { listVtuTxns } from "@/lib/vtu";
import { listSmmOrders } from "@/lib/smm";
import { formatKobo } from "@/lib/data";
import Link from "next/link";
import type { Order } from "@/lib/types";
import { ReceiptIcon } from "@/components/icons";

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

  const ownerId = walletOwnerId(customer);
  const [vtu, boost] = await Promise.all([
    listVtuTxns(ownerId ?? undefined, 20).then((r) => r.txns).catch(() => []),
    listSmmOrders(ownerId ?? undefined, 20).catch(() => []),
  ]);
  const serviceRows = [
    ...vtu.map((t) => ({ key: t.reference, type: "Data & airtime", href: "/services", title: t.planName, status: t.status, amountKobo: t.amountKobo, createdAt: t.createdAt, reference: t.reference })),
    ...boost.map((o) => ({ key: o.reference, type: "Boost", href: "/boost", title: o.serviceName, status: o.status, amountKobo: o.amountKobo, createdAt: o.createdAt, reference: o.reference })),
  ].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 20);
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-32 pt-6 sm:pt-8 md:pb-10">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-cream">
            <ReceiptIcon className="h-6 w-6 shrink-0 text-accent" /> My
            purchases
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Product orders, Data & airtime and Boost purchases in one place.
          </p>
        </div>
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
      <section className="mt-8" aria-label="Service purchases">
        <h2 className="text-lg font-extrabold text-cream">Service purchases</h2>
        <p className="mt-1 text-xs text-muted">Data, airtime and Boost orders also appear here so wallet deductions are easy to trace.</p>
        {serviceRows.length === 0 ? (
          <p className="card mt-4 p-5 text-sm text-muted">No service purchases yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {serviceRows.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className="card flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 p-4">
                  <span className="rounded-full border border-line px-2.5 py-1 text-xs font-bold text-muted">{r.type}</span>
                  <span className="min-w-0 flex-1 truncate font-bold text-cream">{r.title}</span>
                  <span className="money font-extrabold text-cream">{formatKobo(r.amountKobo)}</span>
                  <span className="w-full text-xs capitalize text-muted">{r.status.replace(/_/g, " ")} · {new Date(r.createdAt).toLocaleString("en-GB")} · Ref {r.reference}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
