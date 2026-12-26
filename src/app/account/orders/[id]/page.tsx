import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DeliveryBox from "@/components/DeliveryBox";
import ProductLogo from "@/components/ProductLogo";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import { TELEGRAM_SUPPORT_DISPLAY, formatNgn, telegramSupportLink } from "@/lib/data";
import {
  deliveriesForOrder,
  findVariants,
  getOrderForCustomer,
} from "@/lib/store";
import type { OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Order Details",
  description: "Your Digit Socialz order status and delivered account details.",
  robots: { index: false, follow: false },
};

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Pending payment",
  paid: "Paid",
  delivered: "Delivered",
  failed: "Failed",
  refunded: "Refunded",
};

const STATUS_CLASS: Record<OrderStatus, string> = {
  pending_payment: "badge status-pending border border-pending/30 bg-pending/10 text-pending",
  paid: "badge status-pending border border-pending/30 bg-pending/10 text-pending",
  delivered: "badge status-success border border-success/30 bg-success/10 text-success",
  failed: "badge status-error border border-error/30 bg-error/10 text-error",
  refunded: "badge border border-line bg-raised text-muted",
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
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
  const order = await getOrderForCustomer(id, customer);
  if (!order) notFound();

  const deliveries = await deliveriesForOrder(order.id);
  // One catalog load for all deliveries (was one per delivery).
  const foundByVariant = await findVariants(
    deliveries.map((d) => d.variantId),
    { includeInactive: true },
  );
  const deliveryViews = deliveries.map((d) => {
    const found = foundByVariant.get(d.variantId);
    const item = order.items.find((i) => i.variantId === d.variantId);
    const title = found
      ? `${found.product.name} · ${found.variant.label}`
      : item
        ? `${item.productName} · ${item.variantLabel}`
        : "Delivered account";
    return { d, title };
  });

  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
      <Link
        href="/account/purchases"
        className="inline-flex min-h-11 items-center text-sm font-bold text-muted transition-colors duration-150 hover:text-accent"
      >
        ← Back to My purchases
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight text-cream">
          Order {order.id}
        </h1>
        <span
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold ${STATUS_CLASS[order.status]}`}
        >
          {STATUS_LABEL[order.status]}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">
        {formatDate(order.createdAt)} · {order.email}
      </p>

      <div className="card mt-6 p-6">
        <h2 className="font-extrabold tracking-tight text-cream">Items</h2>
        <ul className="mt-4 divide-y divide-line">
          {order.items.map((item, idx) => (
            <li
              key={`${item.variantId}-${idx}`}
              className="flex items-center justify-between gap-4 py-3"
            >
              <ProductLogo name={item.productName} logoUrl={item.logoUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-cream">
                  {item.productName} · {item.variantLabel}
                </p>
                <p className="money text-sm text-muted">
                  {formatNgn(item.unitPriceNgn)} × {item.qty}
                </p>
              </div>
              <p className="money shrink-0 text-sm font-bold text-cream">
                {formatNgn(item.unitPriceNgn * item.qty)}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center justify-between border-t border-line pt-4">
          <p className="text-sm font-semibold text-muted">Total</p>
          <p className="money text-lg font-extrabold text-cream">
            {formatNgn(order.totalNgn)}
          </p>
        </div>
      </div>

      {deliveryViews.length > 0 ? (
        <div className="mt-8">
          <h2 className="text-lg font-extrabold tracking-tight text-cream">
            Your delivered account{deliveryViews.length > 1 ? "s" : ""}
          </h2>
          <p className="mt-1 text-sm text-muted">
            Also delivered to your email ({order.email}). Keep these details
            somewhere safe.
          </p>
          <div className="mt-4 space-y-4">
            {deliveryViews.map(({ d, title }) => (
              <DeliveryBox key={d.id} title={title} secret={d.secret} />
            ))}
          </div>
        </div>
      ) : (
        <div className="card mt-8 p-6 text-sm leading-relaxed text-muted">
          {order.status === "pending_payment"
            ? "Payment has not been confirmed yet. Once it is, your account details will appear here and be emailed to you."
            : order.status === "failed"
              ? "This payment did not go through, so nothing was delivered. You can place a new order anytime."
              : order.status === "refunded"
                ? "This order was refunded. The money went back to your wallet or payment method, so there is nothing you need to do."
                : "Your delivery is being prepared. It will appear here and in your email shortly."}
        </div>
      )}

      <p className="mt-8 text-sm text-muted">
        Need help with this order?{" "}
        <Link href={`/contact?order=${encodeURIComponent(order.id)}`} className="font-extrabold text-accent hover:text-accent">
          Raise a support ticket
        </Link>
        {" "}or Telegram support:{" "}
        <a
          href={telegramSupportLink(`order_${order.id}`)}
          target="_blank"
          rel="noreferrer"
          className="font-extrabold text-accent hover:text-accent"
        >
          {TELEGRAM_SUPPORT_DISPLAY}
        </a>
      </p>
    </div>
  );
}
