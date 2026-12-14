import { NextResponse } from "next/server";
import { getOrder } from "@/lib/store";
import { initializePayment } from "@/lib/payments";

export const dynamic = "force-dynamic";

/** POST /api/paystack/initialize { orderId } -> { demo, reference, authorizationUrl } */
export async function POST(req: Request) {
  try {
    const { orderId } = await req.json();
    const order = await getOrder(orderId || "");
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    const origin = new URL(req.url).origin;
    const callbackUrl = `${origin}/order/${order.id}?email=${encodeURIComponent(order.email)}&verify=1`;
    const result = await initializePayment(order, callbackUrl);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
