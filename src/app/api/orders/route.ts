import { NextResponse } from "next/server";
import { createOrder } from "@/lib/store";

export const dynamic = "force-dynamic";

/** POST /api/orders — create a pending order from cart lines. */
export async function POST(req: Request) {
  try {
    const { name, email, whatsapp, items } = await req.json();
    if (!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") || !whatsapp?.trim())
      return NextResponse.json({ error: "Please fill in your name, a valid email and WhatsApp number." }, { status: 400 });
    if (!Array.isArray(items) || items.length === 0)
      return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
    const order = await createOrder({ customerName: name, email, whatsapp, items });
    return NextResponse.json({ id: order.id, reference: order.reference, totalNgn: order.totalNgn });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
