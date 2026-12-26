import {
  addMessage, countOpenTelegramTickets, createTicket, getTelegramCustomer,
  getTicket, listTelegramLinkedAgents, logSupportAudit, setTicketStatus,
  telegramCustomersReady, upsertTelegramCustomer, type SupportTicket,
} from "./support";
import {
  notifyCustomerTelegramReply, notifyTelegramTicket, sendTelegramMessage,
  sendTelegramPhoto, sendTelegramTyping,
} from "./telegram";
import { getSections } from "./sections";

/**
 * Customer flow on the SAME @digitsocialzsupport_bot, kept human:
 * a short greeting, then plain chat. Tickets, routing and refs
 * stay in the background — no email prompt, no buttons, no
 * "ticket created / sent" confirmations. A chat reaches here
 * only when it is NOT linked to an agent.
 */

const send = (chatId: string, text: string) =>
  sendTelegramMessage({ chatId, text, buttons: [] });

const GREETING = "Hi 👋 How can we help you?";

export interface CustomerMsg {
  chatId: string; text: string; username: string | null;
  displayName: string; userId: string | null;
  photoFileId?: string | null; caption?: string;
}

async function activeTicket(chatId: string): Promise<SupportTicket | null> {
  const c = await getTelegramCustomer(chatId);
  if (!c?.activeTicketRef) return null;
  const t = await getTicket(c.activeTicketRef).catch(() => null);
  return t && t.customerTelegramChatId === chatId ? t : null;
}

async function relayPhoto(ticket: SupportTicket, fileId: string) {
  if (!ticket.assignedAgentId) return;
  const agent = (await listTelegramLinkedAgents().catch(() => []))
    .find((a) => a.id === ticket.assignedAgentId);
  if (agent?.telegramChatId)
    await sendTelegramPhoto({ chatId: agent.telegramChatId, fileId }).catch(() => {});
}

async function createFromMessage(m: CustomerMsg, body: string, origin: string) {
  const c = await getTelegramCustomer(m.chatId);
  const context = c?.pendingContext || "";
  const orderRef = context.startsWith("order_") ? context.slice(6).slice(0, 80) : "";
  const ticketRefCtx = context.startsWith("ticket_") ? context.slice(7) : "";
  const email = c?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)
    ? c.email
    : `telegram-${m.chatId}@telegram.digitsocialz.invalid`;
  const subject = body.split("\n")[0].slice(0, 120) || "Telegram support";
  const { ticket } = await createTicket({
    customerName: m.displayName || (m.username ? `@${m.username}` : "Telegram customer"),
    customerEmail: email,
    orderRef: orderRef || ticketRefCtx,
    subject, message: body,
    source: "telegram", customerTelegramChatId: m.chatId,
  });
  await addMessage({
    ticket, senderType: "system", senderName: "System", internal: true,
    body: `Opened from Telegram (@${m.username || "no username"}, chat ${m.chatId}). Identity UNVERIFIED — do not share order/credential details until verified.`,
  }).catch(() => {});
  await upsertTelegramCustomer({ chatId: m.chatId, activeTicketRef: ticket.ref, state: "chatting", pendingContext: "" });
  await logSupportAudit("customer", "ticket_created_telegram", ticket.ref, subject.slice(0, 80)).catch(() => {});
  const routed = await notifyTelegramTicket({ ticket, kind: "new", preview: body, origin });
  if (m.photoFileId) await relayPhoto(routed, m.photoFileId);
}

async function closeQuietly(chatId: string) {
  const t = await activeTicket(chatId);
  if (t && t.status !== "resolved") {
    await setTicketStatus(t.ref, "resolved").catch(() => {});
    await upsertTelegramCustomer({ chatId, state: "idle" }).catch(() => {});
  }
  await send(chatId, "Okay, closed. Message us anytime you need help.");
}

export async function handleCustomerCallback(chatId: string, data: string, origin: string, from: { username: string | null; displayName: string; userId: string | null }): Promise<boolean> {
  if (!data.startsWith("cust:")) return false;
  // Old buttons from earlier messages still work, quietly.
  const action = data.slice(5);
  const ready = await telegramCustomersReady();
  const sections = await getSections().catch(() => null);
  if (ready === false || sections?.support === false) {
    await send(chatId, `Hi 👋 Please message us here: ${origin}/contact`);
    return true;
  }
  if (action === "close") await closeQuietly(chatId);
  else if (action === "new" || action === "skip-email") {
    await upsertTelegramCustomer({ chatId, telegramUserId: from.userId, username: from.username, displayName: from.displayName, state: "awaiting_message", pendingContext: "" }).catch(() => {});
    await send(chatId, "Sure — what's the issue?");
  } else await send(chatId, GREETING);
  return true;
}

export async function handleCustomerMessage(m: CustomerMsg, origin: string): Promise<void> {
  const ready = await telegramCustomersReady();
  const sections = await getSections().catch(() => null);
  if (ready === false || sections?.support === false) {
    await send(m.chatId, `Hi 👋 Please message us here: ${origin}/contact`);
    return;
  }

  const text = (m.text || m.caption || "").trim();
  const start = text.match(/^\/start(?:@\S+)?(?:\s+(\S+))?$/i);
  if (start) {
    const payload = (start[1] || "").slice(0, 64);
    await upsertTelegramCustomer({
      chatId: m.chatId, telegramUserId: m.userId, username: m.username,
      displayName: m.displayName,
      ...(payload && payload !== "support" ? { pendingContext: payload } : {}),
    }).catch(() => {});
    await send(m.chatId, GREETING);
    return;
  }
  if (/^\/new(?:@\S+)?$/i.test(text)) {
    await upsertTelegramCustomer({ chatId: m.chatId, telegramUserId: m.userId, username: m.username, displayName: m.displayName, state: "awaiting_message", pendingContext: "" }).catch(() => {});
    await send(m.chatId, "Sure — what's the issue?");
    return;
  }
  if (/^\/close(?:@\S+)?$/i.test(text)) { await closeQuietly(m.chatId); return; }
  if (text.startsWith("/")) { await send(m.chatId, GREETING); return; }

  const c = await getTelegramCustomer(m.chatId);
  if (c?.blockedAt) {
    await send(m.chatId, `Please message us here: ${origin}/contact`);
    return;
  }
  if (!text && !m.photoFileId) return;

  void sendTelegramTyping(m.chatId).catch(() => {});
  const body = (text || "[Customer sent a photo on Telegram]").slice(0, 4000);

  // Explicit /new (or an old Skip tap) starts a fresh conversation.
  if (c?.state === "awaiting_message" || c?.state === "awaiting_email") {
    if ((await countOpenTelegramTickets(m.chatId).catch(() => 0)) >= 3) {
      const t = await activeTicket(m.chatId);
      if (t && t.status !== "resolved") {
        const result = await addMessage({ ticket: t, senderType: "customer", senderName: t.customerName, body, nextStatus: "open" });
        const routed = await notifyTelegramTicket({ ticket: result.ticket, kind: "customer-reply", preview: body, origin });
        if (m.photoFileId) await relayPhoto(routed, m.photoFileId);
        return;
      }
    }
    await createFromMessage(m, body, origin);
    return;
  }

  const t = await activeTicket(m.chatId);
  if (t) {
    // Open or resolved: append silently (replying reopens).
    const result = await addMessage({ ticket: t, senderType: "customer", senderName: t.customerName, body, nextStatus: "open" });
    await upsertTelegramCustomer({ chatId: m.chatId, state: "chatting" }).catch(() => {});
    const routed = await notifyTelegramTicket({ ticket: result.ticket, kind: "customer-reply", preview: body, origin });
    if (m.photoFileId) await relayPhoto(routed, m.photoFileId);
    return;
  }

  // First message ever: open silently in the background.
  await upsertTelegramCustomer({ chatId: m.chatId, telegramUserId: m.userId, username: m.username, displayName: m.displayName, pendingContext: c?.pendingContext || "" }).catch(() => {});
  await createFromMessage(m, body, origin);
}

export { notifyCustomerTelegramReply };
