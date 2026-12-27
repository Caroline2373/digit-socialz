import { NextResponse } from "next/server";
import { notifyCustomerTelegramReply } from "@/lib/telegram";
import {
  addMessage,
  agentCanAccessTicket,
  assignTicket,
  claimTicket,
  escalateTicket,
  getCurrentAgent,
  getTicket,
  listAgents,
  listMessages,
  listTickets,
  markTicketRead,
  logSupportAudit,
  publicAgent,
  setTicketStatus,
  SupportError,
  ticketUrl,
  TICKET_STATUSES,
  type SupportTicket,
  type TicketStatus,
} from "@/lib/support";
import {
  deliveriesForOrder,
  getOrder,
  getOrderByReference,
  listOrdersByEmail,
} from "@/lib/store";
import { listVtuTxns, resolvePendingVtu, type VtuTxn } from "@/lib/vtu";
import { findSmsOrderForSupport, listSmsOrdersByEmail, safeSupportSms } from "@/lib/sms-verification";
import {
  closeSupportTicket,
  customerRecentTransactions,
  safeSupportOrder,
  safeSupportVtu,
} from "@/lib/support-actions";
import { sendAdminAlertEmail, sendDeliveryEmail, sendPlainEmail } from "@/lib/notify";
import { notifyAdminTelegramAlert } from "@/lib/admin-telegram-core";
import { SITE_NAME } from "@/lib/data";
import { sweepSupportEscalations } from "@/lib/telegram";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import type { Order } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Support desk API (/ds-support). Agent session required; agents on
 * a temporary password are blocked until they set their own.
 *
 * Read-only by design: order/VTU lookup returns status only —
 * never delivery credentials, VTU tokens/PINs, provider cost,
 * wallet balances/liability or revenue. No manual refunds, no
 * product/price/stock editing. Every action is audit-logged with
 * the agent's Support ID.
 *
 * Scoping: an agent only ever sees tickets assigned to them or
 * unassigned (list, thread and every action); admin sees all.
 * GET  ?filter=new|open|waiting|resolved|mine|unassigned|all&search=
 * GET  ?ticket=TKT-XXXXXX   thread incl. internal notes + customer panel
 * POST {action, ...} reply | note | status | assign | escalate |
 *                    lookup | close | resend-delivery | vtu-requery
 */

const err = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

async function requireAgent() {
  const agent = await getCurrentAgent();
  if (!agent) return { agent: null, res: err("Sign in first.", 401) };
  if (agent.mustChangePassword)
    return {
      agent: null,
      res: err("Set your own password before using the support desk.", 403),
    };
  return { agent, res: null };
}

/* Sanitised views — the ONLY order/VTU shapes an agent can receive. */
const safeOrder = (o: Order, deliveryCount?: number) => ({
  ...safeSupportOrder(o),
  ...(deliveryCount !== undefined
    ? { deliveredItems: deliveryCount }
    : {}),
});

const safeVtu = safeSupportVtu;

async function lookup(qRaw: string, allowBrowse = false) {
  const q = qRaw.trim();
  if (!q) throw new SupportError("Enter an order ID, service reference or customer email.");
  const orders: ReturnType<typeof safeOrder>[] = [];
  const vtu: ReturnType<typeof safeVtu>[] = [];
  const sms: ReturnType<typeof safeSupportSms>[] = [];

  if (q.includes("@")) {
    // Scoped (Batch 1): email/phone browsing only inside an
    // accessible ticket for that same customer; standalone lookup
    // is exact order ID / reference only.
    if (!allowBrowse) return { orders, vtu, sms };
    const email = q.toLowerCase();
    for (const o of await listOrdersByEmail(email, { limit: 10 }))
      orders.push(safeOrder(o));
    const { txns } = await listVtuTxns(undefined, 200);
    for (const t of txns.filter((t) => t.email.toLowerCase() === email).slice(0, 10))
      vtu.push(safeVtu(t));
    for (const o of await listSmsOrdersByEmail(email, 10).catch(() => [])) sms.push(safeSupportSms(o));
    return { orders, vtu, sms };
  }

  const order =
    (await getOrder(q).catch(() => undefined)) ??
    (await getOrderByReference(q).catch(() => undefined));
  if (order) {
    const deliveries = await deliveriesForOrder(order.id).catch(() => []);
    orders.push(safeOrder(order, deliveries.length));
  }
  const { txns } = await listVtuTxns(undefined, 200);
  const phone = q.replace(/\D/g, "").replace(/^234/, "0");
  const exact = txns.find((t) => t.reference === q);
  if (exact) vtu.push(safeVtu(exact));
  else if (phone.length >= 10 && allowBrowse)
    for (const t of txns
      .filter((t) => t.recipient.replace(/\D/g, "").replace(/^234/, "0") === phone)
      .slice(0, 5))
      vtu.push(safeVtu(t));
  const smsOrder = await findSmsOrderForSupport(q).catch(() => null);
  if (smsOrder) sms.push(safeSupportSms(smsOrder));
  return { orders, vtu, sms };
}

async function customerPanel(ticket: SupportTicket) {
  // Recent orders + VTU + wallet, latest first, masked/read-only.
  return customerRecentTransactions(ticket, 8);
}

export async function GET(req: Request) {
  const { agent, res } = await requireAgent();
  if (!agent) return res;
  const blocked = enforceRateLimits([
    { key: `support-desk-get:${agent.id}:${clientIp(req)}`, rule: { limit: 600, windowMs: 60 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  const url = new URL(req.url);
  void sweepSupportEscalations(url.origin).catch(() => {});
  try {
    const ticketRef = url.searchParams.get("ticket");
    if (ticketRef) {
      const ticket = await getTicket(ticketRef);
      if (!ticket || !agentCanAccessTicket(ticket, agent.id))
        return err("Ticket not found.", 404);
      await markTicketRead(ticket.ref, "agent");
      const [messages, panel, agents] = await Promise.all([
        listMessages(ticket.ref, { includeInternal: true }),
        customerPanel(ticket),
        listAgents(),
      ]);
      return NextResponse.json({
        agent: publicAgent(agent),
        ticket,
        messages,
        panel,
        agents: agents.agents.filter((a) => a.active),
      });
    }

    const filter = url.searchParams.get("filter") || "attention";
    const search = url.searchParams.get("search") || "";
    // One fetch, filtered + counted here so every filter tab shows
    // its count and "Needs reply" (unread/new first) is the default.
    const [{ tickets: scoped, setupPending }, agents] = await Promise.all([
      listTickets({ search, limit: 200 }),
      listAgents(),
    ]);
    const all = scoped.filter((t) => agentCanAccessTicket(t, agent.id));
    const counts = {
      attention: all.filter((t) => t.unreadForAgent && t.status !== "resolved").length,
      new: all.filter((t) => t.status === "new").length,
      open: all.filter((t) => t.status === "open").length,
      waiting: all.filter((t) => t.status === "waiting").length,
      resolved: all.filter((t) => t.status === "resolved").length,
      mine: all.filter((t) => t.assignedAgentId === agent.id && t.status !== "resolved").length,
      unassigned: all.filter((t) => !t.assignedAgentId && t.status !== "resolved").length,
      all: all.length,
    };
    const tickets =
      filter === "attention" ? all.filter((t) => t.unreadForAgent && t.status !== "resolved")
      : filter === "mine" ? all.filter((t) => t.assignedAgentId === agent.id)
      : filter === "unassigned" ? all.filter((t) => !t.assignedAgentId)
      : TICKET_STATUSES.includes(filter as TicketStatus) ? all.filter((t) => t.status === filter)
      : all;
    return NextResponse.json({
      agent: publicAgent(agent),
      tickets,
      counts,
      agents: agents.agents.filter((a) => a.active),
      setupPending,
    });
  } catch (e) {
    if (e instanceof SupportError) return err(e.message, e.status);
    console.error("[support] desk GET failed:", e instanceof Error ? e.message : e);
    return err("Could not load the support desk.", 500);
  }
}

export async function POST(req: Request) {
  const { agent, res } = await requireAgent();
  if (!agent) return res;
  const blocked = enforceRateLimits([
    {
      key: `support-desk:${agent.id}:${clientIp(req)}`,
      rule: { limit: 240, windowMs: 60 * 60_000 },
    },
  ]);
  if (blocked) return rateLimitedResponse(blocked);

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || "");
  const ref = String(body?.ticketRef || "").trim().toUpperCase();

  try {
    if (action === "lookup") {
      const q = String(body?.query || "");
      let allowBrowse = false;
      if (ref) {
        const t = await getTicket(ref).catch(() => null);
        if (t && agentCanAccessTicket(t, agent.id)) {
          const qn = q.trim().toLowerCase();
          allowBrowse = qn === t.customerEmail.toLowerCase()
            || (qn.replace(/\D/g, "").length >= 10
              && qn.replace(/\D/g, "").slice(-10) === String(t.customerPhone || "").replace(/\D/g, "").slice(-10));
        }
      }
      const result = await lookup(q, allowBrowse);
      await logSupportAudit(agent.id, "lookup", "", q.slice(0, 80));
      return NextResponse.json({ ok: true, ...result });
    }

    const ticket = ref ? await getTicket(ref) : null;
    if (!ticket || !agentCanAccessTicket(ticket, agent.id))
      return err("Ticket not found.", 404);

    if (action === "reply" || action === "note") {
      const internal = action === "note";
      const result = await addMessage({
        ticket,
        senderType: "agent",
        senderName: `${agent.name} (${agent.id})`,
        agentId: agent.id,
        body: String(body?.message || ""),
        internal,
        nextStatus: internal ? undefined : "waiting",
      });
      // First agent touch claims an unassigned ticket.
      let updated = result.ticket;
      if (!internal && !updated.assignedAgentId)
        updated = await assignTicket(updated.ref, agent.id).catch(() => updated);
      await logSupportAudit(
        agent.id,
        internal ? "ticket_internal_note" : "ticket_reply",
        ticket.ref
      );
      if (!internal) {
        const url = await ticketUrl(new URL(req.url).origin, updated);
        void sendPlainEmail({
          to: updated.customerEmail,
          name: updated.customerName,
          subject: `${SITE_NAME} support ticket ${updated.ref} — reply`,
          body: [
            `Hi ${updated.customerName}, support replied to your ticket ${updated.ref}:`,
            "",
            result.message.body,
            "",
            `Reply here: ${url}`,
            "Or sign in and open My support in your account.",
          ].join("\n"),
        }).catch(() => {});
        void notifyCustomerTelegramReply(updated, result.message.body).catch(() => {});
      }
      return NextResponse.json({ ok: true, ticket: updated, message: result.message });
    }

    if (action === "close" || (action === "status" && String(body?.status || "") === "resolved")) {
      const result = await closeSupportTicket({
        ticket,
        agent,
        closingMessage: String(body?.message || body?.closingMessage || ""),
        via: "desk",
        origin: new URL(req.url).origin,
      });
      return NextResponse.json({ ok: true, ticket: result.ticket, alreadyClosed: result.alreadyClosed });
    }

    if (action === "status") {
      const status = String(body?.status || "") as TicketStatus;
      if (!TICKET_STATUSES.includes(status)) return err("Unknown status.");
      const updated = await setTicketStatus(ticket.ref, status);
      await logSupportAudit(agent.id, "ticket_status", ticket.ref, status);
      return NextResponse.json({ ok: true, ticket: updated });
    }

    if (action === "assign") {
      const target =
        body?.agentId === null || body?.agentId === ""
          ? null
          : String(body?.agentId || agent.id);
      // Assign-to-me is a claim: never steal another agent's ticket.
      const updated = target === agent.id
        ? await claimTicket(ticket.ref, agent.id)
        : await assignTicket(ticket.ref, target);
      await logSupportAudit(
        agent.id,
        target === agent.id ? "ticket_claim" : "ticket_assign",
        ticket.ref,
        target ?? "unassigned"
      );
      return NextResponse.json({ ok: true, ticket: updated });
    }

    if (action === "escalate") {
      const note = String(body?.message || "").trim();
      const updated = await escalateTicket(ticket.ref);
      await addMessage({
        ticket: updated,
        senderType: "agent",
        senderName: `${agent.name} (${agent.id})`,
        agentId: agent.id,
        body: `Escalated to admin by ${agent.id}.${note ? ` ${note}` : ""}`,
        internal: true,
      }).catch(() => {});
      await logSupportAudit(agent.id, "ticket_escalate", ticket.ref, note.slice(0, 200));
      void notifyAdminTelegramAlert({ title: `🆘 Support escalated: ${ticket.ref}`,
        lines: [`Escalated by ${agent.name} (${agent.id})`, `Customer: ${ticket.customerName}`, `Subject: ${ticket.subject}`],
        buttons: [[{ text: "Support", callback_data: "view:support" }]] });
      void sendAdminAlertEmail(
        `${SITE_NAME} support escalation ${ticket.ref}`,
        [
          `Ticket ${ticket.ref} was escalated by ${agent.name} (${agent.id}).`,
          `Customer: ${ticket.customerName} <${ticket.customerEmail}>`,
          `Subject: ${ticket.subject}`,
          ...(ticket.orderRef ? [`Order/service reference: ${ticket.orderRef}`] : []),
          ...(note ? ["", note] : []),
          "",
          "Open the admin dashboard Support section to review all tickets.",
        ].join("\n")
      ).catch(() => {});
      return NextResponse.json({ ok: true, ticket: updated });
    }

    if (action === "resend-delivery") {
      const orderId = String(body?.orderId || ticket.orderRef || "").trim();
      const order = orderId ? await getOrder(orderId).catch(() => undefined) : undefined;
      if (!order) return err("Order not found. Look it up first.", 404);
      const deliveries = await deliveriesForOrder(order.id);
      if (!deliveries.length)
        return err("That order has no delivery to resend yet.");
      const sent = await sendDeliveryEmail(order, deliveries);
      await logSupportAudit(agent.id, "resend_delivery_email", ticket.ref, order.id);
      return NextResponse.json({
        ok: true,
        sent: sent.sent,
        message: sent.sent
          ? `Delivery email resent to ${order.email}.`
          : "Email could not be sent — ask the customer to check the order page.",
      });
    }

    if (action === "vtu-requery") {
      const reference = String(body?.reference || "").trim();
      if (!reference) return err("Enter the service reference.");
      const resolution = await resolvePendingVtu(reference);
      await logSupportAudit(
        agent.id,
        "vtu_requery",
        ticket.ref,
        `${reference} -> ${resolution.action}`
      );
      return NextResponse.json({
        ok: true,
        action: resolution.action,
        transaction: safeVtu(resolution.transaction),
      });
    }

    return err("Unknown action.");
  } catch (e) {
    if (e instanceof SupportError) return err(e.message, e.status);
    console.error("[support] desk POST failed:", e instanceof Error ? e.message : e);
    return err("Request failed. Try again.", 500);
  }
}
