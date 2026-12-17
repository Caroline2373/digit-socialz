import { NextResponse } from "next/server";
import {
  getTicket,
  supportDemoMode,
  SupportError,
  ticketUrl,
} from "@/lib/support";
import { isValidEmail, normalizeEmail } from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { sendPlainEmail } from "@/lib/notify";
import { SITE_NAME, WHATSAPP_DISPLAY } from "@/lib/data";

export const dynamic = "force-dynamic";

/**
 * POST /api/support/tickets/track — customer re-requests their
 * private ticket link by reference + email. Response is generic
 * either way (no ticket-existence oracle); the signed link is only
 * emailed to the ticket's own address on an exact match.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const ref = String(body?.ref || "").trim().toUpperCase();
  const email = normalizeEmail(body?.email);
  if (!ref || !isValidEmail(email))
    return NextResponse.json(
      { error: "Enter your ticket reference and the email used on the ticket." },
      { status: 400 },
    );

  const blocked = enforceRateLimits([
    { key: `support-track:ip:${clientIp(req)}`, rule: { limit: 10, windowMs: 60 * 60_000 } },
    { key: `support-track:email:${email}`, rule: { limit: 5, windowMs: 60 * 60_000 } },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many checks in a short time. Please wait, or message us on WhatsApp.",
    );

  const generic = {
    ok: true,
    message:
      "If that ticket matches the email, we have sent its private link to your inbox. Check spam too.",
  };
  try {
    const ticket = await getTicket(ref);
    if (!ticket || ticket.customerEmail.toLowerCase() !== email)
      return NextResponse.json(generic);
    const url = await ticketUrl(new URL(req.url).origin, ticket);
    void sendPlainEmail({
      to: ticket.customerEmail,
      name: ticket.customerName,
      subject: `${SITE_NAME} support ticket ${ticket.ref} — your link`,
      body: [
        `Hi ${ticket.customerName}, here is your support ticket link.`,
        "",
        `Ticket: ${ticket.ref}`,
        `Status: ${ticket.status}`,
        "",
        `View the conversation and reply here: ${url}`,
        "",
        `Keep that link private — it opens your ticket. For urgent help, WhatsApp support: ${WHATSAPP_DISPLAY}.`,
      ].join("\n"),
    }).catch(() => {});
    return NextResponse.json({
      ...generic,
      ...(supportDemoMode() ? { ticketUrl: url, status: ticket.status } : {}),
    });
  } catch (e) {
    if (e instanceof SupportError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[support] ticket track failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(generic);
  }
}
