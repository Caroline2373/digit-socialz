import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DeliveryBox from "@/components/DeliveryBox";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { deliveriesForOrder, findVariant, getOrderForEmail } from "@/lib/store";
import type { OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Order details — Digit Socialz" };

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
    day: "numeric", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos",
  }).format(new Date(iso));

export default async function AccountOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const orderPath = `/account/orders/${id}`;

  const customer = await getCurrentCustomer();
  if (!customer) {
    if (await hasRefreshCookie())
      redirect(`/api/auth/refresh?next=${encodeURIComponent(orderPath)}`);
    redirect(`/login?next=${encodeURIComponent(orderPath)}`);
  }

  // Only the account that owns this order (same email) may view it;
  // anyone else gets a plain 404 so order existence is not leaked.
  const order = await getOrderForEmail(id, customer.email);
  if (!order) notFound();

  const deliveries = await deliveriesForOrder(order.id);
  const deliveryViews = await Promise.all(
    deliveries.map(async (d) => {
      const found = await findVariant(d.variantId, { includeInactive: true });
      const item = order.items.find((i) => i.variantId === d.variantId);
      const title = found
        ? `${found.product.name} · ${found.variant.label}`
        : item
          ? `${item.productName} · ${item.variantLabel}`
          : "Delivered account";
      return { d, title };
    })
  );

  return (
    <div className="mx-auto max-w-3xl py-10 sm:py-14">
      <Link href="/account" className="text-sm font-medium text-zinc-500 hover:text-zinc-900">
        ← Back to my account
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Order {order.id}
        </h1>
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS[order.status]}`}
        >
          {STATUS_LABEL[order.status]}
        </span>
      </div>
      <p className="mt-1 text-sm text-zinc-500">
        {formatDate(order.createdAt)} · {order.email}
      </p>

      <div className="card mt-6 p-6">
        <h2 className="font-semibold tracking-tight text-zinc-900">Items</h2>
        <ul className="mt-4 divide-y divide-zinc-100">
          {order.items.map((item, idx) => (
            <li key={`${item.variantId}-${idx}`} className="flex items-start justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium text-zinc-900">
                  {item.productName} · {item.variantLabel}
                </p>
                <p className="text-sm text-zinc-500">
                  {formatNgn(item.unitPriceNgn)} × {item.qty}
                </p>
              </div>
              <p className="text-sm font-medium text-zinc-900">
                {formatNgn(item.unitPriceNgn * item.qty)}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center justify-between border-t border-zinc-200 pt-4">
          <p className="text-sm font-medium text-zinc-600">Total</p>
          <p className="font-semibold text-zinc-900">{formatNgn(order.totalNgn)}</p>
        </div>
      </div>

      {deliveryViews.length > 0 ? (
        <div className="mt-8">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
            Your delivered account{deliveryViews.length > 1 ? "s" : ""}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Also delivered to your email ({order.email}). Keep these
            details somewhere safe.
          </p>
          <div className="mt-4 space-y-4">
            {deliveryViews.map(({ d, title }) => (
              <DeliveryBox key={d.id} title={title} secret={d.secret} />
            ))}
          </div>
        </div>
      ) : (
        <div className="card mt-8 p-6 text-sm text-zinc-600">
          {order.status === "pending_payment"
            ? "Payment has not been confirmed yet. Once it is, your account details will appear here and be emailed to you."
            : order.status === "failed"
              ? "This payment did not go through, so nothing was delivered. You can place a new order anytime."
              : "Your delivery is being prepared. It will appear here and in your email shortly."}
        </div>
      )}

      <p className="mt-8 text-sm text-zinc-500">
        Need help with this order? WhatsApp support:{" "}
        <a
          href={whatsappLink(`Hi! I need help with order ${order.id}.`)}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-zinc-900 underline underline-offset-2"
        >
          {WHATSAPP_DISPLAY}
        </a>
      </p>
    </div>
  );
}
