import type { Delivery, Order } from "./types";
import { SITE_NAME, TELEGRAM_SUPPORT_DISPLAY } from "./data";
import { SITE_URL } from "./site";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";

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

/**
 * Batch 5 (audit 27): email failures used to be console-log only,
 * so a broken sender/quota could silently stop delivery mail.
 * Production failures now alert the admin on Telegram (independent
 * of the email provider) and via ADMIN_ALERT_EMAIL, throttled to
 * one alert per kind+provider per 10 minutes per instance so an
 * outage does not flood. Never includes delivery secrets, bodies
 * or full customer addresses. Fail-open: alerting never throws
 * into the order/support flow.
 */
const g = globalThis as any;
const emailAlertAt: Map<string, number> = (g.__emailAlertAt ??= new Map());
async function alertEmailFailure(kind: string, provider: string, detail: string) {
  try {
    if (process.env.NODE_ENV !== "production") return;
    const key = `${kind}:${provider}`;
    const now = Date.now();
    if (now - (emailAlertAt.get(key) ?? 0) < 10 * 60_000) return;
    emailAlertAt.set(key, now);
    const lines = [
      `Email kind: ${kind}`,
      `Provider: ${provider}`,
      detail,
      "Customer still sees their delivery/ticket on the website. Check Brevo sender, quota and EMAIL_FROM in Cloudflare, then resend from admin/support if needed.",
    ];
    await Promise.allSettled([
      notifyAdminTelegramAlert({ title: "⚠️ Email sending failed", lines }),
      sendAdminAlertEmail(`${SITE_NAME} email failure (${kind} via ${provider})`, lines.join("\n")),
    ]);
  } catch { /* alerts never break the underlying flow */ }
}

export async function sendDeliveryEmail(order: Order, deliveries: Delivery[]) {
  try {
    return await sendDeliveryEmailInner(order, deliveries);
  } catch (e) {
    // Network/timeout from the provider: report not-sent (callers
    // check .sent for resend flows) instead of throwing, and alert.
    console.error("[email] delivery email failed:", e instanceof Error ? e.message : e);
    await alertEmailFailure("delivery", "unknown", `Order ${order.id}: email request threw an exception (network/timeout).`);
    return { sent: false, demo: false, provider: "unknown" as const };
  }
}

async function sendDeliveryEmailInner(order: Order, deliveries: Delivery[]) {
  const subject = `Your ${SITE_NAME} order ${order.id} — delivered`;
  const body = [
    `Hi ${order.customerName}, thanks for buying from ${SITE_NAME}!`,
    `Order ${order.id} is delivered:`,
    "",
    ...deliveries.map((d, i) => `--- Item ${i + 1} ---\n${d.secret}`),
    "",
    `Keep this email safe — you can also view this delivery anytime on the Track Order page with order ID ${order.id} + this email.`,
    // Ticket-first (audit 27): support tickets are the main
    // channel; WhatsApp is the backup, never delivery.
    `Need help? Raise a support ticket: ${SITE_URL}/contact (include order ID ${order.id}). Replies come in your account and by email.`,
    `Telegram: ${TELEGRAM_SUPPORT_DISPLAY}`,
  ].join("\n");

  if (process.env.BREVO_API_KEY) {
    const sender = parseSender(process.env.EMAIL_FROM);
    if (!sender.email) {
      console.error(
        "[email] Brevo error: EMAIL_FROM is not set — set it to the verified Brevo sender address."
      );
      await alertEmailFailure("delivery", "brevo", `Order ${order.id}: EMAIL_FROM is not set.`);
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
    if (!res.ok) {
      console.error("[email] Brevo error", res.status, await res.text());
      await alertEmailFailure("delivery", "brevo", `Order ${order.id}: Brevo returned HTTP ${res.status}.`);
    }
    return { sent: res.ok, demo: false, provider: "brevo" as const };
  }

  if (!process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === "production") {
      // Misconfiguration, not demo: never write delivered secrets
      // to platform logs. The order page still shows the delivery.
      console.error(
        `[email] No email provider configured — delivery email for order ${order.id} was NOT sent. Set BREVO_API_KEY + EMAIL_FROM.`
      );
      await alertEmailFailure("delivery", "none", `Order ${order.id}: no email provider configured.`);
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
  if (!res.ok) {
    console.error("[email] Resend error", res.status, await res.text());
    await alertEmailFailure("delivery", "resend", `Order ${order.id}: Resend returned HTTP ${res.status}.`);
  }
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
        await alertEmailFailure("plain", "brevo", "EMAIL_FROM is not set.");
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
      if (!res.ok) {
        console.error("[email] Brevo error", res.status);
        await alertEmailFailure("plain", "brevo", `Brevo returned HTTP ${res.status}.`);
      }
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
      if (!res.ok) {
        console.error("[email] Resend error", res.status);
        await alertEmailFailure("plain", "resend", `Resend returned HTTP ${res.status}.`);
      }
      return { sent: res.ok, demo: false };
    }
  } catch (e) {
    console.error("[email] plain email failed:", e instanceof Error ? e.message : e);
    await alertEmailFailure("plain", "unknown", "Email request threw an exception (network/timeout).");
    return { sent: false, demo: false };
  }
  if (process.env.NODE_ENV === "production") {
    console.error("[email] No email provider configured — support email was NOT sent.");
    await alertEmailFailure("plain", "none", "No email provider configured.");
  } else {
    console.log(`[demo-email] To: ${to}\nSubject: ${subject}\n${body}`);
  }
  return { sent: false, demo: true };
}
