import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DeliveryBox from "@/components/DeliveryBox";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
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
  pending_payment: "bg-amber-400/10 text-amber-300 border-amber-400/25",
  paid: "bg-sky-400/10 text-sky-300 border-sky-400/25",
  delivered: "bg-flame-500/15 text-flame-300 border-flame-500/30",
  failed: "bg-red-500/10 text-red-300 border-red-500/25",
  refunded: "bg-white/[.06] text-zinc-300 border-white/10",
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
        href="/account"
        className="text-sm font-bold text-zinc-400 transition hover:text-flame-300"
      >
        ← Back to My purchases
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight text-white">
          Order {order.id}
        </h1>
        <span
          className={`inline-flex rounded-lg px-3 py-1 text-xs font-extrabold border ${STATUS_CLASS[order.status]}`}
        >
          {STATUS_LABEL[order.status]}
        </span>
      </div>
      <p className="mt-1 text-sm text-zinc-500">
        {formatDate(order.createdAt)} · {order.email}
      </p>

      <div className="card mt-6 p-6">
        <h2 className="font-extrabold tracking-tight text-white">Items</h2>
        <ul className="mt-4 divide-y divide-white/[.06]">
          {order.items.map((item, idx) => (
            <li
              key={`${item.variantId}-${idx}`}
              className="flex items-start justify-between gap-4 py-3"
            >
              <div>
                <p className="text-sm font-bold text-white">
                  {item.productName} · {item.variantLabel}
                </p>
                <p className="text-sm text-zinc-500">
                  {formatNgn(item.unitPriceNgn)} × {item.qty}
                </p>
              </div>
              <p className="text-sm font-bold text-white">
                {formatNgn(item.unitPriceNgn * item.qty)}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center justify-between border-t border-white/[.07] pt-4">
          <p className="text-sm font-semibold text-zinc-400">Total</p>
          <p className="font-extrabold text-white">
            {formatNgn(order.totalNgn)}
          </p>
        </div>
      </div>

      {deliveryViews.length > 0 ? (
        <div className="mt-8">
          <h2 className="text-lg font-extrabold tracking-tight text-white">
            Your delivered account{deliveryViews.length > 1 ? "s" : ""}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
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
        <div className="card mt-8 p-6 text-sm leading-relaxed text-zinc-400">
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
          className="font-extrabold text-flame-400 transition hover:text-flame-300"
        >
          {WHATSAPP_DISPLAY}
        </a>
      </p>
    </div>
  );
}
