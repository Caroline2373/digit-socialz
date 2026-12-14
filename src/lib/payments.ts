import crypto from "crypto";
import type { Order } from "./types";
import { fulfillOrder, setOrderStatus } from "./store";
import { sendDeliveryEmail } from "./notify";

/**
 * Paystack integration.
 * - With PAYSTACK_SECRET_KEY set: real initialize/verify/webhook flow.
 * - Without it, local dev: DEMO MODE — initialize returns a demo flag
 *   and the verify step "succeeds" so the full automated delivery can
 *   be tested with no real money.
 * - Without it, PRODUCTION: demo auto-approve is OFF unless
 *   ALLOW_DEMO_MODE=true is set explicitly. Otherwise initialize/
 *   verify fail with "payments not configured yet" instead of
 *   delivering stock for free on the public site.
 */

export const allowDemoMode = () =>
  process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_MODE === "true";
export const isDemoPayments = () => !process.env.PAYSTACK_SECRET_KEY && allowDemoMode();
export const paymentsNotConfigured = () => !process.env.PAYSTACK_SECRET_KEY && !allowDemoMode();
export const PAYMENTS_NOT_CONFIGURED_MSG =
  "Payments are not configured yet — checkout is not open. Please try again later or contact support on WhatsApp.";
const PAYSTACK_API = "https://api.paystack.co";

export async function initializePayment(order: Order, callbackUrl: string) {
  if (paymentsNotConfigured()) throw new Error(PAYMENTS_NOT_CONFIGURED_MSG);
  if (isDemoPayments()) {
    return { demo: true as const, reference: order.reference, authorizationUrl: null };
  }
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: order.email,
      amount: order.totalNgn * 100, // Paystack amount is in kobo
      reference: order.reference,
      callback_url: callbackUrl,
      metadata: { orderId: order.id, customerName: order.customerName, whatsapp: order.whatsapp },
    }),
  });
  const json = await res.json();
  if (!json.status) throw new Error(json.message || "Paystack initialize failed");
  return { demo: false as const, reference: order.reference, authorizationUrl: json.data.authorization_url as string };
}

/** Verify with Paystack (or auto-approve in demo), then auto-deliver. */
export async function verifyAndFulfill(order: Order) {
  if (order.status === "delivered") return { alreadyDelivered: true };
  if (paymentsNotConfigured()) throw new Error(PAYMENTS_NOT_CONFIGURED_MSG);
  if (!isDemoPayments()) {
    const res = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(order.reference)}`, {
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    const json = await res.json();
    const ok = json.status && json.data?.status === "success" && json.data.amount >= order.totalNgn * 100;
    if (!ok) {
      await setOrderStatus(order, "failed");
      throw new Error("Payment not successful");
    }
  }
  await setOrderStatus(order, "paid");
  const deliveries = await fulfillOrder(order); // atomic stock allocation
  // Delivery = email + order page only (WhatsApp is support-only).
  await Promise.allSettled([sendDeliveryEmail(order, deliveries)]);
  return { alreadyDelivered: false, deliveries };
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body. */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!process.env.PAYSTACK_SECRET_KEY || !signature) return false;
  const expected = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
