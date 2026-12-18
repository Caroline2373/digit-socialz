import { NextResponse } from "next/server";
import { getOrderByReference } from "@/lib/store";
import { PAYMENTS_NOT_CONFIGURED_MSG, paymentsNotConfigured, verifyAndFulfill } from "@/lib/payments";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/paystack/verify { reference }
 * Confirms payment with Paystack (auto-approves in demo mode),
 * then atomically allocates stock and delivers. Idempotent.
 * Wallet deposits verify via /api/wallet/verify instead; wallet
 * orders are already debited + delivered by /api/orders and are
 * rejected here so they can never be "verified" without a debit.
 */
export async function POST(req: Request) {
  // Light rate limit (per-isolate): verify calls Paystack's API and
  // triggers fulfilment. Idempotent, so this only stops hammering.
  const blocked = enforceRateLimits([
    { key: `paystack-verify:ip:${clientIp(req)}`, rule: { limit: 60, windowMs: 15 * 60_000 } },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many verification attempts. Please wait a few minutes and try again."
    );
  if (paymentsNotConfigured())
    return NextResponse.json({ error: PAYMENTS_NOT_CONFIGURED_MSG }, { status: 503 });
  try {
    const { reference } = await req.json();
    if (typeof reference === "string" && reference.startsWith("wdep_"))
      return NextResponse.json(
        { error: "That is a wallet deposit reference — verify it from your wallet page." },
        { status: 400 }
      );
    const order = await getOrderByReference(reference || "");
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.paymentMethod === "wallet" && order.status !== "delivered")
      return NextResponse.json(
        { error: "This order is paid from the wallet — it cannot be verified with Paystack." },
        { status: 400 }
      );
    const result = await verifyAndFulfill(order);
    return NextResponse.json({
      ok: true, orderId: order.id, status: order.status,
      refunded: "refunded" in result && result.refunded === true,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Verification failed" }, { status: 400 });
  }
}
