import Link from "next/link";
import { deliveriesForOrder, findVariant, getOrder } from "@/lib/store";
import { WHATSAPP_DISPLAY, formatNgn, whatsappLink } from "@/lib/data";
import { verifyAndFulfill } from "@/lib/payments";
import CopyButton from "@/components/CopyButton";

export const dynamic = "force-dynamic";

/**
 * Order success / delivery page.
 * Reached after checkout (demo) or as the Paystack callback (?verify=1),
 * in which case we verify payment server-side and auto-deliver here too.
 * Credentials only show when the email matches the order.
 */
export default async function OrderPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ email?: string; verify?: string }> }) {
  const { id } = await params;
  const { email, verify } = await searchParams;
  let order = await getOrder(id);
  const authorized = !!order && !!email && order.email === email.trim().toLowerCase();

  if (order && authorized && verify === "1" && order.status === "pending_payment") {
    try {
      await verifyAndFulfill(order);
      order = (await getOrder(id)) ?? order; // re-read persisted status
    } catch { /* payment not successful yet */ }
  }

  if (!order || !authorized) return (
    <div className="py-16 text-center">
      <p className="text-6xl">🔍</p>
      <h1 className="mt-4 text-2xl font-extrabold">We couldn't open that order</h1>
      <p className="mx-auto mt-2 max-w-md text-white/60">Check your order ID and email on the tracking page, or message our WhatsApp support ({WHATSAPP_DISPLAY}) with your payment receipt.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/track" className="btn-primary">Track Order</Link>
        <a target="_blank" href={whatsappLink(`Hi! I need help with order ${id}.`)} className="btn-ghost">💬 WhatsApp Support ({WHATSAPP_DISPLAY})</a>
      </div>
    </div>
  );

  const deliveries = await deliveriesForOrder(order.id);
  const delivered = order.status === "delivered";
  const deliveryViews = await Promise.all(deliveries.map(async (d) => ({
    d,
    found: await findVariant(d.variantId, { includeInactive: true }),
    item: order.items.find((i) => i.variantId === d.variantId),
  })));

  return (
    <div className="mx-auto max-w-2xl py-12">
      <div className="text-center">
        <p className="text-6xl">{delivered ? "🎉" : "⏳"}</p>
        <h1 className="mt-4 text-3xl font-extrabold">{delivered ? "Payment successful — delivered!" : "Order received"}</h1>
        <p className="mt-2 text-white/65">
          Order <b className="text-white">{order.id}</b> · {formatNgn(order.totalNgn)} ·{" "}
          <span className={delivered ? "font-bold text-emerald-300" : "font-bold text-amber-300"}>{order.status.replace("_", " ")}</span>
        </p>
        {delivered && <p className="mt-1 text-sm text-white/55">Your details are below and were delivered to your email ({order.email}) — check your inbox/spam. Save them somewhere safe.</p>}
      </div>

      {deliveries.length > 0 && (
        <div className="mt-8 space-y-4">
          {deliveryViews.map(({ d, found, item }) => {
            return (
              <div key={d.id} className="card border-emerald-400/30 p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-extrabold">{found?.product.emoji ?? "📧"} {found?.product.name ?? item?.productName} · {found?.variant.label ?? item?.variantLabel}</p>
                  <CopyButton text={d.secret} />
                </div>
                <pre className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-black/40 p-4 font-mono text-sm leading-relaxed text-emerald-200">{d.secret}</pre>
              </div>
            );
          })}
        </div>
      )}

      {!delivered && (
        <div className="card mt-8 p-6 text-center text-white/70">
          <p>We're waiting for payment confirmation. If you've already paid, refresh in a minute or check the tracking page.</p>
          <Link href="/track" className="btn-ghost mt-4">Track Order</Link>
        </div>
      )}

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <a target="_blank" href={whatsappLink(`Hi! I just bought order ${order.id} and need help.`)} className="btn-ghost">💬 Need help? WhatsApp {WHATSAPP_DISPLAY}</a>
        <Link href="/shop" className="btn-primary">Continue Shopping →</Link>
      </div>
      <p className="mt-6 text-center text-xs text-white/45">
        Tip: screenshot this page and keep your order ID <b>{order.id}</b> — you'll need it for warranty support.
      </p>
    </div>
  );
}
