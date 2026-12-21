import { NextResponse } from "next/server";
import { sbSelect, sbUpdate } from "@/lib/supabase";
import { deliveredUnitsForOrder } from "@/lib/seller-vault";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
/** Buyer-only delivery reveal + dispute. Requires order ref AND the
 * exact email used at checkout; paid/fulfilled orders only. */
export async function POST(req: Request) {
  const limited = enforceRateLimits([{ key: `seller-delivery:${clientIp(req)}`, rule: { limit: 20, windowMs: 15 * 60_000 } }]);
  if (limited) return rateLimitedResponse(limited);
  const body = await req.json().catch(() => ({}));
  const ref = String(body.ref ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!ref || !email) return NextResponse.json({ error: "Enter your order ref and checkout email." }, { status: 400 });
  const rows = await sbSelect("seller_orders", { ref: `eq.${ref}`, limit: "1" }).catch(() => []);
  const order = rows[0];
  if (!order || String(order.customer_email ?? "").toLowerCase() !== email)
    return NextResponse.json({ error: "Order not found for that email." }, { status: 404 });
  if (body.action === "dispute") {
    if (!["paid", "fulfilled"].includes(order.status))
      return NextResponse.json({ error: "Only paid orders can be disputed." }, { status: 400 });
    const reason = String(body.reason ?? "").trim().slice(0, 500);
    if (reason.length < 5) return NextResponse.json({ error: "Describe the problem briefly." }, { status: 400 });
    await sbUpdate("seller_orders", { id: `eq.${order.id}` },
      { dispute_status: "open", dispute_reason: reason, updated_at: new Date().toISOString() }).catch(() => []);
    return NextResponse.json({ ok: true, message: "Problem reported. The seller has been notified." });
  }
  if (!["paid", "fulfilled"].includes(order.status))
    return NextResponse.json({ error: "Payment is not confirmed yet, so delivery is not available." }, { status: 402 });
  const units = await deliveredUnitsForOrder(order.id).catch(() => []);
  return NextResponse.json({ ok: true, status: order.status, units,
    message: units.length ? "Your delivery is below. Keep it private."
      : "Paid. The seller will deliver shortly — check your email and WhatsApp." });
}
