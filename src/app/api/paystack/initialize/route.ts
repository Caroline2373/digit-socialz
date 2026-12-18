import { NextResponse } from "next/server";
import { getOrder } from "@/lib/store";
import { initializePayment, PAYMENTS_NOT_CONFIGURED_MSG, paymentsNotConfigured } from "@/lib/payments";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** POST /api/paystack/initialize { orderId } -> { demo, reference, authorizationUrl } */
export async function POST(req: Request) {
  const blocked = enforceRateLimits([
    { key: `paystack-init:ip:${clientIp(req)}`, rule: { limit: 60, windowMs: 15 * 60_000 } },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many payment attempts. Please wait a few minutes and try again."
    );
  if (paymentsNotConfigured())
    return NextResponse.json({ error: PAYMENTS_NOT_CONFIGURED_MSG }, { status: 503 });
  try {
    const { orderId } = await req.json();
    const order = await getOrder(orderId || "");
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    // Only the signed-in owner may start payment for an order
    // (order codes alone must not be enough to drive checkout).
    const customer = await getCurrentCustomer({ allowRefresh: true });
    if (!customer)
      return NextResponse.json({ error: "Sign in to complete payment." }, { status: 401 });
    const owns = order.userId
      ? order.userId === customer.id
      : order.email === customer.email;
    if (!owns)
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    // Wallet orders are debited + delivered by /api/orders directly;
    // they must never enter the Paystack flow.
    if (order.paymentMethod === "wallet")
      return NextResponse.json(
        { error: "This order is paid from the wallet — no Paystack payment is needed." },
        { status: 400 }
      );
    if (order.status === "delivered")
      return NextResponse.json({ demo: false, reference: order.reference, authorizationUrl: null, alreadyDelivered: true });
    const origin = new URL(req.url).origin;
    const callbackUrl = `${origin}/order/${order.id}?email=${encodeURIComponent(order.email)}&verify=1`;
    const result = await initializePayment(order, callbackUrl);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
