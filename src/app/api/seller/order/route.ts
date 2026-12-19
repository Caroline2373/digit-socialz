import { NextResponse } from "next/server";
import { createSellerOrder, getStoreBySlug, initializeSellerPayment, SellerSetupPendingError } from "@/lib/seller-stores";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const limited = enforceRateLimits([{ key: `seller-order:${clientIp(req)}`, rule: { limit: 20, windowMs: 15 * 60_000 } }]);
  if (limited) return rateLimitedResponse(limited);
  const body = await req.json().catch(() => ({}));
  try {
    const store = await getStoreBySlug(String(body.slug ?? ""));
    if (!store || store.status !== "active")
      return NextResponse.json({ error: "This store is not available." }, { status: 404 });
    // Signed-in Digit Socialz users confirm online payment with
    // their transaction PIN; guest storefront buyers pay by card.
    if (body.payOnline === true) {
      const customer = await getCurrentCustomer({ allowRefresh: true }).catch(() => null);
      if (customer) {
        try { await verifyTransactionPin(customer.id, body.pin); }
        catch (e) {
          if (e instanceof PinError)
            return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
          throw e;
        }
      }
    }
    const { order, product } = await createSellerOrder(store, body);
    const waText = encodeURIComponent(
      `Hello ${store.name}, I want to order:\n${order.quantity} × ${product.name}\nTotal: ₦${(order.totalKobo / 100).toLocaleString("en-GB")}\nOrder ref: ${order.ref}\nName: ${order.customerName}`);
    const whatsappUrl = store.whatsapp ? `https://wa.me/${store.whatsapp}?text=${waText}` : null;
    let authorizationUrl: string | null = null;
    let paymentNote: string | null = null;
    if (body.payOnline === true) {
      try {
        const origin = new URL(req.url).origin;
        authorizationUrl = await initializeSellerPayment(store, order,
          `${origin}/store-preview/${store.slug}?paid=${order.ref}`);
      } catch (e) { paymentNote = e instanceof Error ? e.message : "Online payment unavailable."; }
    }
    const { platformFeeKobo: _fee, sellerAmountKobo: _seller, ...publicOrder } = order;
    return NextResponse.json({ order: publicOrder, whatsappUrl, authorizationUrl, paymentNote });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Order failed.",
      ...(e instanceof SellerSetupPendingError ? { setupPending: true } : {}) },
      { status: e instanceof SellerSetupPendingError ? 503 : 400 });
  }
}
