import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import {
  addMessage,
  getTicket,
  listMessages,
  logSupportAudit,
  markTicketRead,
  SupportError,
  verifyTicketToken,
} from "@/lib/support";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { notifyTelegramTicket } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/**
 * Customer ticket thread via signed email link.
 * GET  /api/support/tickets/<ref>?token=...  — thread (no internal notes)
 * POST /api/support/tickets/<ref> {token, message} — customer reply
 * A bad token answers the same 404 as a missing ticket.
 */
async function loadTicket(req: Request, ref: string, token: unknown) {
  const ticket = await getTicket(ref).catch((e) => {
    if (e instanceof SupportError && e.status === 503) throw e;
    return null;
  });
  if (!ticket || !(await verifyTicketToken(ticket, token))) return null;
  void req;
  return ticket;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ ref: string }> }
) {
  const sectionGate = await sectionApiGate("support"); if (sectionGate) return sectionGate;
  const blocked = enforceRateLimits([
    { key: `support-thread-get:ip:${clientIp(req)}`, rule: { limit: 120, windowMs: 60 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  const { ref } = await params;
  const token = new URL(req.url).searchParams.get("token");
  try {
    const ticket = await loadTicket(req, ref, token);
    if (!ticket)
      return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    const messages = await listMessages(ticket.ref, { includeInternal: false });
    await markTicketRead(ticket.ref, "customer");
    return NextResponse.json({
      ticket: {
        ref: ticket.ref,
        subject: ticket.subject,
        status: ticket.status,
        orderRef: ticket.orderRef,
        customerName: ticket.customerName,
        createdAt: ticket.createdAt,
      },
      messages: messages.map((m) => ({
        id: m.id,
        senderType: m.senderType,
        senderName: m.senderName,
        agentId: m.agentId,
        body: m.body,
        createdAt: m.createdAt,
      })),
    });
  } catch (e) {
    if (e instanceof SupportError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Could not load ticket." }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ ref: string }> }
) {
  const sectionGate = await sectionApiGate("support"); if (sectionGate) return sectionGate;
  const { ref } = await params;
  const body = await req.json().catch(() => ({}));
  const blocked = enforceRateLimits([
    { key: `support-reply:ip:${clientIp(req)}`, rule: { limit: 20, windowMs: 60 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    const ticket = await loadTicket(req, ref, body?.token);
    if (!ticket)
      return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    const message = String(body?.message || "").trim();
    if (!message)
      return NextResponse.json({ error: "Write a reply first." }, { status: 400 });
    const result = await addMessage({
      ticket,
      senderType: "customer",
      senderName: ticket.customerName,
      body: message,
      internal: false,
      nextStatus: "open",
    });
    await logSupportAudit("customer", "ticket_customer_reply", ticket.ref);
    await notifyTelegramTicket({ ticket: result.ticket, kind: "customer-reply", preview: message, origin: new URL(req.url).origin });
    return NextResponse.json({
      ok: true,
      status: result.ticket.status,
      message: {
        id: result.message.id,
        senderType: result.message.senderType,
        senderName: result.message.senderName,
        agentId: null,
        body: result.message.body,
        createdAt: result.message.createdAt,
      },
    });
  } catch (e) {
    if (e instanceof SupportError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Could not send reply." }, { status: 500 });
  }
}
