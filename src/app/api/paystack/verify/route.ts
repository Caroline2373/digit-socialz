import { NextResponse } from "next/server";
import { getOrderByReference } from "@/lib/store";
import { verifyAndFulfill } from "@/lib/payments";

export const dynamic = "force-dynamic";

/**
 * POST /api/paystack/verify { reference }
 * Confirms payment with Paystack (auto-approves in demo mode),
 * then atomically allocates stock and delivers. Idempotent.
 */
export async function POST(req: Request) {
  try {
    const { reference } = await req.json();
    const order = await getOrderByReference(reference || "");
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    await verifyAndFulfill(order);
    return NextResponse.json({ ok: true, orderId: order.id, status: order.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Verification failed" }, { status: 400 });
  }
}
