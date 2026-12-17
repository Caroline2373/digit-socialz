import { NextResponse } from "next/server";
import {
  addMessage,
  assignTicket,
  claimTicket,
  escalateTicket,
  findAgentByTelegramChat,
  findTelegramMessage,
  getTicket,
  linkTelegramByCode,
  logSupportAudit,
  setAgentAvailability,
  setTicketStatus,
  SupportError,
  ticketUrl,
} from "@/lib/support";
import {
  answerTelegramCallback,
  sendTelegramMessage,
  siteOrigin,
  sweepSupportEscalations,
  telegramConfigured,
  telegramWebhookSecret,
} from "@/lib/telegram";
import { sendAdminAlertEmail, sendPlainEmail } from "@/lib/notify";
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
 *  /reply TKT-XXXX <text>  same, without replying to a message
 *  buttons         Claim / Resolve / Escalate / Open support desk
 *
 * Always answers 200 for handled updates so Telegram does not
 * retry (a retry could double-post an agent reply).
 */

const NO_ACCESS =
  "This bot is for Digit Socialz support agents only. If you are a support agent, sign in to the support desk, open My settings, and tap Link Telegram. Customers: please use the support form on the website or WhatsApp.";

async function reply(chatId: string, text: string, replyTo?: number) {
  await sendTelegramMessage({ chatId, text, replyToMessageId: replyTo });
}

export async function POST(req: Request) {
  if (!telegramConfigured())
    return NextResponse.json({ ok: false, error: "Telegram is not set up yet." }, { status: 503 });
  const secret = req.headers.get("x-telegram-bot-api-secret-token") || "";
  const expected = await telegramWebhookSecret();
  if (!expected || !timingSafeEqualStr(secret, expected))
    return NextResponse.json({ ok: false }, { status: 401 });

  const update = await req.json().catch(() => ({}));
  const origin = siteOrigin(new URL(req.url).origin);
  void sweepSupportEscalations(origin).catch(() => {});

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
      if (action === "claim") {
        try {
          const updated = await claimTicket(ticket.ref, agent.id);
          await logSupportAudit(agent.id, "ticket_claim", ticket.ref, "via telegram");
          await answerTelegramCallback(String(cb.id), `Claimed ${updated.ref} (${agent.id}).`);
          await reply(chatId, `${ticket.ref} is now assigned to you (${agent.id}). Reply to the ticket message to answer the customer.`);
        } catch (e) {
          await answerTelegramCallback(String(cb.id), e instanceof SupportError ? e.message : "Could not claim ticket.");
          await reply(chatId, e instanceof SupportError ? e.message : "Could not claim that ticket.");
        }
      } else if (action === "resolve") {
        await setTicketStatus(ticket.ref, "resolved");
        await logSupportAudit(agent.id, "ticket_status", ticket.ref, "resolved via telegram");
        await answerTelegramCallback(String(cb.id), `${ticket.ref} resolved.`);
        await reply(chatId, `${ticket.ref} marked resolved by ${agent.id}.`);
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
    const text = String(msg.text || "").trim();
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
          `Linked. This Telegram is now ${agent.id} (${agent.name}). New tickets and customer replies will arrive here — reply to a ticket message and your answer goes straight to the customer.`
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
      await reply(
        chatId,
        agent && agent.active
          ? `You are linked as ${agent.id} (${agent.name}). Reply to any ticket message here to answer the customer, or use /reply TKT-XXXXXX your message. Buttons under a ticket claim, resolve or escalate it. Send /online or /offline for availability, /status to check. Desk: ${origin}/ds-support`
          : NO_ACCESS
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
        await reply(chatId, online
          ? `You are ONLINE (${agent.id}). New tickets will be shared fairly with you based on current load.`
          : `You are OFFLINE (${agent.id}). You will not receive new tickets until you send /online. Admin can see offline status/time.`);
      } catch (e) {
        await reply(chatId, e instanceof SupportError ? e.message : "Could not update availability.");
      }
      return NextResponse.json({ ok: true });
    }
    if (/^\/status(?:@\S+)?$/i.test(text)) {
      await reply(chatId, `${agent.id} (${agent.name}) is ${agent.online ? "ONLINE" : "OFFLINE"}. Send /online or /offline to change.`);
      return NextResponse.json({ ok: true });
    }

    // Work out which ticket this answers: reply-to mapping first,
    // then an explicit /reply TKT-XXXX command.
    let ticketRef: string | null = null;
    let body = text;
    const replyToId = Number(msg.reply_to_message?.message_id);
    if (Number.isFinite(replyToId) && replyToId > 0) {
      const mapped = await findTelegramMessage(chatId, replyToId);
      if (mapped) ticketRef = mapped.ticketRef;
    }
    const cmdMatch = text.match(/^\/reply(?:@\S+)?\s+(TKT-[A-Z0-9]+)\s+([\s\S]+)$/i);
    if (!ticketRef && cmdMatch) {
      ticketRef = cmdMatch[1].toUpperCase();
      body = cmdMatch[2].trim();
    }
    if (!ticketRef) {
      await reply(
        chatId,
        "Reply directly to a ticket message so I know which customer it is for, or use /reply TKT-XXXXXX your message."
      );
      return NextResponse.json({ ok: true });
    }
    const ticket = await getTicket(ticketRef).catch(() => null);
    if (!ticket) {
      await reply(chatId, `Ticket ${ticketRef} was not found.`);
      return NextResponse.json({ ok: true });
    }
    if (!body) {
      await reply(chatId, "Write your reply after the ticket reference.");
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
    await reply(
      chatId,
      `Sent to the customer on ${ticket.ref} as ${agent.id}.`,
      Number(msg.message_id) || undefined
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
