import {
  addMessage, countOpenTelegramTickets, createTicket, getTelegramCustomer,
  getTicket, logSupportAudit, setTicketStatus,
  telegramCustomersReady, updateSupportTicket, upsertTelegramCustomer,
  type SupportTicket,
} from "./support";
import {
  notifyCustomerTelegramReply, notifyTelegramTicket,
  relayCustomerMediaToAgents, sendTelegramMessage,
  sendTelegramTyping, telegramMediaLabel, telegramMediaTooLarge,
  type TelegramButton, type TelegramMedia,
} from "./telegram";
import { getSections } from "./sections";

/**
 * Customer flow on the SAME @digitsocialzsupport_bot.
 *
 * Structured where it helps trust: email prompt + Skip,
 * New/My/Close buttons and the ticket reference are shown.
 * Human where it matters: the first message gets a warm
 * "you'll be assigned to an agent shortly" reassurance, and
 * agent/admin/desk replies are relayed as plain text only
 * (see notifyCustomerTelegramReply) — no header, footer or
 * buttons on a person's reply. A chat reaches here only
 * when it is NOT linked to an agent.
 */

const MAIN_BUTTONS: TelegramButton[][] = [
  [
    { text: "📝 New ticket", callback_data: "cust:new" },
    { text: "🎫 My ticket", callback_data: "cust:my" },
  ],
  [{ text: "✅ Close ticket", callback_data: "cust:close" }],
];
const SKIP_BUTTONS: TelegramButton[][] = [
  [{ text: "Skip email", callback_data: "cust:skip-email" }],
];

const send = (chatId: string, text: string, buttons: TelegramButton[][] = []) =>
  sendTelegramMessage({ chatId, text, buttons });

const GREETING = "Hi, how can we help you today?";
const EMAIL_PROMPT =
  "First, what email should we use for updates?\n" +
  "Send your email, or tap Skip — you can still chat here either way.";
const DESCRIBE_PROMPT =
  "Describe your issue in one message. Include your order/service reference if you have one.";
const REASSURANCE =
  "Thanks for reaching out. You'll be assigned to an agent shortly.";
const EMAIL_AFTER_TICKET = "email_after_ticket";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CustomerMsg {
  chatId: string; text: string; username: string | null;
  displayName: string; userId: string | null;
  media?: TelegramMedia | null; caption?: string;
}

type From = { username: string | null; displayName: string; userId: string | null };

async function activeTicket(chatId: string): Promise<SupportTicket | null> {
  const c = await getTelegramCustomer(chatId);
  if (!c?.activeTicketRef) return null;
  const t = await getTicket(c.activeTicketRef).catch(() => null);
  return t && t.customerTelegramChatId === chatId ? t : null;
}

const MEDIA_FAIL =
  "Sorry, that file didn't go through. Please try a smaller file, or describe the issue in text and we'll help.";

/** Relay customer media to support; tell the customer plainly
 *  if it truly could not be delivered (never silent loss). */
async function relayMedia(m: CustomerMsg, ticket: SupportTicket, origin: string) {
  if (!m.media) return;
  const delivered = await relayCustomerMediaToAgents({ ticket, media: m.media, origin })
    .catch(() => false);
  if (!delivered) await send(m.chatId, MEDIA_FAIL).catch(() => {});
}

/** Ticket-created message: reassurance first, then the ref. */
async function sendCreated(chatId: string, ticket: SupportTicket) {
  await send(
    chatId,
    `${REASSURANCE}\n\n✅ Ticket ${ticket.ref} created.\n\n` +
      "Support has been notified. Replies will come here in Telegram — just keep typing in this chat.",
    MAIN_BUTTONS
  );
}

async function createFromMessage(
  m: CustomerMsg, body: string, origin: string,
  opts: { askEmailAfter?: boolean } = {}
) {
  const c = await getTelegramCustomer(m.chatId);
  const context = c?.pendingContext || "";
  const orderRef = context.startsWith("order_") ? context.slice(6).slice(0, 80) : "";
  const ticketRefCtx = context.startsWith("ticket_") ? context.slice(7) : "";
  const knownEmail = c?.email && EMAIL_RE.test(c.email) ? c.email : "";
  const email = knownEmail ||
    `telegram-${m.chatId}@telegram.digitsocialz.invalid`;
  const subject = body.split("\n")[0].slice(0, 120) || "Telegram support";
  const { ticket } = await createTicket({
    customerName: m.displayName || (m.username ? `@${m.username}` : "Telegram customer"),
    customerEmail: email,
    orderRef: orderRef || ticketRefCtx,
    subject, message: body,
    source: "telegram", customerTelegramChatId: m.chatId,
  });
  const askEmail = Boolean(opts.askEmailAfter && !knownEmail);
  // Notify support FIRST; bookkeeping runs alongside, never ahead
  // of the agent notification card.
  const bookkeeping = Promise.all([
    addMessage({
      ticket, senderType: "system", senderName: "System", internal: true,
      body: `Opened from Telegram (@${m.username || "no username"}, chat ${m.chatId}). Identity UNVERIFIED — do not share order/credential details until verified.`,
    }).catch(() => {}),
    upsertTelegramCustomer({
      chatId: m.chatId, activeTicketRef: ticket.ref,
      state: askEmail ? "awaiting_email" : "chatting",
      pendingContext: askEmail ? EMAIL_AFTER_TICKET : "",
    }).catch(() => {}),
    logSupportAudit("customer", "ticket_created_telegram", ticket.ref, subject.slice(0, 80)).catch(() => {}),
  ]);
  const routed = await notifyTelegramTicket({ ticket, kind: "new", preview: body, origin, suppressCard: Boolean(m.media) });
  await Promise.all([relayMedia(m, routed, origin), bookkeeping]);
  await sendCreated(m.chatId, ticket);
  if (askEmail) await send(m.chatId, EMAIL_PROMPT, SKIP_BUTTONS);
  return ticket;
}

async function appendToTicket(m: CustomerMsg, t: SupportTicket, body: string, origin: string) {
  const wasResolved = t.status === "resolved";
  const result = await addMessage({
    ticket: t, senderType: "customer", senderName: t.customerName,
    body, nextStatus: "open",
  });
  void upsertTelegramCustomer({ chatId: m.chatId, state: "chatting", pendingContext: "" }).catch(() => {});
  const routed = await notifyTelegramTicket({
    ticket: result.ticket, kind: "customer-reply", preview: body, origin, suppressCard: Boolean(m.media),
  });
  await relayMedia(m, routed, origin);
  if (wasResolved) {
    await send(
      m.chatId,
      `${REASSURANCE}\n\n🎫 Ticket ${t.ref} reopened — replies will come here in Telegram.`,
      MAIN_BUTTONS
    );
  }
}

async function startNew(chatId: string, from: From) {
  if ((await countOpenTelegramTickets(chatId).catch(() => 0)) >= 3) {
    const t = await activeTicket(chatId);
    await send(
      chatId,
      `You already have 3 open tickets${t ? ` — your latest is ${t.ref}` : ""}. ` +
        "An agent will reply here shortly; please continue in this chat.",
      MAIN_BUTTONS
    );
    return;
  }
  const c = await getTelegramCustomer(chatId).catch(() => null);
  await upsertTelegramCustomer({
    chatId, telegramUserId: from.userId, username: from.username,
    displayName: from.displayName, state: "awaiting_email",
    pendingContext: c?.pendingContext === EMAIL_AFTER_TICKET ? "" : c?.pendingContext || "",
  }).catch(() => {});
  await send(chatId, EMAIL_PROMPT, SKIP_BUTTONS);
}

async function showMyTicket(chatId: string) {
  const t = await activeTicket(chatId);
  if (!t || t.status === "resolved") {
    await send(
      chatId,
      t
        ? `🎫 Ticket ${t.ref} is closed. Tap New ticket if you need help again.`
        : "You don't have a ticket yet. Tap New ticket and tell us what's wrong.",
      MAIN_BUTTONS
    );
    return;
  }
  await send(
    chatId,
    t.status === "waiting" ? `Ticket ${t.ref} is waiting for your reply.` : `Ticket ${t.ref} is open. An agent will reply here shortly.`,
    MAIN_BUTTONS
  );
}

async function closeTicket(chatId: string) {
  const t = await activeTicket(chatId);
  if (t && t.status !== "resolved") {
    await setTicketStatus(t.ref, "resolved").catch(() => {});
    await upsertTelegramCustomer({ chatId, state: "idle", pendingContext: "" }).catch(() => {});
    await send(
      chatId,
      `✅ Ticket ${t.ref} closed. Message us anytime you need help.`,
      MAIN_BUTTONS
    );
    return;
  }
  await upsertTelegramCustomer({ chatId, state: "idle", pendingContext: "" }).catch(() => {});
  await send(chatId, "No open ticket to close. Tap New ticket if you need help.", MAIN_BUTTONS);
}

/** Skip-email tap: before the issue, or after a direct first message. */
async function skipEmail(chatId: string) {
  const c = await getTelegramCustomer(chatId).catch(() => null);
  if (c?.pendingContext === EMAIL_AFTER_TICKET) {
    await upsertTelegramCustomer({ chatId, state: "chatting", pendingContext: "" }).catch(() => {});
    await send(chatId, "No problem — an agent will reply here shortly.", MAIN_BUTTONS);
    return;
  }
  await upsertTelegramCustomer({ chatId, state: "awaiting_message" }).catch(() => {});
  await send(chatId, `No problem. ${DESCRIBE_PROMPT}`);
}

export async function handleCustomerCallback(
  chatId: string, data: string, origin: string, from: From
): Promise<boolean> {
  if (!data.startsWith("cust:")) return false;
  const action = data.slice(5);
  const [ready, sections] = await Promise.all([telegramCustomersReady(), getSections().catch(() => null)]);
  if (ready === false || sections?.support === false) {
    await send(chatId, `Hi 👋 Please message us here: ${origin}/contact`);
    return true;
  }
  if (action === "new") await startNew(chatId, from);
  else if (action === "my") await showMyTicket(chatId);
  else if (action === "close") { const t=await activeTicket(chatId); if(t&&t.status!=="resolved") await send(chatId,`Close ticket ${t.ref}?`,[[{text:"Yes, close",callback_data:"cust:close-confirm"},{text:"Keep open",callback_data:"cust:my"}]]); else await closeTicket(chatId); }
  else if (action === "close-confirm") await closeTicket(chatId);
  else if (action === "skip-email") await skipEmail(chatId);
  else await send(chatId, GREETING, MAIN_BUTTONS);
  return true;
}

export async function handleCustomerMessage(m: CustomerMsg, origin: string): Promise<void> {
  const [ready, sections] = await Promise.all([telegramCustomersReady(), getSections().catch(() => null)]);
  if (ready === false || sections?.support === false) {
    await send(m.chatId, `Hi 👋 Please message us here: ${origin}/contact`);
    return;
  }

  const early = await getTelegramCustomer(m.chatId).catch(() => null);
  if (early?.blockedAt) { await send(m.chatId, `Support is currently unavailable in Telegram. Please contact us here: ${origin}/contact`); return; }
  const text = (m.media ? "" : m.text || "").trim();
  const from: From = { username: m.username, displayName: m.displayName, userId: m.userId };
  const start = text.match(/^\/start(?:@\S+)?(?:\s+(\S+))?$/i);
  if (start) {
    const payload = (start[1] || "").slice(0, 64);
    await upsertTelegramCustomer({
      chatId: m.chatId, telegramUserId: m.userId, username: m.username,
      displayName: m.displayName,
      ...(payload && payload !== "support" ? { pendingContext: payload } : {}),
    }).catch(() => {});
    await send(m.chatId, GREETING, MAIN_BUTTONS);
    return;
  }
  if (/^\/new(?:@\S+)?$/i.test(text)) { await startNew(m.chatId, from); return; }
  if (/^\/(?:myticket|my)(?:@\S+)?$/i.test(text)) { await showMyTicket(m.chatId); return; }
  if (/^\/close(?:@\S+)?$/i.test(text)) { await closeTicket(m.chatId); return; }
  if (text.startsWith("/")) { await send(m.chatId, GREETING, MAIN_BUTTONS); return; }

  const c = await getTelegramCustomer(m.chatId);
  if (c?.blockedAt) {
    await send(m.chatId, `Please message us here: ${origin}/contact`);
    return;
  }
  if (!text && !m.media) return;
  if (m.media && telegramMediaTooLarge(m.media)) { await send(m.chatId, MEDIA_FAIL); return; }

  void sendTelegramTyping(m.chatId).catch(() => {});
  const body = (m.media
    ? [(m.caption || "").trim(), telegramMediaLabel(m.media, "Customer")].filter(Boolean).join("\n")
    : text).slice(0, 4000);

  // Email step (New ticket flow, or after a direct first message).
  if (c?.state === "awaiting_email" && !m.media) {
    const afterTicket = c.pendingContext === EMAIL_AFTER_TICKET;
    if (EMAIL_RE.test(text)) {
      const email = text.toLowerCase();
      await upsertTelegramCustomer({
        chatId: m.chatId, email,
        state: afterTicket ? "chatting" : "awaiting_message",
        pendingContext: afterTicket ? "" : c.pendingContext,
      }).catch(() => {});
      if (afterTicket) {
        const t = await activeTicket(m.chatId);
        if (t && t.customerEmail.endsWith("@telegram.digitsocialz.invalid"))
          await updateSupportTicket(t.ref, { customer_email: email }, { customerEmail: email }).catch(() => {});
        await send(
          m.chatId,
          `Thanks — we'll also send updates to ${email}. An agent will reply here shortly.`,
          MAIN_BUTTONS
        );
      } else {
        await send(m.chatId, `Thanks. ${DESCRIBE_PROMPT}`);
      }
      return;
    }
    if (afterTicket) {
      // They ignored the email ask and kept chatting — never trap them.
      const t = await activeTicket(m.chatId);
      if (t) { await appendToTicket(m, t, body, origin); return; }
      await upsertTelegramCustomer({ chatId: m.chatId, state: "chatting", pendingContext: "" }).catch(() => {});
      await createFromMessage(m, body, origin);
      return;
    }
    if (text.includes("@") && text.length < 80) {
      await send(m.chatId, "That email doesn't look right — send it again, or tap Skip and chat here either way.", SKIP_BUTTONS);
      return;
    }
    await createFromMessage(m, body, origin, { askEmailAfter: true });
    return;
  }

  // Album/follow-up media while the email ask is still open:
  // append to the ticket just created, never a duplicate.
  if (m.media && c?.state === "awaiting_email" && c.pendingContext === EMAIL_AFTER_TICKET) {
    const t = await activeTicket(m.chatId);
    if (t && t.status !== "resolved") { await appendToTicket(m, t, body, origin); return; }
  }

  // Issue message after the email step: create + reassure + ref.
  if (c?.state === "awaiting_message" || c?.state === "awaiting_email") {
    if ((await countOpenTelegramTickets(m.chatId).catch(() => 0)) >= 3) {
      const t = await activeTicket(m.chatId);
      if (t && t.status !== "resolved") {
        await appendToTicket(m, t, body, origin);
        await send(
          m.chatId,
          `${REASSURANCE}\n\n🎫 Your latest ticket is ${t.ref} — replies will come here in Telegram.`,
          MAIN_BUTTONS
        );
        return;
      }
    }
    await createFromMessage(m, body, origin);
    return;
  }

  const t = await activeTicket(m.chatId);
  if (t && t.status !== "resolved") {
    // A bare email after the prompt is for updates, not the agent.
    if (EMAIL_RE.test(text) && t.customerEmail.endsWith("@telegram.digitsocialz.invalid")) {
      const email = text.toLowerCase();
      await upsertTelegramCustomer({ chatId: m.chatId, email, state: "chatting", pendingContext: "" }).catch(() => {});
      await updateSupportTicket(t.ref, { customer_email: email }, { customerEmail: email }).catch(() => {});
      await send(
        m.chatId,
        `Thanks — we'll also send updates to ${email}. An agent will reply here shortly.`,
        MAIN_BUTTONS
      );
      return;
    }
    // Follow-up on an open ticket: silent append, human chat.
    await appendToTicket(m, t, body, origin);
    return;
  }
  if (t?.status === "resolved" && c?.state === "chatting") {
    await appendToTicket(m, t, body, origin);
    return;
  }

  // First message (no ticket yet): create, reassure, show the
  // ref + buttons, then ask email for updates with Skip.
  await upsertTelegramCustomer({
    chatId: m.chatId, telegramUserId: m.userId, username: m.username,
    displayName: m.displayName, pendingContext: c?.pendingContext || "",
  }).catch(() => {});
  await createFromMessage(m, body, origin, { askEmailAfter: true });
}

export { notifyCustomerTelegramReply };
