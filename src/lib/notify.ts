import type { Delivery, Order } from "./types";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "./data";

/**
 * Delivery notifications — EMAIL + ORDER PAGE ONLY.
 * WhatsApp (09017020999) is a support contact, never a delivery channel.
 * The buyer always also sees the delivery on the order page /
 * Track Order page.
 *
 * Provider selection (first match wins):
 *  1. BREVO_API_KEY set  -> Brevo transactional email API.
 *     Brevo's free plan allows verifying a SINGLE sender email
 *     address (confirmation link, no domain/DNS needed), so this
 *     works before a custom domain exists. EMAIL_FROM must be
 *     that verified sender address (plain email, or "Name <email>").
 *  2. RESEND_API_KEY set -> Resend. NOTE: Resend can only email
 *     arbitrary customers from a VERIFIED domain (EMAIL_FROM on
 *     that domain). The onboarding@resend.dev test sender only
 *     delivers to the Resend account owner's own inbox.
 *  3. Neither set        -> demo mode: logs to the server console
 *     in development only. In production the delivery secret is
 *     NEVER logged (platform logs are not a delivery channel).
 * See README "Email delivery" for the exact setup steps.
 */

/** Parse EMAIL_FROM as "Name <email>" or a plain email address. */
function parseSender(raw: string | undefined): { name: string; email: string } {
  const value = (raw || "").trim();
  const match = value.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, "").trim();
    return { name: name || SITE_NAME, email: match[2] };
  }
  return { name: SITE_NAME, email: value };
}

export async function sendDeliveryEmail(order: Order, deliveries: Delivery[]) {
  const subject = `Your ${SITE_NAME} order ${order.id} — delivered`;
  const body = [
    `Hi ${order.customerName}, thanks for buying from ${SITE_NAME}!`,
    `Order ${order.id} is delivered:`,
    "",
    ...deliveries.map((d, i) => `--- Item ${i + 1} ---\n${d.secret}`),
    "",
    `Keep this email safe — you can also view this delivery anytime on the Track Order page with order ID ${order.id} + this email.`,
    `Need help? WhatsApp support: ${WHATSAPP_DISPLAY} (${whatsappLink(`Hi Digit Socialz! I need help with order ${order.id}.`)})`,
  ].join("\n");

  if (process.env.BREVO_API_KEY) {
    const sender = parseSender(process.env.EMAIL_FROM);
    if (!sender.email) {
      console.error(
        "[email] Brevo error: EMAIL_FROM is not set — set it to the verified Brevo sender address."
      );
      return { sent: false, demo: false, provider: "brevo" as const };
    }
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        sender,
        to: [{ email: order.email, name: order.customerName }],
        subject,
        textContent: body,
      }),
    });
    if (!res.ok) console.error("[email] Brevo error", res.status, await res.text());
    return { sent: res.ok, demo: false, provider: "brevo" as const };
  }

  if (!process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === "production") {
      // Misconfiguration, not demo: never write delivered secrets
      // to platform logs. The order page still shows the delivery.
      console.error(
        `[email] No email provider configured — delivery email for order ${order.id} was NOT sent. Set BREVO_API_KEY + EMAIL_FROM.`
      );
    } else {
      console.log(`[demo-email] To: ${order.email}\nSubject: ${subject}\n${body}`);
    }
    return { sent: false, demo: true, provider: "demo" as const };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "orders@example.com",
      to: [order.email],
      subject,
      text: body,
    }),
  });
  if (!res.ok) console.error("[email] Resend error", res.status, await res.text());
  return { sent: res.ok, demo: false, provider: "resend" as const };
}

/**
 * Admin security alert (e.g. successful dashboard login).
 * Only sent when ADMIN_ALERT_EMAIL is set; uses the same Brevo /
 * Resend provider as delivery email. Best-effort: callers must
 * never fail a login because an alert could not be sent.
 */
export async function sendAdminAlertEmail(subject: string, body: string) {
  const to = (process.env.ADMIN_ALERT_EMAIL || "").trim();
  if (!to) return { sent: false, skipped: true as const };
  try {
    if (process.env.BREVO_API_KEY) {
      const sender = parseSender(process.env.EMAIL_FROM);
      if (!sender.email) return { sent: false, skipped: false as const };
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: body }),
      });
      if (!res.ok) console.error("[email] admin alert Brevo error", res.status);
      return { sent: res.ok, skipped: false as const };
    }
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "orders@example.com",
          to: [to],
          subject,
          text: body,
        }),
      });
      if (!res.ok) console.error("[email] admin alert Resend error", res.status);
      return { sent: res.ok, skipped: false as const };
    }
  } catch (e) {
    console.error("[email] admin alert failed:", e instanceof Error ? e.message : e);
  }
  return { sent: false, skipped: false as const };
}

/**
 * Plain transactional email (support ticket confirmations/replies).
 * Same Brevo -> Resend -> demo selection as delivery email. The body
 * may contain a signed ticket link, so in production with no
 * provider configured the body is NEVER logged.
 */
export async function sendPlainEmail(input: {
  to: string;
  name?: string;
  subject: string;
  body: string;
}): Promise<{ sent: boolean; demo: boolean }> {
  const { to, name, subject, body } = input;
  try {
    if (process.env.BREVO_API_KEY) {
      const sender = parseSender(process.env.EMAIL_FROM);
      if (!sender.email) {
        console.error("[email] Brevo error: EMAIL_FROM is not set.");
        return { sent: false, demo: false };
      }
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          sender,
          to: [{ email: to, ...(name ? { name } : {}) }],
          subject,
          textContent: body,
        }),
      });
      if (!res.ok) console.error("[email] Brevo error", res.status);
      return { sent: res.ok, demo: false };
    }
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "orders@example.com",
          to: [to],
          subject,
          text: body,
        }),
      });
      if (!res.ok) console.error("[email] Resend error", res.status);
      return { sent: res.ok, demo: false };
    }
  } catch (e) {
    console.error("[email] plain email failed:", e instanceof Error ? e.message : e);
    return { sent: false, demo: false };
  }
  if (process.env.NODE_ENV === "production") {
    console.error("[email] No email provider configured — support email was NOT sent.");
  } else {
    console.log(`[demo-email] To: ${to}\nSubject: ${subject}\n${body}`);
  }
  return { sent: false, demo: true };
}
