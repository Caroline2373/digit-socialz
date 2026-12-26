import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import {
  addMessage,
  createTicket,
  supportDemoMode,
  SupportError,
  ticketUrl,
} from "@/lib/support";
import { getCurrentCustomer, isValidEmail, normalizeEmail } from "@/lib/customer-auth";
import { turnstileConfigured, verifyTurnstile } from "@/lib/turnstile";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { sendPlainEmail } from "@/lib/notify";
import { notifyTelegramTicket } from "@/lib/telegram";
import { SITE_NAME, TELEGRAM_SUPPORT_DISPLAY } from "@/lib/data";

export const dynamic = "force-dynamic";

/**
 * POST /api/support/tickets — customer opens a support ticket from
 * /contact. Turnstile-verified when configured (fails closed),
 * rate-limited per IP + email. Confirmation email carries the
 * signed thread link; Telegram chat stays available as backup.
 */
export async function POST(req: Request) {
  const sectionGate = await sectionApiGate("support"); if (sectionGate) return sectionGate;
  const body = await req.json().catch(() => ({}));
  const name = String(body?.name || "").trim();
  const email = normalizeEmail(body?.email);
  const phone = String(body?.phone || "").trim();
  const orderRef = String(body?.orderRef || "").trim();
  const subject = String(body?.subject || "").trim();
  const message = String(body?.message || "").trim();

  if (!name) return NextResponse.json({ error: "Enter your name." }, { status: 400 });
  if (!isValidEmail(email))
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (!subject)
    return NextResponse.json({ error: "Add a short subject." }, { status: 400 });
  if (message.length < 10)
    return NextResponse.json(
      { error: "Describe the problem in a bit more detail." },
      { status: 400 }
    );

  const blocked = enforceRateLimits([
    { key: `support-ticket:ip:${clientIp(req)}`, rule: { limit: 5, windowMs: 60 * 60_000 } },
    { key: `support-ticket:email:${email}`, rule: { limit: 3, windowMs: 60 * 60_000 } },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many tickets in a short time. Please wait a few minutes and try again."
    );

  if (turnstileConfigured()) {
    const host = req.headers.get("host") || "";
    const siteHost = (() => {
      try {
        return new URL(process.env.NEXT_PUBLIC_SITE_URL || "").hostname;
      } catch {
        return "";
      }
    })();
    const verdict = await verifyTurnstile(body?.turnstileToken, clientIp(req), {
      expectedAction: "support-ticket",
      expectedHostnames: [host, siteHost].filter(Boolean),
    });
    if (!verdict.ok)
      return NextResponse.json(
        { error: "Security check failed. Please complete it and try again." },
        { status: 403 }
      );
  }

  try {
    // Attach the account id only when signed in with the same email,
    // so a ticket can never be pinned to someone else's account.
    const customer = await getCurrentCustomer({ allowRefresh: true }).catch(() => null);
    const userId =
      customer && customer.email.toLowerCase() === email ? customer.id : null;

    const { ticket } = await createTicket({
      customerName: name,
      customerEmail: email,
      customerPhone: phone,
      userId,
      orderRef,
      subject,
      message,
    });

    // Guest impersonation guard (Batch 1): a ticket opened without
    // signing in is flagged to agents as unverified — anyone can
    // type someone else's email, so agents must verify identity
    // (order ID + account email reply) before acting on it.
    if (!userId) {
      await addMessage({ ticket, senderType: "system", senderName: "System",
        body: "⚠️ Unverified guest ticket: opened without signing in. The name/email above are NOT proven. Verify identity before sharing order details or making changes.",
        internal: true }).catch(() => {});
    }
    const origin = new URL(req.url).origin;
    const url = await ticketUrl(origin, ticket);
    // Telegram to linked agents; failures never block the ticket.
    await notifyTelegramTicket({ ticket, kind: "new", preview: message, origin });
    void sendPlainEmail({
      to: ticket.customerEmail,
      name: ticket.customerName,
      subject: `${SITE_NAME} support ticket ${ticket.ref} — received`,
      body: [
        `Hi ${ticket.customerName}, we received your support ticket.`,
        "",
        `Ticket: ${ticket.ref}`,
        `Subject: ${ticket.subject}`,
        ...(ticket.orderRef ? [`Order/service reference: ${ticket.orderRef}`] : []),
        "",
        `View the conversation and reply here: ${url}`,
        "",
        `Keep that link private — it opens your ticket. Telegram: ${TELEGRAM_SUPPORT_DISPLAY}.`,
      ].join("\n"),
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      ref: ticket.ref,
      // Signed thread path so the success CTA works for guests
      // too (the account page would bounce them to sign-in).
      // The same link is emailed; it opens only this ticket.
      ticketPath: new URL(url).pathname + new URL(url).search,
      ...(supportDemoMode() ? { ticketUrl: url } : {}),
    });
  } catch (e) {
    if (e instanceof SupportError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[support] ticket create failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not create your ticket. Please try again in a moment." },
      { status: 500 }
    );
  }
}
