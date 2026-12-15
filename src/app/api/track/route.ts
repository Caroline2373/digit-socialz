import { NextResponse } from "next/server";
import { deliveriesForOrder, findVariants, getOrder } from "@/lib/store";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/track { orderId, email } — both must match.
 * Rate limited (per-isolate): a match returns the delivered
 * credentials, so order-id/email guessing must be slowed down.
 * The IP bucket is generous (shared CGNAT); the order bucket is
 * the tight one.
 */
const IP_RULE = { limit: 60, windowMs: 15 * 60_000 }; // 60 / IP / 15 min
const ORDER_IP_RULE = { limit: 10, windowMs: 15 * 60_000 }; // 10 / order+IP / 15 min

export async function POST(req: Request) {
  const { orderId, email } = await req.json().catch(() => ({}));
  const ip = clientIp(req);
  const orderKey = String(orderId ?? "").trim().toUpperCase().slice(0, 64);
  const blocked = enforceRateLimits([
    { key: `track:ip:${ip}`, rule: IP_RULE },
    ...(orderKey ? [{ key: `track:order-ip:${orderKey}:${ip}`, rule: ORDER_IP_RULE }] : []),
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many tracking attempts. Please wait a few minutes and try again."
    );
  try {
    const order = await getOrder((orderId || "").trim());
    if (!order || order.email !== (email || "").trim().toLowerCase())
      return NextResponse.json({ error: "No order found for that ID + email combination." }, { status: 404 });
    const deliveries = await deliveriesForOrder(order.id);
    // One catalog load for all deliveries (was one per delivery).
    const found = await findVariants(
      deliveries.map((d) => d.variantId), { includeInactive: true });
    return NextResponse.json({
      id: order.id, status: order.status, totalNgn: order.totalNgn, createdAt: order.createdAt,
      items: order.items,
      deliveries: deliveries.map((d) => {
        const hit = found.get(d.variantId);
        const item = order.items.find((i) => i.variantId === d.variantId);
        return {
          productName: hit?.product.name ?? item?.productName ?? d.variantId,
          variantLabel: hit?.variant.label ?? item?.variantLabel ?? "",
          secret: d.secret,
        };
      }),
    });
  } catch (e) {
    console.error("[track] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not look up that order right now. Please try again in a moment." },
      { status: 500 }
    );
  }
}
