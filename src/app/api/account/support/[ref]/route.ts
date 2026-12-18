import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import {
  addMessage, getTicket, listMessages, logSupportAudit, markTicketRead,
  SupportError, ticketBelongsToCustomer,
} from "@/lib/support";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { notifyTelegramTicket } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/**
 * Signed-in customer's own ticket thread. Ownership: a ticket
 * pinned to an account belongs to that account only; email
 * matching is for guest tickets (user_id null) only.
 * Internal notes are never returned.
 */
async function ownTicket(ref: string) {
  const customer = await getCurrentCustomer({ allowRefresh: true }).catch(() => null);
  if (!customer) return { customer: null, ticket: null };
  const ticket = await getTicket(ref).catch(() => null);
  if (!ticket) return { customer, ticket: null };
  const owns = ticketBelongsToCustomer(ticket, customer);
  return { customer, ticket: owns ? ticket : null };
}

export async function GET(_req: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const { customer, ticket } = await ownTicket(ref);
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!ticket) return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  const messages = await listMessages(ticket.ref, { includeInternal: false });
  await markTicketRead(ticket.ref, "customer");
  return NextResponse.json({
    ticket: {
      ref: ticket.ref, subject: ticket.subject, status: ticket.status,
      orderRef: ticket.orderRef, createdAt: ticket.createdAt,
    },
    messages: messages.map((m) => ({
      id: m.id, senderType: m.senderType, senderName: m.senderName,
      agentId: m.agentId, body: m.body, createdAt: m.createdAt,
    })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const blocked = enforceRateLimits([
    { key: `support-account-reply:ip:${clientIp(req)}`, rule: { limit: 30, windowMs: 60 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  const body = await req.json().catch(() => ({}));
  const { customer, ticket } = await ownTicket(ref);
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!ticket) return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  const message = String(body?.message || "").trim();
  if (!message) return NextResponse.json({ error: "Write a reply first." }, { status: 400 });
  try {
    const result = await addMessage({
      ticket, senderType: "customer",
      senderName: customer.name || ticket.customerName,
      body: message, internal: false, nextStatus: "open",
    });
    await logSupportAudit("customer", "ticket_customer_reply", ticket.ref);
    await notifyTelegramTicket({ ticket: result.ticket, kind: "customer-reply", preview: message, origin: new URL(req.url).origin });
    return NextResponse.json({
      ok: true, status: result.ticket.status,
      message: {
        id: result.message.id, senderType: "customer",
        senderName: result.message.senderName, agentId: null,
        body: result.message.body, createdAt: result.message.createdAt,
      },
    });
  } catch (e) {
    if (e instanceof SupportError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Could not send reply." }, { status: 500 });
  }
}
