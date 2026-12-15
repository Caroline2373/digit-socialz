import { NextResponse } from "next/server";
import { getOrderByReference } from "@/lib/store";
import { verifyAndFulfill, verifyWebhookSignature } from "@/lib/payments";

export const dynamic = "force-dynamic";

/**
 * POST /api/paystack/webhook
 * Set this URL in Paystack Dashboard -> Settings -> API Keys & Webhooks.
 * This is the safety net: even if the buyer closes the tab after paying,
 * Paystack tells us and delivery still happens automatically.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!(await verifyWebhookSignature(raw, req.headers.get("x-paystack-signature"))))
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  try {
    const event = JSON.parse(raw);
    if (event.event === "charge.success") {
      const order = await getOrderByReference(event.data?.reference || "");
      if (order) await verifyAndFulfill(order); // idempotent
    }
  } catch (e) {
    console.error("[webhook]", e);
  }
  return NextResponse.json({ received: true });
}
