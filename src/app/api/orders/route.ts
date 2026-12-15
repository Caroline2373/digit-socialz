import { NextResponse } from "next/server";
import { createOrder } from "@/lib/store";
import { getCurrentCustomer, normalizeEmail } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/orders — create a pending order from cart lines.
 * Sign-in required, and the order email must match the account email
 * so delivery + history always land in the right account.
 */
export async function POST(req: Request) {
  try {
    const customer = await getCurrentCustomer({ allowRefresh: true });
    if (!customer)
      return NextResponse.json(
        { error: "Sign in to place an order." },
        { status: 401 }
      );
    const { name, email, whatsapp, items } = await req.json();
    if (!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") || !whatsapp?.trim())
      return NextResponse.json({ error: "Please fill in your name, a valid email and WhatsApp number." }, { status: 400 });
    if (normalizeEmail(email) !== customer.email)
      return NextResponse.json(
        { error: `Please use your account email (${customer.email}) so your delivery and order history stay in your account.` },
        { status: 400 }
      );
    if (!Array.isArray(items) || items.length === 0)
      return NextResponse.json({ error: "Your bag is empty." }, { status: 400 });
    const order = await createOrder({ customerName: name, email: customer.email, whatsapp, items });
    return NextResponse.json({ id: order.id, reference: order.reference, totalNgn: order.totalNgn });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
