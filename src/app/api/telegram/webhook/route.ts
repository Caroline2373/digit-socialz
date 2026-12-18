import { NextResponse } from "next/server";
import {
  addMessage,
  agentCanAccessTicket,
  assignTicket,
  claimTicket,
  claimTelegramUpdate,
  escalateTicket,
  findAgentByTelegramChat,
  findTelegramMessage,
  getTicket,
  linkTelegramByCode,
  listTickets,
  logSupportAudit,
  recordTelegramMessage,
  setAgentAvailability,
  SupportError,
  ticketUrl,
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
import { sendAdminAlertEmail, sendPlainEmail } from "@/lib/notify";
import { notifyAdminTelegramAlert } from "@/lib/admin-telegram-core";
import {
  closeSupportTicket,
  customerRecentTransactions,
  formatTelegramHistory,
} from "@/lib/support-actions";
import { SITE_NAME } from "@/lib/data";
import { timingSafeEqualStr } from "@/lib/crypto-util";
import { enforceRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/telegram/webhook — Telegram Bot API updates.
 *
 * Security: Telegram echoes the webhook secret in the
 * X-Telegram-Bot-Api-Secret-Token header (registered by the
 * admin "Connect Telegram bot" button; derived from the bot
 * token unless TELEGRAM_WEBHOOK_SECRET overrides it);
 * anything else is rejected. Only chats linked to an ACTIVE
 * Support ID can act — everyone else gets a polite no-access
 * reply. Deactivated agents are blocked instantly.
 *
 *  /start <code>   link this Telegram to the agent who generated
 *                  the one-time code in the support desk
 *  reply to a bot ticket notification -> reply lands on the
 *                  ticket (customer unread + email), status waiting
 *  plain text      goes to the agent's active ticket, else their
 *                  latest assigned ticket needing a reply
 *  Reply button    force-reply prompt targeted at that ticket
 *  /reply          tappable ticket picker (or /reply TKT-XXXX <text>)
 *  /online /offline /status  availability
 *  /tickets        my open assigned tickets
 *  /claim /resolve /close [TKT-XXXX]  close asks to confirm,
 *                  optional closing message notifies customer
 *  /history [TKT-XXXX]  customer recent orders/VTU/wallet
 *  /desk /help     support desk link / command guide
 *  buttons         Claim / Resolve / Escalate / Open support desk
 * Typing "/" lists these commands (setMyCommands, registered
 * on admin Connect and refreshed on bot interaction).
 *
 * Always answers 200 for handled updates so Telegram does not
 * retry (a retry could double-post an agent reply).
 */

const NO_ACCESS =
  "🟠 Digit Socialz Support\nAgents only. Sign in to the support desk → My settings → Link Telegram.\nCustomers: use the website support form or WhatsApp.";

async function reply(
  chatId: string,
  text: string,
  replyTo?: number,
  buttons?: { text: string; url?: string; callback_data?: string }[][],
  persistentKeyboard = false
) {
  return sendTelegramMessage({
    chatId,
    text,
    replyToMessageId: replyTo,
    buttons,
    persistentKeyboard,
  });
}

/**
 * Active ticket per chat, stored in the existing bot-message
 * mapping table under message_id 0 (no new SQL needed). Set by
 * tapping a ticket in /tickets or /reply, the Reply button, a
 * claim, or any successful reply — so plain follow-up messages
 * keep going to the same customer until the agent switches.
 */
const ACTIVE_TICKET_MESSAGE_ID = 0;
const setActiveTicket = (chatId: string, agentId: string, ref: string) =>
  recordTelegramMessage({
    chatId,
    messageId: ACTIVE_TICKET_MESSAGE_ID,
    ticketRef: ref,
    agentId,
  });

type TicketSummary = Awaited<ReturnType<typeof listTickets>>["tickets"][number];

async function openAssignedTickets(agentId: string): Promise<TicketSummary[]> {
  const { tickets } = await listTickets({ assignedAgentId: agentId, limit: 50 });
  return tickets
    .filter((t) => t.status !== "resolved")
    .sort((a, b) => {
      const aWait = a.awaitingAgentSince ? Date.parse(a.awaitingAgentSince) : 0;
      const bWait = b.awaitingAgentSince ? Date.parse(b.awaitingAgentSince) : 0;
      if (bWait !== aWait) return bWait - aWait;
      return Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);
    });
}

/** Active > my latest open > latest unassigned open. */
async function fallbackTicketRef(chatId: string, agentId: string) {
  const active = await activeTicketRef(chatId);
  if (active) return active;
  const mine = await openAssignedTickets(agentId);
  if (mine[0]) return mine[0].ref;
  const { tickets } = await listTickets({ assignedAgentId: null, limit: 20 });
  return tickets.find((t) => t.status !== "resolved")?.ref;
}

const ticketPickerButtons = (tickets: TicketSummary[], activeRef?: string | null) =>
  tickets.slice(0, 8).map((t) => [
    {
      text: `${t.ref === activeRef ? "▶ " : t.unreadForAgent ? "● " : ""}${t.ref} · ${t.customerName} — ${t.subject}`.slice(0, 60),
      callback_data: `reply:${t.ref}`,
    },
  ]);

const activeTicketRef = async (chatId: string) =>
  (await findTelegramMessage(chatId, ACTIVE_TICKET_MESSAGE_ID))?.ticketRef ?? null;

/** Force-reply prompt pre-targeted to one ticket. */
async function promptReply(
  chatId: string,
  agent: { id: string },
  ticket: { ref: string; customerName: string; subject: string }
) {
  await setActiveTicket(chatId, agent.id, ticket.ref);
  const sent = await sendTelegramMessage({
    chatId,
    text: `▶ Active: ${ticket.ref} · ${ticket.customerName}\n${ticket.subject}\nType your reply now:`,
    forceReplyPlaceholder: `Reply to ${ticket.customerName}…`,
  });
  if (sent.ok && sent.messageId)
    await recordTelegramMessage({
      chatId,
      messageId: sent.messageId,
      ticketRef: ticket.ref,
      agentId: agent.id,
    });
}


const CLOSE_PROMPT_PREFIX = "🟠 Closing message for ";

/** Ask before closing: close now, add a closing message, or cancel. */
async function promptClose(
  chatId: string,
  agent: { id: string },
  ticket: { ref: string; customerName: string; subject: string; status: string }
) {
  if (ticket.status === "resolved") {
    await reply(chatId, `${ticket.ref} is already resolved.`);
    return;
  }
  await setActiveTicket(chatId, agent.id, ticket.ref);
  await reply(
    chatId,
    `Close ${ticket.ref} (${ticket.customerName})?\n${ticket.subject}\n\nThe customer will be notified. If they reply, it reopens.`,
    undefined,
    [
      [{ text: "Confirm close", callback_data: `close-confirm:${ticket.ref}` }],
      [{ text: "Add closing message", callback_data: `close-msg:${ticket.ref}` }],
      [{ text: "Cancel", callback_data: `close-cancel:${ticket.ref}` }],
    ]
  );
}

async function promptClosingMessage(
  chatId: string,
  agent: { id: string },
  ticket: { ref: string; customerName: string }
) {
  await setActiveTicket(chatId, agent.id, ticket.ref);
  const sent = await sendTelegramMessage({
    chatId,
    text: `${CLOSE_PROMPT_PREFIX}${ticket.ref} · ${ticket.customerName}\nType the closing message now — sending it closes the ticket and notifies the customer:`,
    forceReplyPlaceholder: "Closing message…",
  });
  if (sent.ok && sent.messageId)
    await recordTelegramMessage({
      chatId,
      messageId: sent.messageId,
      ticketRef: ticket.ref,
      agentId: agent.id,
    });
}

async function sendHistory(chatId: string, ticket: any) {
  const history = await customerRecentTransactions(ticket, 8);
  await reply(chatId, formatTelegramHistory(ticket, history), undefined, [
    [
      { text: "Reply", callback_data: `reply:${ticket.ref}` },
      { text: "Close", callback_data: `close:${ticket.ref}` },
    ],
  ]);
}

const commandGuide = (origin: string) =>
  [
    "🟠 Digit Socialz Support",
    "Just type your reply — it goes to your active/latest ticket.",
    "",
    "My tickets · Help · Online · Offline (buttons below)",
    "/tickets pick a ticket · /reply pick + reply",
    "/status availability + active ticket",
    "/close close active ticket · /history recent transactions",
    "/claim TKT-XXXXXX · /desk",
    `Desk: ${origin}/ds-support`,
  ].join("\n");

export async function POST(req: Request) {
  if (!telegramConfigured())
    return NextResponse.json({ ok: false, error: "Telegram is not set up yet." }, { status: 503 });
  const secret = req.headers.get("x-telegram-bot-api-secret-token") || "";
  const expected = await telegramWebhookSecret();
  if (!expected || !timingSafeEqualStr(secret, expected))
    return NextResponse.json({ ok: false }, { status: 401 });

  const update = await req.json().catch(() => ({}));
  // Dedupe: a Telegram retry of the same update must never
  // double-post an agent reply or re-run an action.
  if (!(await claimTelegramUpdate(update?.update_id)))
    return NextResponse.json({ ok: true, duplicate: true });
  const origin = siteOrigin(new URL(req.url).origin);
  void sweepSupportEscalations(origin).catch(() => {});
  // Keep the "/" command menu published (throttled hourly).
  void registerTelegramBotProfile().catch(() => {});

  try {
    /* ---------- inline button taps ---------- */
    const cb = update?.callback_query;
    if (cb) {
      const chatId = String(cb.message?.chat?.id ?? cb.from?.id ?? "");
      const data = String(cb.data || "");
      const [action, refRaw] = data.split(":");
      const ref = (refRaw || "").trim().toUpperCase();
      const agent = chatId ? await findAgentByTelegramChat(chatId) : null;
      if (!agent || !agent.active) {
        await answerTelegramCallback(String(cb.id), "No access. Link your Telegram in the support desk first.");
        return NextResponse.json({ ok: true });
      }
      const blocked = enforceRateLimits([
        { key: `telegram:${chatId}`, rule: { limit: 60, windowMs: 60_000 } },
      ]);
      if (blocked) {
        await answerTelegramCallback(String(cb.id), "Too many actions. Wait a minute.");
        return NextResponse.json({ ok: true });
      }
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (!ticket) {
        await answerTelegramCallback(String(cb.id), "Ticket not found.");
        return NextResponse.json({ ok: true });
      }
      // Scoping: only own + unassigned tickets (claim included —
      // claimTicket also refuses another agent's ticket).
      if (!agentCanAccessTicket(ticket, agent.id)) {
        await answerTelegramCallback(String(cb.id), `Assigned to ${ticket.assignedAgentId}.`);
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
        return NextResponse.json({ ok: true });
      }
      if (action === "reply") {
        await answerTelegramCallback(String(cb.id), `Replying to ${ticket.ref}`);
        await promptReply(chatId, agent, ticket);
      } else if (action === "claim") {
        try {
          const updated = await claimTicket(ticket.ref, agent.id);
          await setActiveTicket(chatId, agent.id, updated.ref);
          await logSupportAudit(agent.id, "ticket_claim", ticket.ref, "via telegram");
          await answerTelegramCallback(String(cb.id), `Claimed ${updated.ref} (${agent.id}).`);
          await reply(chatId, `${ticket.ref} is yours (${agent.id}). Just type your reply.`);
        } catch (e) {
          await answerTelegramCallback(String(cb.id), e instanceof SupportError ? e.message : "Could not claim ticket.");
          await reply(chatId, e instanceof SupportError ? e.message : "Could not claim that ticket.");
        }
      } else if (action === "history") {
        await answerTelegramCallback(String(cb.id), `Recent transactions for ${ticket.customerName}`);
        await setActiveTicket(chatId, agent.id, ticket.ref);
        await logSupportAudit(agent.id, "lookup", ticket.ref, "recent transactions via telegram");
        await sendHistory(chatId, ticket);
      } else if (action === "resolve" || action === "close") {
        await answerTelegramCallback(String(cb.id), `Confirm closing ${ticket.ref}`);
        await promptClose(chatId, agent, ticket);
      } else if (action === "close-confirm") {
        const result = await closeSupportTicket({
          ticket, agent, via: "telegram", origin,
        });
        await answerTelegramCallback(String(cb.id), result.alreadyClosed ? `${ticket.ref} already resolved.` : `${ticket.ref} closed.`);
        await reply(chatId, result.alreadyClosed
          ? `${ticket.ref} was already resolved.`
          : `✓ ${ticket.ref} closed by ${agent.id}. Customer notified — a reply from them reopens it.`);
      } else if (action === "close-msg") {
        await answerTelegramCallback(String(cb.id), "Type the closing message");
        await promptClosingMessage(chatId, agent, ticket);
      } else if (action === "close-cancel") {
        await answerTelegramCallback(String(cb.id), "Not closed.");
        await reply(chatId, `${ticket.ref} not closed.`);
      } else if (action === "escalate") {
        const updated = await escalateTicket(ticket.ref);
        await addMessage({
          ticket: updated,
          senderType: "agent",
          senderName: `${agent.name} (${agent.id})`,
          agentId: agent.id,
          body: `Escalated to admin by ${agent.id} via Telegram.`,
          internal: true,
        }).catch(() => {});
        await logSupportAudit(agent.id, "ticket_escalate", ticket.ref, "via telegram");
        void notifyAdminTelegramAlert({ title: `🆘 Support escalated: ${ticket.ref}`,
          lines: [`Escalated by ${agent.name} (${agent.id}) via Telegram`, `Customer: ${ticket.customerName}`, `Subject: ${ticket.subject}`],
          buttons: [[{ text: "Support", callback_data: "view:support" }]] });
        void sendAdminAlertEmail(
          `${SITE_NAME} support escalation ${ticket.ref}`,
          [
            `Ticket ${ticket.ref} was escalated by ${agent.name} (${agent.id}) via Telegram.`,
            `Customer: ${ticket.customerName} <${ticket.customerEmail}>`,
            `Subject: ${ticket.subject}`,
            "",
            "Open the admin dashboard Support section to review all tickets.",
          ].join("\n")
        ).catch(() => {});
        await answerTelegramCallback(String(cb.id), `${ticket.ref} escalated to admin.`);
        await reply(chatId, `${ticket.ref} escalated to admin by ${agent.id}.`);
      } else {
        await answerTelegramCallback(String(cb.id), "Unknown action.");
      }
      return NextResponse.json({ ok: true });
    }

    /* ---------- messages ---------- */
    const msg = update?.message;
    if (!msg) return NextResponse.json({ ok: true });
    const chatId = String(msg.chat?.id ?? "");
    let text = String(msg.text || "").trim();
    // Persistent keyboard buttons send their label as a message.
    const keyboardCommand: Record<string, string> = {
      "my tickets": "/tickets",
      help: "/help",
      online: "/online",
      offline: "/offline",
    };
    if (!msg.reply_to_message && keyboardCommand[text.toLowerCase()])
      text = keyboardCommand[text.toLowerCase()];
    const username = msg.from?.username ? String(msg.from.username) : null;
    if (!chatId || !text) return NextResponse.json({ ok: true });

    const blocked = enforceRateLimits([
      { key: `telegram:${chatId}`, rule: { limit: 60, windowMs: 60_000 } },
    ]);
    if (blocked) return NextResponse.json({ ok: true });

    // /start <one-time code> — self-linking.
    const startMatch = text.match(/^\/start(?:@\S+)?\s+(\S+)$/);
    if (startMatch) {
      try {
        const agent = await linkTelegramByCode({
          code: startMatch[1],
          chatId,
          username,
        });
        await reply(
          chatId,
          `🟠 Welcome to Digit Socialz Support\nLinked as ${agent.id} (${agent.name}).\n\nTickets arrive here. Tap Reply on a ticket, or just type — it goes to your active/latest ticket. Use the buttons below any time.`,
          undefined,
          undefined,
          true
        );
      } catch (e) {
        await reply(
          chatId,
          e instanceof SupportError
            ? e.message
            : "Linking failed. Generate a fresh code in My settings and try again."
        );
      }
      return NextResponse.json({ ok: true });
    }
    if (/^\/start(?:@\S+)?$/.test(text) || /^\/help(?:@\S+)?$/.test(text)) {
      const agent = await findAgentByTelegramChat(chatId);
      const activeRef = agent?.active ? await activeTicketRef(chatId) : null;
      await reply(
        chatId,
        agent && agent.active
          ? `${commandGuide(origin)}\n\n${agent.id} · ${agent.online ? "Online" : "Offline"}${activeRef ? ` · ▶ Active ${activeRef}` : ""}`
          : NO_ACCESS,
        undefined,
        undefined,
        Boolean(agent?.active)
      );
      return NextResponse.json({ ok: true });
    }

    const agent = await findAgentByTelegramChat(chatId);
    if (!agent || !agent.active) {
      await reply(chatId, NO_ACCESS);
      return NextResponse.json({ ok: true });
    }
    if (/^\/(online|offline)(?:@\S+)?$/i.test(text)) {
      const online = /^\/online/i.test(text);
      try {
        await setAgentAvailability(agent.id, online, agent.id);
        await reply(
          chatId,
          online
            ? `● Online (${agent.id}) — new tickets will be shared with you.`
            : `○ Offline (${agent.id}) — no new tickets until you tap Online.`,
          undefined,
          undefined,
          true
        );
      } catch (e) {
        await reply(chatId, e instanceof SupportError ? e.message : "Could not update availability.");
      }
      return NextResponse.json({ ok: true });
    }
    if (/^\/status(?:@\S+)?$/i.test(text)) {
      const activeRef = await activeTicketRef(chatId);
      await reply(
        chatId,
        `${agent.id} · ${agent.online ? "● Online" : "○ Offline"}${activeRef ? ` · ▶ Active ${activeRef}` : " · No active ticket"}`,
        undefined,
        undefined,
        true
      );
      return NextResponse.json({ ok: true });
    }

    if (/^\/desk(?:@\S+)?$/i.test(text)) {
      await reply(
        chatId,
        `Support desk for ${agent.id}: ${origin}/ds-support`,
        undefined,
        [[{ text: "Desk", url: `${origin}/ds-support` }]]
      );
      return NextResponse.json({ ok: true });
    }
    if (/^\/(tickets|reply)(?:@\S+)?$/i.test(text)) {
      const open = await openAssignedTickets(agent.id);
      if (!open.length) {
        await reply(
          chatId,
          `No open tickets assigned to you${agent.online ? "" : " — you are OFFLINE, send /online"}.`
        );
      } else {
        await reply(
          chatId,
          `${open.length} open ticket${open.length === 1 ? "" : "s"} — tap one to reply:`,
          undefined,
          ticketPickerButtons(open, await activeTicketRef(chatId))
        );
      }
      return NextResponse.json({ ok: true });
    }

    const historyMatch = text.match(/^\/history(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?$/i);
    if (historyMatch) {
      let ref: string | undefined = historyMatch[1]?.toUpperCase();
      if (!ref) ref = await fallbackTicketRef(chatId, agent.id);
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (ticket && !agentCanAccessTicket(ticket, agent.id))
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
      else if (!ticket) await reply(chatId, "No active ticket. Send /history TKT-XXXXXX or tap History under a ticket.");
      else {
        await setActiveTicket(chatId, agent.id, ticket.ref);
        await logSupportAudit(agent.id, "lookup", ticket.ref, "recent transactions via telegram command");
        await sendHistory(chatId, ticket);
      }
      return NextResponse.json({ ok: true });
    }
    const closeMatch = text.match(/^\/(?:close|resolve)(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?(?:\s+([\s\S]+))?$/i);
    if (closeMatch) {
      let ref: string | undefined = closeMatch[1]?.toUpperCase();
      const closingMessage = (closeMatch[2] || "").trim();
      if (!ref) ref = await fallbackTicketRef(chatId, agent.id);
      const ticket = ref ? await getTicket(ref).catch(() => null) : null;
      if (ticket && !agentCanAccessTicket(ticket, agent.id))
        await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle.`);
      else if (!ticket) await reply(chatId, "No active ticket to close. Send /close TKT-XXXXXX or tap Close under a ticket.");
      else if (closingMessage && closeMatch[1]) {
        // Explicit /close TKT-XXXX <message>: confirm with buttons,
        // message is re-typed via Add closing message if wanted.
        await promptClose(chatId, agent, ticket);
      } else await promptClose(chatId, agent, ticket);
      return NextResponse.json({ ok: true });
    }

    const actionMatch = text.match(
      /^\/(claim)(?:@\S+)?(?:\s+(TKT-[A-Z0-9]+))?$/i
    );
    if (actionMatch) {
      const action = actionMatch[1].toLowerCase();
      const ref = actionMatch[2]?.toUpperCase();
      if (!ref) {
        const open = await openAssignedTickets(agent.id);
        await reply(
          chatId,
          open.length
            ? `Tap a ticket, then use its Claim button — or send /claim TKT-XXXXXX.`
            : `No open tickets. Send /${action} TKT-XXXXXX with a ticket reference.`,
          undefined,
          open.length ? ticketPickerButtons(open, await activeTicketRef(chatId)) : undefined
        );
        return NextResponse.json({ ok: true });
      }
      const ticket = await getTicket(ref).catch(() => null);
      if (!ticket) {
        await reply(chatId, `Ticket ${ref} was not found.`);
        return NextResponse.json({ ok: true });
      }
      try {
        if (action === "claim") {
          const updated = await claimTicket(ticket.ref, agent.id);
          await setActiveTicket(chatId, agent.id, updated.ref);
          await logSupportAudit(agent.id, "ticket_claim", ticket.ref, "via telegram command");
          await reply(chatId, `${updated.ref} is yours. Just type your reply.`);
        }
      } catch (e) {
        await reply(chatId, e instanceof SupportError ? e.message : `Could not ${action} that ticket.`);
      }
      return NextResponse.json({ ok: true });
    }

    if (/^\//.test(text) && !/^\/reply(?:@\S+)?\b/i.test(text)) {
      await reply(chatId, "Unknown command. Type / to see commands, or just type your reply.");
      return NextResponse.json({ ok: true });
    }

    // Work out which ticket this answers, easiest first:
    // reply-to a bot message > /reply TKT-XXXX text > active
    // ticket (tapped in /tickets) > latest assigned ticket
    // needing a reply > latest unassigned. Plain text just works.
    let ticketRef: string | null = null;
    let body = text;
    const isClosingMessage = String(msg.reply_to_message?.text || "").startsWith(CLOSE_PROMPT_PREFIX);
    const replyToId = Number(msg.reply_to_message?.message_id);
    if (Number.isFinite(replyToId) && replyToId > 0) {
      const mapped = await findTelegramMessage(chatId, replyToId);
      if (mapped) ticketRef = mapped.ticketRef;
    }
    const cmdMatch = text.match(
      /^\/reply(?:@\S+)?\s+(TKT-[A-Z0-9]+)(?:\s+([\s\S]+))?$/i
    );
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
    if (!ticketRef) {
      const active = await findTelegramMessage(chatId, ACTIVE_TICKET_MESSAGE_ID);
      if (active) {
        const t = await getTicket(active.ticketRef).catch(() => null);
        if (
          t &&
          t.status !== "resolved" &&
          (!t.assignedAgentId || t.assignedAgentId === agent.id)
        )
          ticketRef = t.ref;
      }
    }
    let openCount = 0;
    if (!ticketRef) {
      const open = await openAssignedTickets(agent.id);
      openCount = open.length;
      if (open.length) ticketRef = open[0].ref;
    }
    if (!ticketRef) {
      const { tickets: unassigned } = await listTickets({
        assignedAgentId: null,
        limit: 20,
      });
      const open = unassigned.filter((t) => t.status !== "resolved");
      if (open.length) ticketRef = open[0].ref;
    }
    if (!ticketRef) {
      await reply(chatId, "No open ticket waiting for a reply. Send /tickets to check.");
      return NextResponse.json({ ok: true });
    }
    const ticket = await getTicket(ticketRef).catch(() => null);
    if (!ticket) {
      await reply(chatId, `Ticket ${ticketRef} was not found.`);
      return NextResponse.json({ ok: true });
    }
    if (!agentCanAccessTicket(ticket, agent.id)) {
      await reply(chatId, `${ticket.ref} is assigned to ${ticket.assignedAgentId}, so it is theirs to handle. Send /tickets for yours.`);
      return NextResponse.json({ ok: true });
    }
    if (ticket.status === "resolved") {
      await reply(chatId, `${ticket.ref} is resolved. Send /tickets for open tickets.`);
      return NextResponse.json({ ok: true });
    }
    if (!body) {
      await promptReply(chatId, agent, ticket);
      return NextResponse.json({ ok: true });
    }
    if (isClosingMessage) {
      const result = await closeSupportTicket({
        ticket, agent, closingMessage: body, via: "telegram", origin,
      });
      await reply(
        chatId,
        result.alreadyClosed
          ? `${ticket.ref} was already resolved.`
          : `✓ ${ticket.ref} closed by ${agent.id} with your closing message. Customer notified.`,
        Number(msg.message_id) || undefined,
        undefined,
        true
      );
      return NextResponse.json({ ok: true });
    }

    const result = await addMessage({
      ticket,
      senderType: "agent",
      senderName: `${agent.name} (${agent.id})`,
      agentId: agent.id,
      body: body.slice(0, 4000),
      internal: false,
      nextStatus: "waiting",
    });
    let updated = result.ticket;
    if (!updated.assignedAgentId)
      updated = await claimTicket(updated.ref, agent.id).catch(() => updated);
    await setActiveTicket(chatId, agent.id, updated.ref);
    await logSupportAudit(agent.id, "ticket_reply", ticket.ref, "via telegram");
    const url = await ticketUrl(origin, updated);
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
    if (!openCount)
      openCount = (await openAssignedTickets(agent.id)).length;
    await reply(
      chatId,
      `✓ Sent to customer on ${ticket.ref} (${ticket.customerName}).${openCount > 1 ? " Type again to continue, or tap My tickets to switch." : ""}`,
      Number(msg.message_id) || undefined,
      undefined,
      true
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(
      "[telegram] webhook failed:",
      e instanceof Error ? e.message : e
    );
    // 200 anyway: a Telegram retry could double-post an agent reply.
    return NextResponse.json({ ok: true });
  }
}
