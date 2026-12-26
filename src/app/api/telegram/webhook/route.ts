import { NextResponse } from "next/server";
import {
  addMessage,
  agentCanAccessTicket,
  claimTicket,
  claimTelegramUpdate,
  escalateTicket,
  findAgentByTelegramChat,
  findTelegramMessage,
  getTicket,
  linkTelegramByCode,
  listTickets,
  logSupportAudit,
  markTicketRead,
  recordTelegramMessage,
  setAgentAvailability,
  setTicketStatus,
  SupportError,
  ticketUrl,
  type AgentRecord,
  type SupportTicket,
} from "@/lib/support";
import {
  answerTelegramCallback,
  registerTelegramBotProfile,
  sendTelegramMessage,
  siteOrigin,
  sweepSupportEscalations,
  telegramConfigured,
  telegramWebhookSecret,
} from "@/lib/telegram";
import {
  SUPPORT_BOT_CANNED,
  supportCannedConfirmView,
  supportCannedView,
  supportDashboardView,
  supportHelpView,
  supportHistoryView,
  supportLookup,
  supportLookupView,
  supportSettingsView,
  supportTicketDetailView,
  supportTicketListView,
  type SupportBotView,
  type TicketListFilter,
} from "@/lib/support-telegram";
import { deliveriesForOrder, getOrder } from "@/lib/store";
import { resolvePendingVtu } from "@/lib/vtu";
import { safeSupportVtu } from "@/lib/support-actions";
import { sendAdminAlertEmail, sendDeliveryEmail, sendPlainEmail } from "@/lib/notify";
import { notifyAdminTelegramAlert } from "@/lib/admin-telegram-core";
import { closeSupportTicket } from "@/lib/support-actions";
import { SITE_NAME } from "@/lib/data";
import { handleCustomerCallback, handleCustomerMessage } from "@/lib/telegram-customer";
import {
  extractTelegramMedia, notifyCustomerTelegramMedia,
  notifyCustomerTelegramReply, registerAgentCommandsForChat,
  telegramMediaLabel, telegramMediaTooLarge, type TelegramMedia,
} from "@/lib/telegram";
import { timingSafeEqualStr } from "@/lib/crypto-util";
import { enforceRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/telegram/webhook — Support Telegram bot (v12 design,
 * same structure as Admin bot v2). Agents only, private chats
 * only, own + unassigned tickets only. Dashboard / Needs reply /
 * My tickets / Unassigned / Lookup / Settings keyboard, spaced
 * cards, pagination + search, Back/Home, ticket detail thread,
 * reply, internal note, quick (canned) replies with confirm,
 * masked history + read-only lookup, resend delivery email and
 * VTU requery (confirm + audit, tied to a ticket), claim,
 * escalate (confirm), resolve/close (confirm) / reopen,
 * online/offline. Plain text still replies to the active/latest
 * ticket. No credentials, refunds, revenue, bank or product
 * editing — those stay admin-only.
 *
 * Security: webhook secret header, update dedupe, rate limits,
 * deactivated agents blocked instantly, one Telegram per agent
 * (linking), 15-minute escalation sweep kept. Always 200 for
 * handled updates so Telegram retries cannot double-post.
 */

const NO_ACCESS =
  "🟠 Digit Socialz Support\n────────────\n\nThis Support ID is deactivated. Contact admin if this is a mistake.";

const ACTIVE_TICKET_MESSAGE_ID = 0;
const setActiveTicket = (chatId: string, agentId: string, ref: string) =>
  recordTelegramMessage({ chatId, messageId: ACTIVE_TICKET_MESSAGE_ID, ticketRef: ref, agentId });
const activeTicketRef = async (chatId: string) =>
  (await findTelegramMessage(chatId, ACTIVE_TICKET_MESSAGE_ID))?.ticketRef ?? null;

async function sendView(chatId: string, view: SupportBotView) {
  return sendTelegramMessage({ chatId, text: view.text, buttons: view.buttons });
}
async function reply(chatId: string, text: string, buttons?: SupportBotView["buttons"], persistentKeyboard = false) {
  return sendTelegramMessage({ chatId, text, buttons, persistentKeyboard });
}

type TicketSummary = Awaited<ReturnType<typeof listTickets>>["tickets"][number];
async function openAssignedTickets(agentId: string): Promise<TicketSummary[]> {
  const { tickets } = await listTickets({ assignedAgentId: agentId, limit: 50 });
  return tickets.filter((t) => t.status !== "resolved");
}
async function fallbackTicketRef(chatId: string, agentId: string) {
  const active = await activeTicketRef(chatId);
  if (active) {
    const t = await getTicket(active).catch(() => null);
    if (t && t.status !== "resolved" && agentCanAccessTicket(t, agentId)) return t.ref;
  }
  const mine = await openAssignedTickets(agentId);
  if (mine[0]) return mine[0].ref;
  const { tickets } = await listTickets({ assignedAgentId: null, limit: 20 });
  return tickets.find((t) => t.status !== "resolved")?.ref;
}

/* Force-reply prompts carry their target in the prompt text, so
   no extra state/SQL is needed; the agent's reply quotes it. */
const PROMPTS = {
  reply: "💬 Replying to ",
  note: "🔒 Internal note for ",
  close: "🟠 Closing message for ",
  search: "🔎 Search tickets",
  lookup: "🔎 Lookup order / data / airtime",
} as const;

async function prompt(
  chatId: string, agent: AgentRecord, text: string, placeholder: string, ticketRef?: string
) {
  if (ticketRef) await setActiveTicket(chatId, agent.id, ticketRef);
  const sent = await sendTelegramMessage({ chatId, text, forceReplyPlaceholder: placeholder });
  if (sent.ok && sent.messageId && ticketRef)
    await recordTelegramMessage({ chatId, messageId: sent.messageId, ticketRef, agentId: agent.id });
  return sent;
}
const promptReply = (chatId: string, agent: AgentRecord, ticket: SupportTicket) =>
  prompt(chatId, agent,
    `${PROMPTS.reply}${ticket.ref} · ${ticket.customerName}\n${ticket.subject}\n\nType your reply now — the customer sees it in My support and by email:`,
    `Reply to ${ticket.customerName}…`, ticket.ref);
const promptNote = (chatId: string, agent: AgentRecord, ticket: SupportTicket) =>
  prompt(chatId, agent,
    `${PROMPTS.note}${ticket.ref} · ${ticket.customerName}\n\nType the internal note now — only support/admin can see it, never the customer:`,
    "Internal note…", ticket.ref);
const promptClosingMessage = (chatId: string, agent: AgentRecord, ticket: SupportTicket) =>
  prompt(chatId, agent,
    `${PROMPTS.close}${ticket.ref} · ${ticket.customerName}\n\nType the closing message now — sending it closes the ticket and notifies the customer:`,
    "Closing message…", ticket.ref);

async function promptClose(chatId: string, agent: AgentRecord, ticket: SupportTicket) {
  if (ticket.status === "resolved") {
    await reply(chatId, `✅ ${ticket.ref} is already resolved.`, [
      [{ text: "🔁 Reopen ticket", callback_data: `reopen:${ticket.ref}` }],
      [{ text: "🏠 Home", callback_data: "view:dashboard" }],
    ]);
    return;
  }
  await setActiveTicket(chatId, agent.id, ticket.ref);
  await reply(chatId,
    `✅ Close ${ticket.ref} (${ticket.customerName})?\n${ticket.subject}\n\nThe customer will be notified. If they reply, it reopens.`,
    [
      [{ text: "✅ Confirm close", callback_data: `close-confirm:${ticket.ref}` }],
      [{ text: "✍️ Add closing message", callback_data: `close-msg:${ticket.ref}` }],
      [{ text: "⬅️ Cancel", callback_data: `open:${ticket.ref}` }],
    ]);
}

async function doEscalate(chatId: string, agent: AgentRecord, ticket: SupportTicket) {
  const updated = await escalateTicket(ticket.ref);
  await addMessage({
    ticket: updated, senderType: "agent",
    senderName: `${agent.name} (${agent.id})`, agentId: agent.id,
    body: `Escalated to admin by ${agent.id} via Telegram.`, internal: true,
  }).catch(() => {});
  await logSupportAudit(agent.id, "ticket_escalate", ticket.ref, "via telegram");
  void notifyAdminTelegramAlert({
    title: `🆘 Support escalated: ${ticket.ref}`,
    lines: [`Escalated by ${agent.name} (${agent.id}) via Telegram`, `Customer: ${ticket.customerName}`, `Subject: ${ticket.subject}`],
    buttons: [[{ text: "Support", callback_data: "view:support" }]],
  });
  void sendAdminAlertEmail(
    `${SITE_NAME} support escalation ${ticket.ref}`,
    [
      `Ticket ${ticket.ref} was escalated by ${agent.name} (${agent.id}) via Telegram.`,
      `Customer: ${ticket.customerName} <${ticket.customerEmail}>`,
      `Subject: ${ticket.subject}`, "",
      "Open the admin dashboard Support section to review all tickets.",
    ].join("\n")
  ).catch(() => {});
  await reply(chatId, `🆘 ${ticket.ref} escalated to admin by ${agent.id}.`, [
    [{ text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` }, { text: "🏠 Home", callback_data: "view:dashboard" }],
  ]);
}

/** Send an agent reply to the customer (thread + email), claim if unassigned. */
async function sendCustomerReply(
  chatId: string, agent: AgentRecord, ticket: SupportTicket, body: string, origin: string, via: string,
  media?: TelegramMedia | null
) {
  const result = await addMessage({
    ticket, senderType: "agent",
    senderName: `${agent.name} (${agent.id})`, agentId: agent.id,
    body: body.slice(0, 4000), internal: false, nextStatus: "waiting",
  });
  let updated = result.ticket;
  if (!updated.assignedAgentId)
    updated = await claimTicket(updated.ref, agent.id).catch(() => updated);
  await setActiveTicket(chatId, agent.id, updated.ref);
  await logSupportAudit(agent.id, "ticket_reply", ticket.ref, via);
  const url = await ticketUrl(origin, updated).catch(() => "");
  void sendPlainEmail({
    to: updated.customerEmail, name: updated.customerName,
    subject: `${SITE_NAME} support ticket ${updated.ref} — reply`,
    body: [
      `Hi ${updated.customerName}, support replied to your ticket ${updated.ref}:`, "",
      result.message.body, "",
      ...(url ? [`Reply here: ${url}`] : []),
      "Or sign in and open My support in your account.",
    ].join("\n"),
  }).catch(() => {});
  if (media) {
    const delivered = await notifyCustomerTelegramMedia(updated, media).catch(() => false);
    if (!delivered && updated.customerTelegramChatId)
      await reply(chatId, "⚠️ That file could not be sent to the customer on Telegram. Please try a smaller file or send it as text.");
  } else {
    void notifyCustomerTelegramReply(updated, result.message.body).catch(() => {});
  }
  return updated;
}

export async function POST(req: Request) {
  if (!telegramConfigured())
    return NextResponse.json({ ok: false, error: "Telegram is not set up yet." }, { status: 503 });
  const secret = req.headers.get("x-telegram-bot-api-secret-token") || "";
  const expected = await telegramWebhookSecret();
  if (!expected || !timingSafeEqualStr(secret, expected))
    return NextResponse.json({ ok: false }, { status: 401 });

  const update = await req.json().catch(() => ({}));
  if (!(await claimTelegramUpdate(update?.update_id)))
    return NextResponse.json({ ok: true, duplicate: true });
  const origin = siteOrigin(new URL(req.url).origin);
  void sweepSupportEscalations(origin).catch(() => {});
  void registerTelegramBotProfile().catch(() => {});

  try {
    /* ---------- inline button taps ---------- */
    const cb = update?.callback_query;
    if (cb) {
      const chatId = String(cb.message?.chat?.id ?? "");
      const chatType = String(cb.message?.chat?.type ?? "private");
      const data = String(cb.data || "");
      const parts = data.split(":");
      const action = parts[0] || "";
      const arg = (parts[1] || "").trim();
      const arg2 = parts.slice(2).join(":").trim();
      const answer = (t: string) => answerTelegramCallback(String(cb.id), t);
      if (!chatId || chatType !== "private") { await answer("Agents only, in a private chat."); return NextResponse.json({ ok: true }); }
      const agent = await findAgentByTelegramChat(chatId);
      if (!agent) {
        // Customer chat: only cust:* actions, never agent actions.
        if (enforceRateLimits([{ key: `telegram-cust:${chatId}`, rule: { limit: 30, windowMs: 60_000 } }])) {
          await answer("Too many actions. Wait a minute.");
          return NextResponse.json({ ok: true });
        }
        await answer("Opening…");
        await handleCustomerCallback(chatId, data, origin, {
          username: cb.from?.username ? String(cb.from.username) : null,
          displayName: [cb.from?.first_name, cb.from?.last_name].filter(Boolean).join(" "),
          userId: cb.from?.id ? String(cb.from.id) : null,
        });
        return NextResponse.json({ ok: true });
      }
      if (!agent.active) {
        await answer("This Support ID is deactivated.");
        return NextResponse.json({ ok: true });
      }
      if (enforceRateLimits([{ key: `telegram:${chatId}`, rule: { limit: 60, windowMs: 60_000 } }])) {
        await answer("Too many actions. Wait a minute.");
        return NextResponse.json({ ok: true });
      }

      // Section views (no ticket needed)
      if (action === "view") {
        await answer("Opening…");
        if (arg === "dashboard") await sendView(chatId, await supportDashboardView(agent, origin));
        else if (arg === "settings") await sendView(chatId, supportSettingsView(agent, origin));
        else if (arg === "help") await sendView(chatId, supportHelpView(agent, origin, await activeTicketRef(chatId)));
        else if (arg === "lookup") await prompt(chatId, agent, `${PROMPTS.lookup}\n\nType an order ID, service reference, customer email or phone number:`, "Order ID / reference / email / phone…");
        else if (["mine", "needs", "unassigned", "resolved", "all"].includes(arg))
          await sendView(chatId, await supportTicketListView(agent, arg as TicketListFilter, 0));
        else await sendView(chatId, await supportDashboardView(agent, origin));
        return NextResponse.json({ ok: true });
      }
      if (action === "list") {
        const filter = (["mine", "needs", "unassigned", "resolved", "all"].includes(arg) ? arg : "mine") as TicketListFilter;
        await answer("Opening…");
        await sendView(chatId, await supportTicketListView(agent, filter, Number(arg2) || 0));
        return NextResponse.json({ ok: true });
      }
      if (action === "flow") {
        await answer("Type below");
        if (arg === "ticket-search")
          await prompt(chatId, agent, `${PROMPTS.search}\n\nType a ticket ref, customer name, subject or order reference:`, "Search tickets…");
        else if (arg === "lookup")
          await prompt(chatId, agent, `${PROMPTS.lookup}\n\nType an order ID, service reference, customer email or phone number:`, "Order ID / reference / email / phone…");
        return NextResponse.json({ ok: true });
      }
      if (action === "act" && (arg === "online" || arg === "offline")) {
        const online = arg === "online";
        try {
          const updated = await setAgentAvailability(agent.id, online, agent.id);
          await answer(online ? "You are online." : "You are offline.");
          await sendView(chatId, await supportDashboardView({ ...agent, online: updated.online }, origin));
        } catch (e) {
          await answer(e instanceof SupportError ? e.message : "Could not update availability.");
        }
        return NextResponse.json({ ok: true });
      }

      // Ticket actions — scoped to own + unassigned, always.
      const ref = arg.toUpperCase();
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (!ticket) { await answer("Ticket not found."); return NextResponse.json({ ok: true }); }
      if (!agentCanAccessTicket(ticket, agent.id)) {
        await answer(`Assigned to ${ticket.assignedAgentId}.`);
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
        return NextResponse.json({ ok: true });
      }

      if (action === "open") {
        await answer(`Opening ${ticket.ref}`);
        await setActiveTicket(chatId, agent.id, ticket.ref);
        await markTicketRead(ticket.ref, "agent").catch(() => {});
        const view = await supportTicketDetailView(agent, ticket.ref, origin);
        if (view) await sendView(chatId, view);
      } else if (action === "reply") {
        await answer(`Replying to ${ticket.ref}`);
        await promptReply(chatId, agent, ticket);
      } else if (action === "note") {
        await answer("Internal note");
        await promptNote(chatId, agent, ticket);
      } else if (action === "canned") {
        await answer("Quick replies");
        await setActiveTicket(chatId, agent.id, ticket.ref);
        await sendView(chatId, supportCannedView(ticket));
      } else if (action === "canned-send") {
        const idx = Number(arg2);
        if (!SUPPORT_BOT_CANNED[idx]) { await answer("Quick reply not found."); return NextResponse.json({ ok: true }); }
        await answer("Preview — confirm to send");
        await sendView(chatId, supportCannedConfirmView(ticket, idx));
      } else if (action === "canned-confirm") {
        const idx = Number(arg2);
        if (!SUPPORT_BOT_CANNED[idx]) { await answer("Quick reply not found."); return NextResponse.json({ ok: true }); }
        if (ticket.status === "resolved") { await answer("Ticket is resolved. Reopen it first."); return NextResponse.json({ ok: true }); }
        await sendCustomerReply(chatId, agent, ticket, SUPPORT_BOT_CANNED[idx], origin, "quick reply via telegram");
        await answer(`Sent on ${ticket.ref}`);
        await reply(chatId, `✓ Quick reply sent to ${ticket.customerName} on ${ticket.ref}.`, [
          [{ text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` }, { text: "🏠 Home", callback_data: "view:dashboard" }],
        ]);
      } else if (action === "claim") {
        try {
          const updated = await claimTicket(ticket.ref, agent.id);
          await setActiveTicket(chatId, agent.id, updated.ref);
          await logSupportAudit(agent.id, "ticket_claim", ticket.ref, "via telegram");
          await answer(`Claimed ${updated.ref} (${agent.id}).`);
          const view = await supportTicketDetailView(agent, updated.ref, origin);
          if (view) await sendView(chatId, view);
        } catch (e) {
          await answer(e instanceof SupportError ? e.message : "Could not claim ticket.");
        }
      } else if (action === "history") {
        await answer(`Recent transactions for ${ticket.customerName}`);
        await setActiveTicket(chatId, agent.id, ticket.ref);
        await logSupportAudit(agent.id, "lookup", ticket.ref, "recent transactions via telegram");
        await sendView(chatId, await supportHistoryView(ticket));
      } else if (action === "lookup-ticket") {
        await answer("Looking up…");
        await setActiveTicket(chatId, agent.id, ticket.ref);
        const q = ticket.orderRef || ticket.customerEmail;
        const result = await supportLookup(q, { allowBrowse: true });
        await logSupportAudit(agent.id, "lookup", ticket.ref, q.slice(0, 80));
        await sendView(chatId, supportLookupView(q, result, ticket.ref));
      } else if (action === "resend") {
        await answer("Confirm resend");
        await reply(chatId,
          `📧 Resend the delivery email for order ${arg2}?\n\nIt goes to the customer's account email. Delivery details are never shown here.`,
          [
            [{ text: "✅ Confirm resend", callback_data: `resend-confirm:${ticket.ref}:${arg2}` }],
            [{ text: "⬅️ Cancel", callback_data: `open:${ticket.ref}` }],
          ]);
      } else if (action === "resend-confirm") {
        const order = arg2 ? await getOrder(arg2).catch(() => undefined) : undefined;
        if (!order) { await answer("Order not found."); return NextResponse.json({ ok: true }); }
        const deliveries = await deliveriesForOrder(order.id).catch(() => []);
        if (!deliveries.length) { await answer("That order has no delivery to resend yet."); return NextResponse.json({ ok: true }); }
        const sent = await sendDeliveryEmail(order, deliveries);
        await logSupportAudit(agent.id, "resend_delivery_email", ticket.ref, order.id);
        await answer(sent.sent ? "Delivery email resent." : "Email could not be sent.");
        await reply(chatId, sent.sent
          ? `✓ Delivery email resent for order ${order.id}. Ask the customer to check inbox and spam.`
          : "Email could not be sent — ask the customer to check the order page under My purchases.",
          [[{ text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` }, { text: "🏠 Home", callback_data: "view:dashboard" }]]);
      } else if (action === "requery") {
        await answer("Confirm requery");
        await reply(chatId,
          `🔄 Requery the provider for ${arg2}?\n\nThis checks the real delivery status. If it failed, the customer's wallet refund is handled automatically by the system.`,
          [
            [{ text: "✅ Confirm requery", callback_data: `requery-confirm:${ticket.ref}:${arg2}` }],
            [{ text: "⬅️ Cancel", callback_data: `open:${ticket.ref}` }],
          ]);
      } else if (action === "requery-confirm") {
        try {
          const resolution = await resolvePendingVtu(arg2);
          await logSupportAudit(agent.id, "vtu_requery", ticket.ref, `${arg2} -> ${resolution.action}`);
          const safe = safeSupportVtu(resolution.transaction);
          await answer(`Status: ${safe.status}`);
          await reply(chatId,
            `🔄 Requery done — ${safe.title}\n\n${safe.amount} · ${safe.status.replace(/_/g, " ")} · To ${safe.recipient}\nRef ${safe.shortReference}`,
            [[{ text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` }, { text: "🏠 Home", callback_data: "view:dashboard" }]]);
        } catch (e) {
          await answer(e instanceof Error ? e.message.slice(0, 180) : "Requery failed.");
        }
      } else if (action === "escalate") {
        await answer("Confirm escalation");
        await reply(chatId,
          `🆘 Escalate ${ticket.ref} to admin?\n${ticket.customerName} — ${ticket.subject}\n\nAdmin is alerted instantly. You keep the ticket unless admin reassigns it.`,
          [
            [{ text: "🆘 Confirm escalate", callback_data: `escalate-confirm:${ticket.ref}` }],
            [{ text: "⬅️ Cancel", callback_data: `open:${ticket.ref}` }],
          ]);
      } else if (action === "escalate-confirm") {
        await answer(`${ticket.ref} escalated to admin.`);
        await doEscalate(chatId, agent, ticket);
      } else if (action === "resolve" || action === "close") {
        await answer(`Confirm closing ${ticket.ref}`);
        await promptClose(chatId, agent, ticket);
      } else if (action === "close-confirm") {
        const result = await closeSupportTicket({ ticket, agent, via: "telegram", origin });
        await answer(result.alreadyClosed ? `${ticket.ref} already resolved.` : `${ticket.ref} closed.`);
        await reply(chatId, result.alreadyClosed
          ? `✅ ${ticket.ref} was already resolved.`
          : `✓ ${ticket.ref} closed by ${agent.id}. Customer notified — a reply from them reopens it.`,
          [[{ text: "🔔 Needs reply", callback_data: "view:needs" }, { text: "🏠 Home", callback_data: "view:dashboard" }]]);
      } else if (action === "close-msg") {
        await answer("Type the closing message");
        await promptClosingMessage(chatId, agent, ticket);
      } else if (action === "close-cancel") {
        await answer("Not closed.");
        const view = await supportTicketDetailView(agent, ticket.ref, origin);
        if (view) await sendView(chatId, view);
      } else if (action === "reopen") {
        const updated = await setTicketStatus(ticket.ref, "open");
        await logSupportAudit(agent.id, "ticket_status", ticket.ref, "open (reopened via telegram)");
        await answer(`${ticket.ref} reopened.`);
        await setActiveTicket(chatId, agent.id, updated.ref);
        const view = await supportTicketDetailView(agent, updated.ref, origin);
        if (view) await sendView(chatId, view);
      } else {
        await answer("Unknown action.");
      }
      return NextResponse.json({ ok: true });
    }

    /* ---------- messages ---------- */
    const msg = update?.message;
    if (!msg) return NextResponse.json({ ok: true });
    const chatId = String(msg.chat?.id ?? "");
    const chatType = String(msg.chat?.type ?? "private");
    let text = String(msg.text || msg.caption || "").trim();
    if (!chatId) return NextResponse.json({ ok: true });
    if (chatType !== "private") return NextResponse.json({ ok: true }); // private chats only

    const keyboardCommand: Record<string, string> = {
      "🏠 dashboard": "/dashboard", dashboard: "/dashboard",
      "🎫 my tickets": "/tickets", "my tickets": "/tickets",
      "🔔 needs reply": "/needs", "needs reply": "/needs",
      "📥 unassigned": "/unassigned", unassigned: "/unassigned",
      "🔎 lookup": "/lookup", lookup: "/lookup",
      "⚙️ settings": "/settings", settings: "/settings",
      "🟢 online": "/online", online: "/online",
      "🔴 offline": "/offline", offline: "/offline",
      help: "/help",
    };
    if (msg.text && !msg.reply_to_message && keyboardCommand[text.toLowerCase()])
      text = keyboardCommand[text.toLowerCase()];
    const username = msg.from?.username ? String(msg.from.username) : null;
    if (enforceRateLimits([{ key: `telegram:${chatId}`, rule: { limit: 60, windowMs: 60_000 } }]))
      return NextResponse.json({ ok: true });

    const startMatch = text.match(/^\/start(?:@\S+)?\s+(link_[a-f0-9]{24})$/);
    if (startMatch) {
      try {
        const agent = await linkTelegramByCode({ code: startMatch[1], chatId, username });
        await reply(chatId,
          `🟠 Welcome to Digit Socialz Support\n────────────\n\nLinked as ${agent.id} (${agent.name}). You are online — new tickets are shared fairly.\n\nTap a section below, or just type to reply to your active ticket.`,
          undefined, true);
        void registerAgentCommandsForChat(chatId).catch(() => {});
        await sendView(chatId, await supportDashboardView(agent, origin));
      } catch (e) {
        await reply(chatId, e instanceof SupportError ? e.message : "Linking failed. Generate a fresh code in My settings and try again.");
      }
      return NextResponse.json({ ok: true });
    }

    const agent = await findAgentByTelegramChat(chatId);
    if (!agent) {
      if (enforceRateLimits([{ key: `telegram-cust:${chatId}`, rule: { limit: 20, windowMs: 60_000 } }]))
        return NextResponse.json({ ok: true });
      await handleCustomerMessage({
        chatId, text, username,
        displayName: [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" "),
        userId: msg.from?.id ? String(msg.from.id) : null,
        media: extractTelegramMedia(msg),
        caption: String(msg.caption || ""),
      }, origin);
      return NextResponse.json({ ok: true });
    }
    if (!agent.active) {
      await reply(chatId, NO_ACCESS);
      return NextResponse.json({ ok: true });
    }
    const agentMedia = extractTelegramMedia(msg);
    if (!text && !agentMedia) return NextResponse.json({ ok: true });
    if (agentMedia && telegramMediaTooLarge(agentMedia)) {
      await reply(chatId, "That file is too large to send. Please try a smaller file.");
      return NextResponse.json({ ok: true });
    }
    void registerAgentCommandsForChat(chatId).catch(() => {});

    const cmd = (name: string) => new RegExp(`^\\/${name}(?:@\\S+)?$`, "i").test(text);
    if (cmd("start") || cmd("dashboard")) {
      await reply(chatId, `🎧 ${agent.id} · ${agent.online ? "🟢 Online" : "🔴 Offline"}`, undefined, true);
      await sendView(chatId, await supportDashboardView(agent, origin));
      return NextResponse.json({ ok: true });
    }
    if (cmd("help")) {
      await sendView(chatId, supportHelpView(agent, origin, await activeTicketRef(chatId)));
      return NextResponse.json({ ok: true });
    }
    if (cmd("settings")) {
      await sendView(chatId, supportSettingsView(agent, origin));
      return NextResponse.json({ ok: true });
    }
    if (cmd("online") || cmd("offline")) {
      const online = cmd("online");
      try {
        const updated = await setAgentAvailability(agent.id, online, agent.id);
        await reply(chatId, online
          ? `🟢 Online (${agent.id}) — new tickets will be shared fairly with you.`
          : `🔴 Offline (${agent.id}) — no new tickets until you tap Online.`,
          undefined, true);
        await sendView(chatId, await supportDashboardView({ ...agent, online: updated.online }, origin));
      } catch (e) {
        await reply(chatId, e instanceof SupportError ? e.message : "Could not update availability.");
      }
      return NextResponse.json({ ok: true });
    }
    if (cmd("status")) {
      const activeRef = await activeTicketRef(chatId);
      await reply(chatId,
        `🎧 ${agent.name} (${agent.id})\n${agent.online ? "🟢 Online" : "🔴 Offline"}${activeRef ? ` · ▶ Active ${activeRef}` : " · No active ticket"}`,
        [[{ text: "🏠 Dashboard", callback_data: "view:dashboard" }]], true);
      return NextResponse.json({ ok: true });
    }
    if (cmd("desk")) {
      await reply(chatId, `🌐 Support desk for ${agent.id}: ${origin}/ds-support`,
        [[{ text: "🌐 Open support desk", url: `${origin}/ds-support` }]]);
      return NextResponse.json({ ok: true });
    }
    if (cmd("tickets") || cmd("needs") || cmd("unassigned") || cmd("resolved")) {
      const filter: TicketListFilter = cmd("tickets") ? "mine" : cmd("needs") ? "needs" : cmd("unassigned") ? "unassigned" : "resolved";
      await sendView(chatId, await supportTicketListView(agent, filter, 0));
      return NextResponse.json({ ok: true });
    }
    if (cmd("lookup")) {
      await prompt(chatId, agent, `${PROMPTS.lookup}\n\nType an order ID, service reference, customer email or phone number:`, "Order ID / reference / email / phone…");
      return NextResponse.json({ ok: true });
    }
    const lookupMatch = text.match(/^\/lookup(?:@\S+)?\s+([\s\S]+)$/i);
    if (lookupMatch) {
      const q = lookupMatch[1].trim();
      const result = await supportLookup(q);
      await logSupportAudit(agent.id, "lookup", "", q.slice(0, 80));
      await sendView(chatId, supportLookupView(q, result));
      return NextResponse.json({ ok: true });
    }
    if (cmd("reply")) {
      await sendView(chatId, await supportTicketListView(agent, "needs", 0));
      return NextResponse.json({ ok: true });
    }

    const historyMatch = text.match(/^\/history(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?$/i);
    if (historyMatch) {
      const ref = historyMatch[1]?.toUpperCase() || (await fallbackTicketRef(chatId, agent.id));
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (ticket && !agentCanAccessTicket(ticket, agent.id))
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
      else if (!ticket) await reply(chatId, "No active ticket. Send /history TKT-XXXXXX or tap History under a ticket.");
      else {
        await setActiveTicket(chatId, agent.id, ticket.ref);
        await logSupportAudit(agent.id, "lookup", ticket.ref, "recent transactions via telegram command");
        await sendView(chatId, await supportHistoryView(ticket));
      }
      return NextResponse.json({ ok: true });
    }

    const closeMatch = text.match(/^\/(?:close|resolve)(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?$/i);
    if (closeMatch) {
      const ref = closeMatch[1]?.toUpperCase() || (await fallbackTicketRef(chatId, agent.id));
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (ticket && !agentCanAccessTicket(ticket, agent.id))
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
      else if (!ticket) await reply(chatId, "No active ticket to close. Send /close TKT-XXXXXX or tap Close under a ticket.");
      else await promptClose(chatId, agent, ticket);
      return NextResponse.json({ ok: true });
    }

    const reopenMatch = text.match(/^\/reopen(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?$/i);
    if (reopenMatch) {
      const ref = reopenMatch[1]?.toUpperCase() || (await activeTicketRef(chatId));
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (!ticket) await reply(chatId, "Send /reopen TKT-XXXXXX with a ticket reference.");
      else if (!agentCanAccessTicket(ticket, agent.id))
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
      else if (ticket.status !== "resolved") await reply(chatId, `${ticket.ref} is already open.`);
      else {
        await setTicketStatus(ticket.ref, "open");
        await logSupportAudit(agent.id, "ticket_status", ticket.ref, "open (reopened via telegram command)");
        await setActiveTicket(chatId, agent.id, ticket.ref);
        const view = await supportTicketDetailView(agent, ticket.ref, origin);
        if (view) await sendView(chatId, view);
      }
      return NextResponse.json({ ok: true });
    }

    const claimMatch = text.match(/^\/claim(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?$/i);
    if (claimMatch) {
      const ref = claimMatch[1]?.toUpperCase();
      if (!ref) {
        await sendView(chatId, await supportTicketListView(agent, "unassigned", 0));
        return NextResponse.json({ ok: true });
      }
      const ticket = await getTicket(ref).catch(() => null);
      if (!ticket) { await reply(chatId, `Ticket ${ref} was not found.`); return NextResponse.json({ ok: true }); }
      try {
        const updated = await claimTicket(ticket.ref, agent.id);
        await setActiveTicket(chatId, agent.id, updated.ref);
        await logSupportAudit(agent.id, "ticket_claim", ticket.ref, "via telegram command");
        const view = await supportTicketDetailView(agent, updated.ref, origin);
        if (view) await sendView(chatId, view);
      } catch (e) {
        await reply(chatId, e instanceof SupportError ? e.message : "Could not claim that ticket.");
      }
      return NextResponse.json({ ok: true });
    }

    if (/^\//.test(text) && !/^\/reply(?:@\S+)?\b/i.test(text)) {
      await reply(chatId, "Unknown command. Type / to see commands, tap Dashboard below, or just type your reply.", undefined, true);
      return NextResponse.json({ ok: true });
    }

    /* Plain text / prompt answers / /reply TKT-XXXX text */
    const quoted = String(msg.reply_to_message?.text || "");
    const isNote = quoted.startsWith(PROMPTS.note);
    const isClosingMessage = quoted.startsWith(PROMPTS.close);
    const isSearch = quoted.startsWith(PROMPTS.search);
    const isLookup = quoted.startsWith(PROMPTS.lookup);

    if (isSearch && !text.startsWith("/")) {
      await sendView(chatId, await supportTicketListView(agent, "all", 0, text.slice(0, 80)));
      return NextResponse.json({ ok: true });
    }
    if (isLookup && !text.startsWith("/")) {
      const activeRef = await activeTicketRef(chatId);
      const active = activeRef ? await getTicket(activeRef).catch(() => null) : null;
      const scoped = active && agentCanAccessTicket(active, agent.id) ? active.ref : undefined;
      const browse = Boolean(scoped && active && (text.trim().toLowerCase() === active.customerEmail.toLowerCase()
        || text.replace(/\D/g, "").slice(-10) === String(active.customerPhone || "").replace(/\D/g, "").slice(-10)));
      const result = await supportLookup(text, { allowBrowse: browse });
      await logSupportAudit(agent.id, "lookup", scoped || "", text.slice(0, 80));
      await sendView(chatId, supportLookupView(text, result, scoped));
      return NextResponse.json({ ok: true });
    }

    let ticketRef: string | null = null;
    let body = agentMedia
      ? [text, telegramMediaLabel(agentMedia, "Agent")].filter(Boolean).join("\n")
      : text;
    const replyToId = Number(msg.reply_to_message?.message_id);
    if (Number.isFinite(replyToId) && replyToId > 0) {
      const mapped = await findTelegramMessage(chatId, replyToId);
      if (mapped) ticketRef = mapped.ticketRef;
    }
    if (!ticketRef) {
      const m = quoted.match(/(TKT-[A-Z0-9]+)/);
      if (m && (isNote || isClosingMessage || quoted.startsWith(PROMPTS.reply))) ticketRef = m[1];
    }
    const cmdMatch = text.match(/^\/reply(?:@\S+)?\s+(TKT-[A-Z0-9]+)(?:\s+([\s\S]+))?$/i);
    if (cmdMatch) {
      ticketRef = cmdMatch[1].toUpperCase();
      body = (cmdMatch[2] || "").trim();
      if (!body) {
        const target = await getTicket(ticketRef).catch(() => null);
        if (!target) await reply(chatId, `Ticket ${ticketRef} was not found.`);
        else if (!agentCanAccessTicket(target, agent.id))
          await reply(chatId, `${target.ref} is assigned to ${target.assignedAgentId}, so it is theirs to handle.`);
        else await promptReply(chatId, agent, target);
        return NextResponse.json({ ok: true });
      }
    }
    if (!ticketRef) ticketRef = (await fallbackTicketRef(chatId, agent.id)) ?? null;
    if (!ticketRef) {
      await reply(chatId, "No open ticket waiting for a reply. Tap Needs reply below to check.", undefined, true);
      return NextResponse.json({ ok: true });
    }
    const ticket = await getTicket(ticketRef).catch(() => null);
    if (!ticket) { await reply(chatId, `Ticket ${ticketRef} was not found.`); return NextResponse.json({ ok: true }); }
    if (!agentCanAccessTicket(ticket, agent.id)) {
      await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle. Tap My tickets for yours.`);
      return NextResponse.json({ ok: true });
    }
    if (!body && !agentMedia) { await promptReply(chatId, agent, ticket); return NextResponse.json({ ok: true }); }

    if (isClosingMessage) {
      const result = await closeSupportTicket({ ticket, agent, closingMessage: body, via: "telegram", origin });
      await reply(chatId, result.alreadyClosed
        ? `✅ ${ticket.ref} was already resolved.`
        : `✓ ${ticket.ref} closed by ${agent.id} with your closing message. Customer notified.`,
        [[{ text: "🔔 Needs reply", callback_data: "view:needs" }, { text: "🏠 Home", callback_data: "view:dashboard" }]], true);
      return NextResponse.json({ ok: true });
    }
    if (isNote) {
      await addMessage({
        ticket, senderType: "agent",
        senderName: `${agent.name} (${agent.id})`, agentId: agent.id,
        body: body.slice(0, 4000), internal: true,
      });
      await setActiveTicket(chatId, agent.id, ticket.ref);
      await logSupportAudit(agent.id, "ticket_internal_note", ticket.ref, "via telegram");
      await reply(chatId, `🔒 Internal note saved on ${ticket.ref}. The customer cannot see it.`,
        [[{ text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` }, { text: "🏠 Home", callback_data: "view:dashboard" }]], true);
      return NextResponse.json({ ok: true });
    }
    if (ticket.status === "resolved") {
      await reply(chatId, `✅ ${ticket.ref} is resolved. Reopen it first if the customer still needs help.`,
        [[{ text: "🔁 Reopen ticket", callback_data: `reopen:${ticket.ref}` }, { text: "🏠 Home", callback_data: "view:dashboard" }]]);
      return NextResponse.json({ ok: true });
    }
    await sendCustomerReply(chatId, agent, ticket, body, origin, "via telegram", agentMedia);
    await reply(chatId, `✓ Sent to customer on ${ticket.ref} (${ticket.customerName}). Type again to continue, or tap My tickets to switch.`,
      [[{ text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` }, { text: "🔔 Needs reply", callback_data: "view:needs" }]], true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[telegram] webhook failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: true });
  }
}
