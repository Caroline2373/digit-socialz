import Link from "next/link";
import { deliveriesForOrder, findVariants, getOrder } from "@/lib/store";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { verifyAndFulfill } from "@/lib/payments";
import DeliveryBox from "@/components/DeliveryBox";
import ProductLogo from "@/components/ProductLogo";
import { CheckIcon, ClockIcon, PackageIcon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Your Order",
  description: "Your Digit Socialz order status and instant delivery details.",
  robots: { index: false, follow: false },
};

/**
 * Order success / delivery page.
 * Reached after checkout (demo) or as the Paystack callback (?verify=1),
 * in which case we verify payment server-side and auto-deliver here too.
 * Credentials only show when the email matches the order.
 */
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ email?: string; verify?: string }>;
}) {
  const { id } = await params;
  const { email, verify } = await searchParams;
  let order = await getOrder(id);
  const authorized =
    !!order && !!email && order.email === email.trim().toLowerCase();

  if (
    order &&
    authorized &&
    verify === "1" &&
    order.status === "pending_payment"
  ) {
    try {
      await verifyAndFulfill(order);
      order = (await getOrder(id)) ?? order;
    } catch {
      /* payment not successful yet */
    }
  }

  if (!order || !authorized)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-accent/30 bg-accent/10 text-accent">
          <PackageIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-cream">
          We couldn&apos;t open that order
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Check your order ID and email on the tracking page, or message
          WhatsApp support ({WHATSAPP_DISPLAY}) with your payment receipt.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/track" className="btn-primary px-6 py-3">
            Track order
          </Link>
          <a
            target="_blank"
            rel="noreferrer"
            href={whatsappLink(`Hi! I need help with order ${id}.`)}
            className="btn-ghost px-6 py-3"
          >
            WhatsApp support
          </a>
        </div>
      </div>
    );

  const deliveries = await deliveriesForOrder(order.id);
  const delivered = order.status === "delivered";
  // One catalog load for all deliveries (was one per delivery).
  const foundByVariant = await findVariants(
    deliveries.map((d) => d.variantId),
    { includeInactive: true },
  );
  const deliveryViews = deliveries.map((d) => ({
    d,
    found: foundByVariant.get(d.variantId) ?? null,
    item: order.items.find((i) => i.variantId === d.variantId),
  }));

  return (
    <div className="mx-auto max-w-2xl py-10 sm:py-14">
      <div className="text-center">
        <span
          className={`mx-auto grid h-16 w-16 place-items-center rounded-2xl border ${
            delivered
              ? "border-success/30 bg-success/10 text-success"
              : "border-pending/30 bg-pending/10 text-pending"
          }`}
        >
          {delivered ? (
            <CheckIcon className="h-8 w-8" />
          ) : (
            <ClockIcon className="h-8 w-8" />
          )}
        </span>
        <h1 className="mt-5 text-[28px] font-extrabold leading-tight tracking-tight text-cream sm:text-3xl">
          {delivered ? "Payment successful — delivered" : "Order received"}
        </h1>
        <p className="mt-2.5 text-sm text-muted">
          Order{" "}
          <b className="font-mono font-extrabold text-cream">{order.id}</b> ·{" "}
          <span className="money font-bold text-cream">
            {formatNgn(order.totalNgn)}
          </span>{" "}
          ·{" "}
          <span
            className={`font-semibold capitalize ${delivered ? "text-success" : "text-pending"}`}
          >
            {order.status.replace(/_/g, " ")}
          </span>
        </p>
        {delivered && (
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            Your login details are below and were emailed to {order.email} —
            check your inbox and spam folder. You can re-open them anytime from
            My purchases or the Track Order page.
          </p>
        )}
      </div>

      <div className="card mt-8 p-5 sm:p-6">
        <h2 className="text-sm font-extrabold text-cream">Order summary</h2>
        <ul className="mt-3 space-y-1.5 text-sm text-cream/85">
          {order.items.map((i, n) => (
            <li key={n} className="flex items-center justify-between gap-3 py-1">
              <span className="flex min-w-0 items-center gap-3">
                <ProductLogo name={i.productName} logoUrl={i.logoUrl} size="sm" />
                <span className="min-w-0">
                  {i.productName} · {i.variantLabel} × {i.qty}
                </span>
              </span>
              <span className="money shrink-0 font-extrabold text-cream">
                {formatNgn(i.unitPriceNgn * i.qty)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3.5 flex justify-between border-t border-line pt-3.5 text-sm font-extrabold text-cream">
          <span>Total</span>
          <span className="money">{formatNgn(order.totalNgn)}</span>
        </div>
      </div>

      {deliveries.length > 0 && (
        <div className="mt-4 space-y-3">
          {deliveryViews.map(({ d, found, item }) => (
            <DeliveryBox
              key={d.id}
              title={`${found?.product.name ?? item?.productName ?? "Your account"} · ${found?.variant.label ?? item?.variantLabel ?? ""}`}
              secret={d.secret}
            />
          ))}
        </div>
      )}

      {!delivered && (
        <div className="card mt-4 p-6 text-center">
          <p className="text-sm leading-relaxed text-muted">
            We are waiting for payment confirmation. If you have already paid,
            refresh in a minute or check the tracking page.
          </p>
          <Link href="/track" className="btn-ghost mt-4">
            Track order
          </Link>
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link href="/account" className="btn-ghost py-3">
          View in My purchases
        </Link>
        <Link href="/shop" className="btn-primary py-3">
          Continue shopping
        </Link>
      </div>
      <p className="mt-5 text-center text-xs leading-relaxed text-muted">
        Keep your order ID <b className="font-mono">{order.id}</b> safe — you
        will need it for warranty support. Questions? WhatsApp{" "}
        {WHATSAPP_DISPLAY}.
      </p>
    </div>
  );
}
