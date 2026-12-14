import { NextResponse } from "next/server";
import { deliveriesForOrder, findVariant, getOrder } from "@/lib/store";

export const dynamic = "force-dynamic";

/** POST /api/track { orderId, email } — both must match. */
export async function POST(req: Request) {
  const { orderId, email } = await req.json().catch(() => ({}));
  const order = await getOrder((orderId || "").trim());
  if (!order || order.email !== (email || "").trim().toLowerCase())
    return NextResponse.json({ error: "No order found for that ID + email combination." }, { status: 404 });
  const deliveries = await deliveriesForOrder(order.id);
  return NextResponse.json({
    id: order.id, status: order.status, totalNgn: order.totalNgn, createdAt: order.createdAt,
    items: order.items,
    deliveries: await Promise.all(deliveries.map(async (d) => {
      const found = await findVariant(d.variantId, { includeInactive: true });
      const item = order.items.find((i) => i.variantId === d.variantId);
      return {
        productName: found?.product.name ?? item?.productName ?? d.variantId,
        variantLabel: found?.variant.label ?? item?.variantLabel ?? "",
        secret: d.secret,
      };
    })),
  });
}
