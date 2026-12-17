import { cleanEnv, isSupabaseConfigured } from "./supabase";
import {
  listTelegramLinkedAgents,
  recordTelegramMessage,
  type SupportTicket,
} from "./support";
import { SITE_NAME } from "./data";

/**
 * Telegram support bot — one bot, many self-linked agents.
 *
 * Env (host only, never in code/chat):
 *  - TELEGRAM_BOT_TOKEN      secret, from @BotFather
 *  - TELEGRAM_BOT_USERNAME   plain var, e.g. DigitSocialzSupportBot
 *  - TELEGRAM_WEBHOOK_SECRET secret, echoed by Telegram in the
 *    X-Telegram-Bot-Api-Secret-Token header on every webhook call
 *
 * Graceful off: with any of them unset the desk shows "not set up
 * yet", notifications are skipped, and the webhook answers 503.
 * Ticket creation/replies NEVER block on Telegram.
 *
 * Messages carry ticket ref/customer/subject/preview only — never
 * delivery credentials, tokens, PINs, wallet or revenue data.
 */

export const telegramBotToken = () => cleanEnv(process.env.TELEGRAM_BOT_TOKEN);
export const telegramBotUsername = () =>
  cleanEnv(process.env.TELEGRAM_BOT_USERNAME).replace(/^@/, "");
export const telegramWebhookSecret = () =>
  cleanEnv(process.env.TELEGRAM_WEBHOOK_SECRET);
export const telegramConfigured = () =>
  Boolean(telegramBotToken() && telegramBotUsername() && telegramWebhookSecret());

export const siteOrigin = (reqOrigin?: string) =>
  (cleanEnv(process.env.NEXT_PUBLIC_SITE_URL) || reqOrigin || "").replace(/\/+$/, "");

/** Deep link an agent taps to link: t.me/<bot>?start=<one-time code>. */
export const telegramLinkUrl = (code: string) =>
  `https://t.me/${telegramBotUsername()}?start=${encodeURIComponent(code)}`;

export interface TelegramButton {
  text: string;
  callback_data?: string;
  url?: string;
}

/** Demo capture so smoke tests can assert payloads without a bot. */
const g = globalThis as any;
export const telegramOutbox: any[] = (g.__telegramOutbox ??= []);

export async function sendTelegramMessage(input: {
  chatId: string;
  text: string;
  buttons?: TelegramButton[][];
  replyToMessageId?: number;
}): Promise<{ ok: boolean; messageId?: number }> {
  const token = telegramBotToken();
  const payload: Record<string, unknown> = {
    chat_id: input.chatId,
    text: input.text.slice(0, 4000),
    disable_web_page_preview: true,
    ...(input.replyToMessageId
      ? { reply_to_message_id: input.replyToMessageId }
      : {}),
    ...(input.buttons?.length
      ? { reply_markup: { inline_keyboard: input.buttons } }
      : {}),
  };
  if (!token || cleanEnv(process.env.TELEGRAM_MOCK) === "true") {
    // Demo/local mock: capture instead of sending (no real bot).
    const messageId = telegramOutbox.length + 1000;
    telegramOutbox.push({ ...payload, message_id: messageId });
    return { ok: true, messageId };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || data?.ok !== true) {
      console.error("[telegram] sendMessage failed", res.status);
      return { ok: false };
    }
    return { ok: true, messageId: data.result?.message_id };
  } catch (e) {
    console.error(
      "[telegram] sendMessage error:",
      e instanceof Error ? e.message : e
    );
    return { ok: false };
  }
}

export async function answerTelegramCallback(
  callbackQueryId: string,
  text: string
): Promise<void> {
  const token = telegramBotToken();
  if (!token || cleanEnv(process.env.TELEGRAM_MOCK) === "true") {
    telegramOutbox.push({ answerCallbackQuery: callbackQueryId, text });
    return;
  }
  try {
    await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: callbackQueryId, text: text.slice(0, 200) }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    /* best-effort */
  }
}

/** Inline buttons under every ticket notification. */
export function ticketButtons(ticket: SupportTicket, origin: string): TelegramButton[][] {
  return [
    [
      { text: "Claim", callback_data: `claim:${ticket.ref}` },
      { text: "Resolve", callback_data: `resolve:${ticket.ref}` },
      { text: "Escalate", callback_data: `escalate:${ticket.ref}` },
    ],
    [{ text: "Open support desk", url: `${origin}/ds-support` }],
  ];
}

/**
 * Notify linked agents about a new ticket / customer reply.
 * Assigned agent first when linked; otherwise every linked active
 * agent. Each sent message is mapped to the ticket so replying to
 * it in Telegram posts onto the ticket. Never throws.
 */
export async function notifyTelegramTicket(input: {
  ticket: SupportTicket;
  kind: "new" | "customer-reply";
  preview: string;
  origin?: string;
}): Promise<void> {
  try {
    if (!telegramConfigured() && isSupabaseConfigured()) return; // demo captures instead
    const agents = await listTelegramLinkedAgents();
    if (!agents.length) return;
    const assigned = input.ticket.assignedAgentId
      ? agents.filter((a) => a.id === input.ticket.assignedAgentId)
      : [];
    const targets = assigned.length ? assigned : agents;
    const origin = siteOrigin(input.origin);
    const heading =
      input.kind === "new"
        ? `New support ticket ${input.ticket.ref}`
        : `Customer replied on ${input.ticket.ref}`;
    const text = [
      `${SITE_NAME} support`,
      heading,
      `Customer: ${input.ticket.customerName}`,
      `Subject: ${input.ticket.subject}`,
      ...(input.ticket.orderRef
        ? [`Order/service ref: ${input.ticket.orderRef}`]
        : []),
      "",
      input.preview.trim().slice(0, 600),
      "",
      "Reply to this message in Telegram and your reply goes straight to the customer ticket.",
    ].join("\n");
    for (const agent of targets) {
      if (!agent.telegramChatId) continue;
      const sent = await sendTelegramMessage({
        chatId: agent.telegramChatId,
        text,
        buttons: ticketButtons(input.ticket, origin),
      });
      if (sent.ok && sent.messageId)
        await recordTelegramMessage({
          chatId: agent.telegramChatId,
          messageId: sent.messageId,
          ticketRef: input.ticket.ref,
          agentId: agent.id,
        });
    }
  } catch (e) {
    console.error(
      "[telegram] notify failed:",
      e instanceof Error ? e.message : e
    );
  }
}
