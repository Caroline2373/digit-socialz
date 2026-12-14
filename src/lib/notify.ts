import type { Delivery, Order } from "./types";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "./data";

/**
 * Delivery notifications — EMAIL + ORDER PAGE ONLY.
 * WhatsApp (09017020999) is a support contact, never a delivery channel.
 * Email: real send via Resend when RESEND_API_KEY is set, otherwise
 * logs to the server console (demo mode). The buyer always also sees
 * the delivery on the order page / Track Order page.
 * NOTE: Resend can only email arbitrary customers from a VERIFIED
 * domain (EMAIL_FROM on that domain). The onboarding@resend.dev test
 * sender only delivers to the Resend account owner's own inbox —
 * see README "Email delivery" before launch.
 */

export async function sendDeliveryEmail(order: Order, deliveries: Delivery[]) {
  const body = [
    `Hi ${order.customerName}, thanks for buying from ${SITE_NAME}!`,
    `Order ${order.id} is delivered:`,
    "",
    ...deliveries.map((d, i) => `--- Item ${i + 1} ---\n${d.secret}`),
    "",
    `Keep this email safe — you can also view this delivery anytime on the Track Order page with order ID ${order.id} + this email.`,
    `Need help? WhatsApp support: ${WHATSAPP_DISPLAY} (${whatsappLink(`Hi Digit Socialz! I need help with order ${order.id}.`)})`,
  ].join("\n");

  if (!process.env.RESEND_API_KEY) {
    console.log(`[demo-email] To: ${order.email}\nSubject: Your ${SITE_NAME} order ${order.id}\n${body}`);
    return { sent: false, demo: true };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "orders@example.com",
      to: [order.email],
      subject: `Your ${SITE_NAME} order ${order.id} — delivered ✅`,
      text: body,
    }),
  });
  if (!res.ok) console.error("[email] Resend error", res.status, await res.text());
  return { sent: res.ok, demo: false };
}
