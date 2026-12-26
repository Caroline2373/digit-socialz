import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { createSellerOrder, getStoreBySlug, initializeSellerPayment, cancelUnpaidSellerOrder, SellerSetupPendingError } from "@/lib/seller-stores";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const sectionGate = await sectionApiGate("seller"); if (sectionGate) return sectionGate;
  const limited = enforceRateLimits([{ key: `seller-order:${clientIp(req)}`, rule: { limit: 20, windowMs: 15 * 60_000 } }]);
  if (limited) return rateLimitedResponse(limited);
  const body = await req.json().catch(() => ({}));
  try {
    const store = await getStoreBySlug(String(body.slug ?? ""));
    if (!store || store.status !== "active")
      return NextResponse.json({ error: "This store is not available." }, { status: 404 });
    // Checkout details are required before any order is created.
    const name = String(body.customerName ?? "").trim();
    const email = String(body.customerEmail ?? "").trim().toLowerCase();
    const phoneDigits = String(body.customerPhone ?? "").replace(/\D/g, "");
    if (name.length < 2) return NextResponse.json({ error: "Enter your name to continue." }, { status: 400 });
    if (phoneDigits.length < 10) return NextResponse.json({ error: "Enter a valid WhatsApp number to continue." }, { status: 400 });
    if (body.payOnline === true && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return NextResponse.json({ error: "Enter a valid email — your receipt and delivery go there." }, { status: 400 });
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
    const { order, product, duplicate } = await createSellerOrder(store, body);
    const { platformFeeKobo: _fee, sellerAmountKobo: _seller, ...publicOrder } = order;
    if (body.payOnline === true) {
      // Pay online means Paystack — never a WhatsApp fallback. If
      // initialize fails, cancel the unpaid order, restore stock,
      // and tell the buyer plainly so they can retry.
      try {
        const url = new URL(req.url);
        const onStoreHost = url.hostname === `${store.slug}.digitsocialz.com.ng`
          || (store.customDomain && url.hostname === store.customDomain);
        const callback = onStoreHost
          ? `${url.origin}/?paid=${order.ref}`
          : `${url.origin}/store-preview/${store.slug}?paid=${order.ref}`;
        const authorizationUrl = await initializeSellerPayment(store, order, callback);
        return NextResponse.json({ order: publicOrder, authorizationUrl, duplicate });
      } catch (e) {
        if (!duplicate) await cancelUnpaidSellerOrder(order);
        return NextResponse.json({
          error: duplicate
            ? "This payment was already started. Check your email or wait a few minutes, then try again — you have not been charged twice."
            : (e instanceof Error ? e.message : "Payment could not start. Please try again."),
        }, { status: 502 });
      }
    }
    const waText = encodeURIComponent(
      `Hello ${store.name}, I want to order:\n${order.quantity} × ${product.name}\nTotal: ₦${(order.totalKobo / 100).toLocaleString("en-GB")}\nOrder ref: ${order.ref}\nName: ${order.customerName}`);
    const whatsappUrl = store.whatsapp ? `https://wa.me/${store.whatsapp}?text=${waText}` : null;
    return NextResponse.json({ order: publicOrder, whatsappUrl, duplicate });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Order failed.",
      ...(e instanceof SellerSetupPendingError ? { setupPending: true } : {}) },
      { status: e instanceof SellerSetupPendingError ? 503 : 400 });
  }
}
