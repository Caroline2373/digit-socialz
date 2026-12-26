import {
  addMessage, countOpenTelegramTickets, createTicket, getTelegramCustomer,
  getTicket, logSupportAudit, setTicketStatus, telegramCustomersReady,
  upsertTelegramCustomer, type SupportTicket,
} from "./support";
import { notifyCustomerTelegramReply, notifyTelegramTicket, sendTelegramMessage, sendTelegramPhoto, type TelegramButton } from "./telegram";
import { getSections } from "./sections";
import { SITE_NAME } from "./data";

/**
 * Customer flow on the SAME @digitsocialzsupport_bot.
 * A chat reaches here only when it is NOT linked to an agent;
 * agent commands/actions are never handled here. Customers can
 * only see/act on their own active ticket (mapped by chat id).
 * Before supabase/support-telegram-customers.sql is run, replies
 * point to the website ticket form — no crash, no lost promise.
 */

const BUTTONS: TelegramButton[][] = [[
  { text: "🆕 New ticket", callback_data: "cust:new" },
  { text: "🎫 My ticket", callback_data: "cust:myticket" },
], [{ text: "✅ Close ticket", callback_data: "cust:close" }]];

const send = (chatId: string, text: string, buttons: TelegramButton[][] = BUTTONS) =>
  sendTelegramMessage({ chatId, text, buttons });

const unavailable = (chatId: string, origin: string) =>
  send(chatId, `🟠 ${SITE_NAME} Support\n────────────\n\nTelegram support is opening shortly. For now, raise a ticket on the website and we will reply in your account and by email:\n${origin}/contact`, [[{ text: "🌐 Raise a ticket", url: `${origin}/contact` }]]);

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

async function startTicketFlow(m: CustomerMsg, context: string) {
  const open = await countOpenTelegramTickets(m.chatId);
  if (open >= 3) {
    await send(m.chatId, "You already have 3 open tickets. Please continue on your current ticket below, or close one first.");
    return;
  }
  const c = await getTelegramCustomer(m.chatId);
  await upsertTelegramCustomer({
    chatId: m.chatId, telegramUserId: m.userId, username: m.username,
    displayName: m.displayName, pendingContext: context,
    state: c?.email ? "awaiting_message" : "awaiting_email",
  });
  if (c?.email) {
    await send(m.chatId, "🆕 New ticket\n\nDescribe your issue in one message. Include your order/service reference if you have one.", []);
  } else {
    await send(m.chatId,
      "🆕 New ticket\n\nFirst, what email should we use for updates? Send your email, or tap Skip — you can still chat here either way.",
      [[{ text: "Skip email", callback_data: "cust:skip-email" }]]);
  }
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
    body: `Opened from Telegram (@${m.username || "no username"}, chat ${m.chatId}). Identity UNVERIFIED — do not share order/credential details until verified. Email ${c?.email ? "typed by customer, unverified" : "not provided"}.`,
  }).catch(() => {});
  await upsertTelegramCustomer({ chatId: m.chatId, activeTicketRef: ticket.ref, state: "chatting", pendingContext: "" });
  await logSupportAudit("customer", "ticket_created_telegram", ticket.ref, subject.slice(0, 80)).catch(() => {});
  const routed = await notifyTelegramTicket({ ticket, kind: "new", preview: body, origin });
  await send(m.chatId,
    `✅ Ticket ${routed.ref} created.\n\nSupport has been notified${routed.assignedAgentId ? ` (${routed.assignedAgentId})` : ""}. Replies will come here in Telegram — just keep typing in this chat.`);
}

export async function handleCustomerCallback(chatId: string, data: string, origin: string, from: { username: string | null; displayName: string; userId: string | null }): Promise<boolean> {
  if (!data.startsWith("cust:")) return false;
  const action = data.slice(5);
  const ready = await telegramCustomersReady();
  const sections = await getSections().catch(() => null);
  if (ready === false || sections?.support === false) { await unavailable(chatId, origin); return true; }
  const m: CustomerMsg = { chatId, text: "", ...from };
  if (action === "new") await startTicketFlow(m, "");
  else if (action === "skip-email") {
    await upsertTelegramCustomer({ chatId, state: "awaiting_message" });
    await send(chatId, "No problem. Describe your issue in one message. Include your order/service reference if you have one.", []);
  } else if (action === "myticket") {
    const t = await activeTicket(chatId);
    await send(chatId, t
      ? `🎫 Ticket ${t.ref}\nStatus: ${t.status}\nSubject: ${t.subject}\n${t.assignedAgentId ? `Agent: ${t.assignedAgentId}` : "Waiting for an agent"}\n\nType here to reply.`
      : "You have no active ticket. Tap New ticket to start one.");
  } else if (action === "close") {
    const t = await activeTicket(chatId);
    if (!t || t.status === "resolved") await send(chatId, "You have no open ticket to close.");
    else {
      await setTicketStatus(t.ref, "resolved").catch(() => {});
      await upsertTelegramCustomer({ chatId, state: "idle" });
      await send(chatId, `✅ Ticket ${t.ref} closed. Tap New ticket anytime you need help again.`);
    }
  }
  return true;
}

export async function handleCustomerMessage(m: CustomerMsg, origin: string): Promise<void> {
  const ready = await telegramCustomersReady();
  const sections = await getSections().catch(() => null);
  if (ready === false || sections?.support === false) { await unavailable(m.chatId, origin); return; }

  const text = m.text.trim();
  // Agent link codes are handled before this; any other /start
  // payload is safe context (support / order_<ref> / ticket_<ref>).
  const start = text.match(/^\/start(?:@\S+)?(?:\s+(\S+))?$/i);
  if (start) {
    const payload = (start[1] || "support").slice(0, 64);
    const t = await activeTicket(m.chatId);
    if (t && t.status !== "resolved") {
      await send(m.chatId, `🟠 ${SITE_NAME} Support\n────────────\n\nWelcome back. Your ticket ${t.ref} is ${t.status} — type here to continue, or tap New ticket for a different issue.`);
    } else if (payload !== "support") {
      await startTicketFlow(m, payload);
    } else {
      await upsertTelegramCustomer({ chatId: m.chatId, telegramUserId: m.userId, username: m.username, displayName: m.displayName });
      await send(m.chatId, `🟠 ${SITE_NAME} Support\n────────────\nConnected to Everything.\n\nTap New ticket and describe your issue — support replies here in Telegram.`);
    }
    return;
  }
  if (/^\/(new)(?:@\S+)?$/i.test(text)) { await startTicketFlow(m, ""); return; }
  if (/^\/(myticket|ticket)(?:@\S+)?$/i.test(text)) {
    await handleCustomerCallback(m.chatId, "cust:myticket", origin, m); return;
  }
  if (/^\/(close)(?:@\S+)?$/i.test(text)) {
    await handleCustomerCallback(m.chatId, "cust:close", origin, m); return;
  }
  if (/^\/(help)(?:@\S+)?$/i.test(text)) {
    await send(m.chatId, "How it works:\n1. Tap New ticket\n2. Describe your issue (add order reference if you have one)\n3. Support replies here — keep typing in this chat\n\nNever share your password, PIN or delivery codes here.");
    return;
  }
  if (text.startsWith("/")) {
    await send(m.chatId, "Tap New ticket to chat with support, or My ticket to see your current ticket.");
    return;
  }

  const c = await getTelegramCustomer(m.chatId);
  if (c?.blockedAt) { await send(m.chatId, "This chat cannot open tickets. Please use the website support form.", [[{ text: "🌐 Support form", url: `${origin}/contact` }]]); return; }

  if (m.photoFileId && !text) {
    const t = await activeTicket(m.chatId);
    if (!t || t.status === "resolved") {
      await send(m.chatId, "Please tap New ticket and describe your issue in text first — then you can send a screenshot here.");
      return;
    }
    await addMessage({ ticket: t, senderType: "customer", senderName: t.customerName, body: "[Customer sent a photo on Telegram]", nextStatus: "open" }).catch(() => {});
    const routed = await notifyTelegramTicket({ ticket: t, kind: "customer-reply", preview: "[Photo attached]", origin });
    if (routed.assignedAgentId) {
      const { listTelegramLinkedAgents } = await import("./support");
      const agent = (await listTelegramLinkedAgents()).find((a) => a.id === routed.assignedAgentId);
      if (agent?.telegramChatId)
        await sendTelegramPhoto({ chatId: agent.telegramChatId, fileId: m.photoFileId, caption: `📷 Photo from customer on ${t.ref}` });
    }
    await send(m.chatId, `📷 Photo received on ticket ${t.ref}. Support will reply here.`);
    return;
  }
  if (!text) {
    await send(m.chatId, "Please send your message as text so support can read it clearly.");
    return;
  }

  if (c?.state === "awaiting_email") {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      await upsertTelegramCustomer({ chatId: m.chatId, email: text.toLowerCase(), state: "awaiting_message" });
      await send(m.chatId, "Thanks. Now describe your issue in one message. Include your order/service reference if you have one.", []);
    } else {
      await send(m.chatId, "That does not look like an email. Send a valid email, or tap Skip.", [[{ text: "Skip email", callback_data: "cust:skip-email" }]]);
    }
    return;
  }
  if (c?.state === "awaiting_message") { await createFromMessage(m, text.slice(0, 4000), origin); return; }

  const t = await activeTicket(m.chatId);
  if (t && t.status !== "resolved") {
    const result = await addMessage({ ticket: t, senderType: "customer", senderName: t.customerName, body: text.slice(0, 4000), nextStatus: "open" });
    await notifyTelegramTicket({ ticket: result.ticket, kind: "customer-reply", preview: text, origin });
    await send(m.chatId, `✓ Sent on ticket ${t.ref}. Support will reply here.`);
    return;
  }
  if (t && t.status === "resolved") {
    // Replying reopens, same as website/email.
    const result = await addMessage({ ticket: t, senderType: "customer", senderName: t.customerName, body: text.slice(0, 4000), nextStatus: "open" });
    await upsertTelegramCustomer({ chatId: m.chatId, state: "chatting" });
    await notifyTelegramTicket({ ticket: result.ticket, kind: "customer-reply", preview: text, origin });
    await send(m.chatId, `🔁 Ticket ${t.ref} reopened. Support will reply here.`);
    return;
  }
  // First ever message: treat as ticket description after email prompt.
  await upsertTelegramCustomer({ chatId: m.chatId, telegramUserId: m.userId, username: m.username, displayName: m.displayName, state: "awaiting_message", pendingContext: "" });
  await createFromMessage(m, text.slice(0, 4000), origin);
}

export { notifyCustomerTelegramReply };
