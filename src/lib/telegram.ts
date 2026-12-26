import { cleanEnv, isSupabaseConfigured } from "./supabase";
import { toHex } from "./crypto-util";
import {
  assignTicket,
  chooseFairAgent,
  claimAdminSosNotification,
  escalateTicket,
  listAgentRecords,
  listTelegramLinkedAgents,
  logSupportAudit,
  recordTelegramMessage,
  ticketsAwaitingEscalation,
  updateSupportTicket,
  type AgentRecord,
  type SupportTicket,
} from "./support";
import { sendAdminAlertEmail } from "./notify";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { allowDemoMode } from "./demo-guard";
import { SITE_NAME } from "./data";

/** Mock capture only where demo is allowed (never production
 *  unless ALLOW_DEMO_MODE=true) — a stray TELEGRAM_MOCK flag on
 *  the live site must not silently swallow agent notifications. */
export const telegramMockMode = () =>
  allowDemoMode() && cleanEnv(process.env.TELEGRAM_MOCK) === "true";

/**
 * Telegram support bot — one bot, many self-linked agents.
 *
 * Env (host only, never in code/chat) — ONE secret is enough:
 *  - TELEGRAM_BOT_TOKEN      REQUIRED secret, from @BotFather.
 *    The only value the owner ever has to add in Cloudflare.
 *  - TELEGRAM_BOT_USERNAME   optional override; defaults to the
 *    store's public bot username below (safe to keep in code).
 *  - TELEGRAM_WEBHOOK_SECRET optional override; when unset the
 *    webhook secret is derived server-side from the bot token
 *    (see telegramWebhookSecret), so nobody has to invent, save
 *    or paste a second secret. Admin taps "Connect Telegram bot"
 *    in /ds-control once and the server registers the webhook
 *    with Telegram itself — no manual setWebhook URL.
 *
 * Graceful off: with no token the desk shows "not set up yet",
 * notifications are skipped, and the webhook answers 503.
 * The "/" command menu (setMyCommands) + bot descriptions are
 * (re)registered on admin Connect and on bot interaction, so
 * typing "/" in Telegram lists every agent command.
 * Ticket creation/replies NEVER block on Telegram.
 *
 * Messages carry ticket ref/customer/subject/preview only — never
 * delivery credentials, tokens, PINs, wallet or revenue data.
 * The bot token and the (derived or env) webhook secret must
 * never appear in any API response, log line or UI.
 */

/** Public bot username (not a secret) — env can still override. */
export const DEFAULT_TELEGRAM_BOT_USERNAME = "digitsocialzsupport_bot";

export const telegramBotToken = () => cleanEnv(process.env.TELEGRAM_BOT_TOKEN);
export const telegramBotUsername = () =>
  cleanEnv(process.env.TELEGRAM_BOT_USERNAME).replace(/^@/, "") ||
  DEFAULT_TELEGRAM_BOT_USERNAME;

/**
 * Webhook secret Telegram echoes in the
 * X-Telegram-Bot-Api-Secret-Token header. Env override wins;
 * otherwise derive deterministically from the bot token:
 * SHA-256 hex of "digit-socialz-telegram-webhook:" + token.
 * Anyone who could compute this already holds the bot token
 * (full bot control), so derivation adds no new exposure, and
 * rotating the token rotates the secret automatically — just
 * tap "Connect Telegram bot" again. Web Crypto digest is async
 * on Workers, hence the Promise; callers must await it.
 * Returns "" when no token is set (Telegram off).
 */
export async function telegramWebhookSecret(): Promise<string> {
  const override = cleanEnv(process.env.TELEGRAM_WEBHOOK_SECRET);
  if (override) return override;
  const token = telegramBotToken();
  if (!token) return "";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`digit-socialz-telegram-webhook:${token}`)
  );
  return toHex(digest);
}

/** Token alone = configured (username defaults, secret derives). */
export const telegramConfigured = () => Boolean(telegramBotToken());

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

/**
 * Commands shown when an agent types "/" in Telegram.
 * Registered with Telegram via setMyCommands (see
 * registerTelegramBotProfile). Every command listed here has a
 * handler in /api/telegram/webhook — keep the two in sync.
 * Claim/Resolve/Escalate also remain inline buttons under each
 * ticket notification; the commands are the typed equivalents
 * (escalate stays button-only so it cannot fire by accident).
 */
export const TELEGRAM_BOT_COMMANDS = [
  { command: "start", description: "Support home / link check" },
  { command: "dashboard", description: "My work: needs reply, tickets, status" },
  { command: "tickets", description: "My open assigned tickets" },
  { command: "needs", description: "Tickets needing an agent reply" },
  { command: "unassigned", description: "Unassigned tickets to claim" },
  { command: "reply", description: "Pick a ticket and reply" },
  { command: "lookup", description: "Order / data / airtime lookup (read-only)" },
  { command: "history", description: "Customer recent orders, data/airtime and wallet" },
  { command: "claim", description: "Claim a ticket: /claim TKT-XXXXXX" },
  { command: "close", description: "Close your active ticket (asks to confirm)" },
  { command: "resolve", description: "Resolve a ticket: /resolve TKT-XXXXXX" },
  { command: "reopen", description: "Reopen a ticket: /reopen TKT-XXXXXX" },
  { command: "online", description: "Go online and receive new tickets" },
  { command: "offline", description: "Go offline and pause new tickets" },
  { command: "status", description: "Check your availability and Support ID" },
  { command: "desk", description: "Open the support desk" },
  { command: "help", description: "Show how to use this bot" },
] as const;

export const TELEGRAM_BOT_DESCRIPTION =
  "Hi 👋 How can we help you?";
export const TELEGRAM_BOT_SHORT_DESCRIPTION =
  "Digit Socialz support — chat with us here.";

/** Default (customer) command menu. Agent commands are scoped
 *  per-chat for linked agents only (setMyCommands scope=chat),
 *  so customers never see agent commands. */
export const TELEGRAM_CUSTOMER_COMMANDS = [
  { command: "start", description: "Chat with support" },
  { command: "new", description: "New ticket" },
  { command: "myticket", description: "My ticket" },
  { command: "close", description: "Close ticket" },
] as const;

/** Persistent reply keyboard shown under the message box.
 * Tapping a button sends its label as a message; the webhook
 * maps those labels to /tickets, /online, /offline and /help. */
export const TELEGRAM_REPLY_KEYBOARD = [
  [{ text: "🏠 Dashboard" }, { text: "🎫 My tickets" }],
  [{ text: "🔔 Needs reply" }, { text: "📥 Unassigned" }],
  [{ text: "🔎 Lookup" }, { text: "⚙️ Settings" }],
  [{ text: "🟢 Online" }, { text: "🔴 Offline" }],
] as const;

async function callTelegramBotApiResult(
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; description?: string }> {
  const token = telegramBotToken();
  if (!token) return { ok: false, description: "not configured" };
  if (telegramMockMode()) {
    telegramOutbox.push({ [method]: payload });
    console.info(`[telegram mock] ${method}`, JSON.stringify(payload));
    return { ok: true };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || data?.ok !== true) {
      console.error(`[telegram] ${method} failed`, res.status, String(data?.description || "").slice(0, 160));
      return { ok: false, description: String(data?.description || res.status) };
    }
    return { ok: true };
  } catch (e) {
    console.error(
      `[telegram] ${method} error:`,
      e instanceof Error ? e.name : "unknown"
    );
    return { ok: false, description: e instanceof Error ? e.name : "unknown" };
  }
}

async function callTelegramBotApi(
  method: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  return (await callTelegramBotApiResult(method, payload)).ok;
}

let botProfileRegisteredAt = 0;
let botProfileRegistration: Promise<boolean> | null = null;

/**
 * Register the "/" command menu + bot descriptions with
 * Telegram. Idempotent and throttled per isolate (at most once
 * an hour unless forced), so it is safe to call on admin
 * Connect, on agent linking and on any bot interaction — the
 * first such trigger after a deploy publishes the menu.
 * Never throws; with no token it is a graceful no-op.
 */
export async function registerTelegramBotProfile(
  force = false
): Promise<boolean> {
  if (!telegramConfigured()) return false;
  const now = Date.now();
  if (!force && now - botProfileRegisteredAt < 60 * 60_000) return true;
  if (botProfileRegistration) return botProfileRegistration;
  botProfileRegistration = (async () => {
    const results = await Promise.all([
      callTelegramBotApi("setMyCommands", {
        commands: TELEGRAM_CUSTOMER_COMMANDS.map((c) => ({ ...c })),
      }),
      callTelegramBotApi("setMyDescription", {
        description: TELEGRAM_BOT_DESCRIPTION,
      }),
      callTelegramBotApi("setMyShortDescription", {
        short_description: TELEGRAM_BOT_SHORT_DESCRIPTION,
      }),
    ]);
    const ok = results.every(Boolean);
    if (ok) botProfileRegisteredAt = Date.now();
    return ok;
  })();
  try {
    return await botProfileRegistration;
  } finally {
    botProfileRegistration = null;
  }
}

/** Scope the full agent command menu to one linked agent chat. */
const agentCommandsScoped = new Set<string>();
export async function registerAgentCommandsForChat(chatId: string): Promise<boolean> {
  if (!telegramConfigured() || agentCommandsScoped.has(chatId)) return false;
  agentCommandsScoped.add(chatId);
  return callTelegramBotApi("setMyCommands", {
    commands: TELEGRAM_BOT_COMMANDS.map((c) => ({ ...c })),
    scope: { type: "chat", chat_id: Number(chatId) || chatId },
  });
}

/** Central relay: agent/admin reply -> customer Telegram.
 *  Plain message only, like a human chat. No-op for web tickets. */
export async function notifyCustomerTelegramReply(
  ticket: SupportTicket, body: string, kind: "reply" | "resolved" = "reply"
): Promise<boolean> {
  if (!ticket.customerTelegramChatId || !body.trim()) return false;
  void kind;
  const sent = await sendTelegramMessage({
    chatId: ticket.customerTelegramChatId,
    text: body.trim().slice(0, 3500),
    buttons: [],
  }).catch(() => ({ ok: false }));
  return sent.ok;
}

/** Typing indicator only — no confirmation message spam. */
export async function sendTelegramTyping(chatId: string): Promise<boolean> {
  return callTelegramBotApi("sendChatAction", { chat_id: chatId, action: "typing" });
}

/** Relay a customer photo (file_id) to an agent chat. */
export async function sendTelegramPhoto(input: { chatId: string; fileId: string; caption?: string }): Promise<boolean> {
  return callTelegramBotApi("sendPhoto", {
    chat_id: input.chatId, photo: input.fileId,
    ...(input.caption ? { caption: input.caption.slice(0, 1000) } : {}),
  });
}

/* ---------------- all-media relay (both ways) ----------------
 * Root cause of the lost customer photo: relay only targeted
 * the ASSIGNED agent and silently returned when that agent was
 * unassigned/offline/unlinked, with no caption and errors
 * swallowed. Media now relays to the assigned linked agent, or
 * to ALL linked agents as fallback, with ticket context, a
 * copyMessage fallback, and a human error to the sender when
 * delivery truly fails. */
export type TelegramMediaKind =
  | "photo" | "video" | "voice" | "audio" | "document"
  | "animation" | "sticker" | "video_note";

export interface TelegramMedia {
  kind: TelegramMediaKind;
  fileId: string;
  caption?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  mediaGroupId?: string;
  /** Source chat/message for copyMessage fallback. */
  fromChatId?: string;
  messageId?: number;
}

export const TELEGRAM_MEDIA_LABEL: Record<TelegramMediaKind, string> = {
  photo: "photo", video: "video", voice: "voice note",
  audio: "audio", document: "document", animation: "GIF",
  sticker: "sticker", video_note: "video note",
};

export function telegramMediaLabel(media: TelegramMedia, who: string): string {
  const name = media.fileName ? ` (${media.fileName.slice(0, 80)})` : "";
  return `[${who} sent a ${TELEGRAM_MEDIA_LABEL[media.kind]}${name} on Telegram]`;
}

/** Extract any media from a Telegram message (albums arrive as
 *  one message per item, each handled separately). */
export function extractTelegramMedia(msg: any): TelegramMedia | null {
  if (!msg) return null;
  const caption = String(msg.caption || "").trim() || undefined;
  const base = {
    caption,
    mediaGroupId: msg.media_group_id ? String(msg.media_group_id) : undefined,
    fromChatId: msg.chat?.id ? String(msg.chat.id) : undefined,
    messageId: Number(msg.message_id) || undefined,
  };
  const pick = (kind: TelegramMediaKind, f: any): TelegramMedia | null =>
    f?.file_id
      ? {
          ...base, kind, fileId: String(f.file_id),
          fileName: f.file_name ? String(f.file_name) : undefined,
          mimeType: f.mime_type ? String(f.mime_type) : undefined,
          fileSize: Number(f.file_size) || undefined,
        }
      : null;
  if (Array.isArray(msg.photo) && msg.photo.length)
    return pick("photo", msg.photo[msg.photo.length - 1]);
  return (
    pick("animation", msg.animation) ||
    pick("video", msg.video) ||
    pick("video_note", msg.video_note) ||
    pick("voice", msg.voice) ||
    pick("audio", msg.audio) ||
    pick("document", msg.document) ||
    pick("sticker", msg.sticker)
  );
}

const MEDIA_SEND: Record<TelegramMediaKind, { method: string; field: string; caption: boolean }> = {
  photo: { method: "sendPhoto", field: "photo", caption: true },
  video: { method: "sendVideo", field: "video", caption: true },
  voice: { method: "sendVoice", field: "voice", caption: true },
  audio: { method: "sendAudio", field: "audio", caption: true },
  document: { method: "sendDocument", field: "document", caption: true },
  animation: { method: "sendAnimation", field: "animation", caption: true },
  sticker: { method: "sendSticker", field: "sticker", caption: false },
  video_note: { method: "sendVideoNote", field: "video_note", caption: false },
};

/** Telegram bot send limits by file_id (photo 10MB, rest 50MB). */
export function telegramMediaTooLarge(media: TelegramMedia): boolean {
  if (!media.fileSize) return false;
  const limit = media.kind === "photo" ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
  return media.fileSize > limit;
}

/** Send media by file_id; fall back to copyMessage (preserves
 *  the exact media) when the typed send is rejected. */
export async function sendTelegramMedia(input: {
  chatId: string; media: TelegramMedia; caption?: string;
}): Promise<{ ok: boolean; description?: string }> {
  const { media } = input;
  if (telegramMediaTooLarge(media))
    return { ok: false, description: "file too large" };
  const spec = MEDIA_SEND[media.kind];
  const caption = (input.caption ?? media.caption ?? "").trim();
  const payload: Record<string, unknown> = {
    chat_id: input.chatId,
    [spec.field]: media.fileId,
    ...(spec.caption && caption ? { caption: caption.slice(0, 1000) } : {}),
  };
  const sent = await callTelegramBotApiResult(spec.method, payload);
  if (sent.ok) return sent;
  if (media.fromChatId && media.messageId) {
    const copied = await callTelegramBotApiResult("copyMessage", {
      chat_id: input.chatId,
      from_chat_id: media.fromChatId,
      message_id: media.messageId,
      ...(spec.caption && caption ? { caption: caption.slice(0, 1000) } : {}),
    });
    if (copied.ok) return copied;
    return { ok: false, description: copied.description || sent.description };
  }
  return sent;
}

/** Agent/admin media reply -> customer Telegram, plain like a
 *  human chat: caption only, no header/footer/buttons. */
export async function notifyCustomerTelegramMedia(
  ticket: SupportTicket, media: TelegramMedia
): Promise<boolean> {
  if (!ticket.customerTelegramChatId) return false;
  const sent = await sendTelegramMedia({
    chatId: ticket.customerTelegramChatId, media,
    caption: media.caption || "",
  }).catch(() => ({ ok: false }));
  return sent.ok;
}

/** Album dedupe: one notification card per album per agent
 *  chat (media items themselves still all relay). In-memory
 *  per isolate with a short TTL — albums arrive together. */
const albumCardSeen = new Map<string, number>();
function albumCardAlreadySent(key: string): boolean {
  const now = Date.now();
  for (const [k, at] of albumCardSeen)
    if (now - at > 10 * 60_000) albumCardSeen.delete(k);
  if (albumCardSeen.has(key)) return true;
  albumCardSeen.set(key, now);
  return false;
}

/** Customer media -> assigned linked agent, else ALL linked
 *  agents (never silently dropped). The media is followed by
 *  a notification card (ticket ref, customer, media type /
 *  caption, Open/Reply buttons) to the SAME targets, so
 *  media alerts agents exactly like a text message does —
 *  even when the media send itself fails. Albums get one
 *  card per agent. */
export async function relayCustomerMediaToAgents(input: {
  ticket: SupportTicket; media: TelegramMedia; origin?: string;
}): Promise<boolean> {
  const { ticket, media } = input;
  const linked = await listTelegramLinkedAgents().catch(() => []);
  const assigned = linked.find((a) => a.id === ticket.assignedAgentId);
  const targets = assigned ? [assigned] : linked;
  if (!targets.length) return false;
  const label = TELEGRAM_MEDIA_LABEL[media.kind];
  const context =
    `🎫 ${ticket.ref} · ${ticket.customerName} sent a ${label}` +
    (media.caption ? `\n\n${media.caption.slice(0, 700)}` : "");
  const card = [
    `🟠 ${SITE_NAME} Support`,
    `📎 Customer sent a ${label} on ${ticket.ref}`,
    "────────────",
    "",
    `🎫 Ticket: ${ticket.ref}`,
    `👤 Customer: ${ticket.customerName}`,
    `Media: ${label}${media.fileName ? ` (${media.fileName.slice(0, 80)})` : ""}`,
    ...(media.caption ? ["", `“${media.caption.slice(0, 600)}”`] : []),
    "",
    "Tap Open ticket for the full thread, Reply to answer — or just type here.",
  ].join("\n");
  // Media + notification card in parallel, all agents at once:
  // the card must land within seconds, never queued behind media.
  const results = await Promise.all(targets.filter(a=>a.telegramChatId).map(async agent => {
    const dedupeKey = media.mediaGroupId
      ? `${media.mediaGroupId}:${agent.telegramChatId}` : "";
    const skipCard = Boolean(dedupeKey && albumCardAlreadySent(dedupeKey));
    const [sent, cardSent] = await Promise.all([
      sendTelegramMedia({ chatId: agent.telegramChatId!, media, caption: context })
        .catch(() => ({ ok: false })),
      skipCard ? Promise.resolve({ ok: false, messageId: undefined })
        : sendTelegramMessage({
            chatId: agent.telegramChatId!, text: card,
            buttons: ticketButtons(ticket, siteOrigin(input.origin)),
          }).catch(() => ({ ok: false, messageId: undefined })),
    ]);
    if (cardSent.ok && cardSent.messageId)
      void recordTelegramMessage({
        chatId: agent.telegramChatId!, messageId: cardSent.messageId,
        ticketRef: ticket.ref, agentId: agent.id,
      }).catch(() => {});
    return sent.ok;
  }));
  return results.some(Boolean);
}

/**
 * Register the webhook with Telegram (admin "Connect Telegram
 * bot" button). Origin: NEXT_PUBLIC_SITE_URL when set, else the
 * live store domain — so the owner's whole setup is: add the
 * TELEGRAM_BOT_TOKEN secret in Cloudflare, then tap Connect.
 * Also verifies via getMe that the token really belongs to the
 * expected bot username, so agent deep links cannot silently
 * point at a different bot. Returns status only — the token and
 * webhook secret never leave this function.
 */
export async function connectTelegramWebhook(): Promise<{
  ok: boolean;
  status: number;
  error?: string;
}> {
  const token = telegramBotToken();
  if (!token)
    return {
      ok: false,
      status: 503,
      error:
        "Telegram bot token is not saved yet. Add the TELEGRAM_BOT_TOKEN secret in Cloudflare, wait for the deploy, then tap Connect again.",
    };
  let origin: string;
  try {
    origin = new URL(
      cleanEnv(process.env.NEXT_PUBLIC_SITE_URL) ||
        "https://digitsocialz.com.ng"
    ).origin;
  } catch {
    return {
      ok: false,
      status: 500,
      error: "Site URL is not valid, so the Telegram webhook address cannot be built.",
    };
  }
  if (!origin.startsWith("https://"))
    return {
      ok: false,
      status: 500,
      error: "Site URL must start with https:// for Telegram to accept the webhook.",
    };
  const webhookUrl = `${origin}/api/telegram/webhook`;
  const secretToken = await telegramWebhookSecret();
  if (telegramMockMode()) {
    // Demo/local mock: capture the target only, never the secret.
    telegramOutbox.push({ setWebhook: { url: webhookUrl } });
    await registerTelegramBotProfile(true);
    return { ok: true, status: 200 };
  }
  try {
    const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    const me = (await meRes.json().catch(() => ({}))) as any;
    if (!meRes.ok || me?.ok !== true) {
      console.error("[telegram] getMe failed", meRes.status);
      return {
        ok: false,
        status: 502,
        error:
          meRes.status === 401
            ? "Telegram rejected the bot token. Check the TELEGRAM_BOT_TOKEN secret in Cloudflare matches the token from @BotFather exactly, then tap Connect again."
            : "Telegram could not be reached to check the bot. Wait a minute and tap Connect again.",
      };
    }
    const actualUsername = String(me.result?.username || "");
    if (
      actualUsername &&
      actualUsername.toLowerCase() !== telegramBotUsername().toLowerCase()
    )
      return {
        ok: false,
        status: 409,
        error: `That token belongs to @${actualUsername}, not @${telegramBotUsername()}. Save the token for @${telegramBotUsername()} in Cloudflare, then tap Connect again.`,
      };
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ["message", "callback_query"],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || data?.ok !== true) {
      console.error("[telegram] setWebhook failed", res.status);
      return {
        ok: false,
        status: 502,
        error:
          "Telegram did not accept the webhook. Wait a minute and tap Connect again.",
      };
    }
    // Publish the "/" command menu + descriptions too. A
    // profile failure must not undo a working webhook, so the
    // result is logged inside and Connect still succeeds; the
    // next bot interaction retries registration.
    await registerTelegramBotProfile(true);
    return { ok: true, status: 200 };
  } catch (e) {
    console.error(
      "[telegram] connect error:",
      e instanceof Error ? e.name : "unknown"
    );
    return {
      ok: false,
      status: 502,
      error: "Telegram could not be reached. Wait a minute and tap Connect again.",
    };
  }
}

export async function sendTelegramMessage(input: {
  chatId: string;
  text: string;
  buttons?: TelegramButton[][];
  replyToMessageId?: number;
  /** Opens Telegram's reply box pre-targeted to this message. */
  forceReplyPlaceholder?: string;
  /** Show the persistent My tickets/Help/Online/Offline keyboard. */
  persistentKeyboard?: boolean;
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
      : input.forceReplyPlaceholder
        ? {
            reply_markup: {
              force_reply: true,
              selective: true,
              input_field_placeholder: input.forceReplyPlaceholder.slice(0, 64),
            },
          }
        : input.persistentKeyboard
          ? {
              reply_markup: {
                keyboard: TELEGRAM_REPLY_KEYBOARD.map((row) =>
                  row.map((b) => ({ ...b }))
                ),
                resize_keyboard: true,
                is_persistent: true,
                input_field_placeholder: "Tap a button or type your reply…",
              },
            }
          : {}),
  };
  if (!token && !allowDemoMode()) return { ok: false };
  if (!token || telegramMockMode()) {
    // Demo/local mock: capture instead of sending (no real bot).
    const messageId = telegramOutbox.length + 1000;
    telegramOutbox.push({ ...payload, message_id: messageId });
    if (telegramMockMode())
      console.info("[telegram mock] sendMessage", JSON.stringify(payload));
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
  if (!token || telegramMockMode()) {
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

/** Inline buttons under every ticket notification. Reply opens
 * a force-reply prompt targeted at this exact ticket. */
export function ticketButtons(ticket: SupportTicket, origin: string): TelegramButton[][] {
  return [
    [
      { text: "🎫 Open ticket", callback_data: `open:${ticket.ref}` },
      { text: "💬 Reply", callback_data: `reply:${ticket.ref}` },
    ],
    [
      { text: "🧾 History", callback_data: `history:${ticket.ref}` },
      { text: "🙋 Claim", callback_data: `claim:${ticket.ref}` },
    ],
    [
      { text: "🆘 Escalate", callback_data: `escalate:${ticket.ref}` },
      { text: "✅ Close", callback_data: `close:${ticket.ref}` },
    ],
    [{ text: "🌐 Support desk", url: `${origin}/ds-support` }],
  ];
}

async function sendTicketToAgents(input:{
  ticket:SupportTicket; targets:AgentRecord[]; heading:string; preview:string; origin?:string; note?:string;
}) {
  const origin=siteOrigin(input.origin);
  const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(input.ticket.lastMessageAt||input.ticket.createdAt));
  const text=[
    `🟠 ${SITE_NAME} Support`,
    input.heading,
    "────────────",
    "",
    `🎫 Ticket: ${input.ticket.ref}`,
    `👤 Customer: ${input.ticket.customerName}`,
    `Subject: ${input.ticket.subject}`,
    ...(input.ticket.orderRef?[`Order/service: ${input.ticket.orderRef}`]:[]),
    `Assigned: ${input.ticket.assignedAgentId ?? "Unassigned"} · ${time}`,
    "",
    `“${input.preview.trim().slice(0,600)}”`,
    "",
    input.note || "Tap Open ticket for the full thread, Reply to answer — or just type here.",
  ].join("\n");
  // Parallel to every agent; recording must never delay the card.
  await Promise.all(input.targets.filter(a=>a.telegramChatId).map(async agent=>{
    const sent=await sendTelegramMessage({chatId:agent.telegramChatId!,text,buttons:ticketButtons(input.ticket,origin)});
    if(sent.ok&&sent.messageId) void recordTelegramMessage({chatId:agent.telegramChatId!,messageId:sent.messageId,ticketRef:input.ticket.ref,agentId:agent.id}).catch(()=>{});
  }));
}
async function adminFallback(ticket:SupportTicket,reason:string){
  // Dedupe: once per ticket+reason, 60-min cooldown, stops on
  // claim/agent-reply/close (see claimAdminSosNotification).
  // Customer messages/media re-entering routing must not re-SOS.
  if(!(await claimAdminSosNotification(ticket,reason))) return;
  void notifyAdminTelegramAlert({ title: `🆘 Support ticket ${ticket.ref} needs an agent`,
    lines: [`Customer: ${ticket.customerName}`, `Subject: ${ticket.subject}`, `Reason: ${reason}`],
    buttons: [[{ text: "Support", callback_data: "view:support" }]] });
  void sendAdminAlertEmail(`${SITE_NAME} support ticket ${ticket.ref} needs an agent`,[
    `Ticket ${ticket.ref} could not be auto-assigned (${reason}).`,
    `Customer: ${ticket.customerName} <${ticket.customerEmail}>`,`Subject: ${ticket.subject}`,"",
    "Open admin Support to assign it. It remains visible in the support desk Needs reply inbox.",
  ].join("\n")).catch(()=>{});
}

/**
 * Fair routing + notification.
 * New: least-busy online linked agent (then recent/total assigned,
 * oldest last-assigned), notify ONLY them. None online/linked:
 * leave unassigned, notify all linked (even offline, as fallback
 * visibility) + admin alert.
 * Customer reply: assigned online agent only. Assigned offline /
 * deactivated / unlinked: fair-reassign to another online linked
 * agent and notify them; if none, keep assignment, notify all
 * linked + admin.
 * Never throws; ticket creation/replies never block on Telegram.
 */
export async function notifyTelegramTicket(input:{
  ticket:SupportTicket; kind:"new"|"customer-reply"; preview:string; origin?:string; suppressCard?:boolean;
}):Promise<SupportTicket>{
  let ticket=input.ticket;
  try{
    void sweepSupportEscalations(input.origin).catch(()=>{});
    const linked=await listTelegramLinkedAgents();
    if(input.kind==="new" && !ticket.assignedAgentId){
      const chosen=await chooseFairAgent();
      if(chosen){
        ticket=await assignTicket(ticket.ref,chosen.id);
        void logSupportAudit("system","ticket_auto_assign",ticket.ref,`${chosen.id} fair least-busy`).catch(()=>{});
        if(!input.suppressCard&&(telegramConfigured()||!isSupabaseConfigured()))
          await sendTicketToAgents({ticket,targets:[chosen],heading:`New support ticket ${ticket.ref} — assigned to you`,preview:input.preview,origin:input.origin});
        return ticket;
      }
      void adminFallback(ticket,"no online linked agent").catch(()=>{}); // never delay agent card
      if(!input.suppressCard&&linked.length&&(telegramConfigured()||!isSupabaseConfigured()))
        await sendTicketToAgents({ticket,targets:linked,heading:`New support ticket ${ticket.ref} — no agent online`,preview:input.preview,origin:input.origin,note:"No online agent was available. Tap Reply to answer, or Claim to take it."});
      return ticket;
    }
    // customer reply (or pre-assigned new)
    const agents=await listAgentRecords();
    const assigned=agents.find(a=>a.id===ticket.assignedAgentId);
    if(assigned?.active&&assigned.online&&assigned.telegramChatId){
      if(!input.suppressCard&&(telegramConfigured()||!isSupabaseConfigured()))
        await sendTicketToAgents({ticket,targets:[assigned],heading:`Customer replied on ${ticket.ref}`,preview:input.preview,origin:input.origin});
      return ticket;
    }
    const chosen=await chooseFairAgent({excludeAgentId:ticket.assignedAgentId});
    if(chosen){
      const previous=ticket.assignedAgentId;
      ticket=await assignTicket(ticket.ref,chosen.id);
      void logSupportAudit("system","ticket_reassign",ticket.ref,`${previous??"unassigned"} -> ${chosen.id} assigned agent offline/unavailable`).catch(()=>{});
      if(!input.suppressCard&&(telegramConfigured()||!isSupabaseConfigured()))
        await sendTicketToAgents({ticket,targets:[chosen],heading:`Customer replied on ${ticket.ref} — reassigned to you`,preview:input.preview,origin:input.origin,note:"Reassigned to you (previous agent offline). Tap Reply and type."});
      return ticket;
    }
    void adminFallback(ticket,"assigned agent offline and no online linked replacement").catch(()=>{}); // dedupe DB check must not delay agent card
    if(!input.suppressCard&&linked.length&&(telegramConfigured()||!isSupabaseConfigured()))
      await sendTicketToAgents({ticket,targets:linked,heading:`Customer replied on ${ticket.ref} — needs an online agent`,preview:input.preview,origin:input.origin,note:"Tap Reply to answer, or Claim to take it."});
    return ticket;
  }catch(e){
    console.error("[telegram] routing/notify failed:",e instanceof Error?e.message:e);
    return ticket;
  }
}

let lastSweepAt=0;
/**
 * 15-minute no-agent-reply escalation. No cron dependency:
 * opportunistic sweep on new tickets/customer replies, desk loads
 * and Telegram activity (throttled per isolate). Reassigns away
 * from the ignoring agent to the fairest other online linked
 * agent when possible, marks escalated, notifies ALL online
 * linked agents + admin, audits. A ticket escalates once per
 * customer message; a new customer reply resets the clock.
 */
export async function sweepSupportEscalations(origin?:string,force=false):Promise<number>{
  const now=Date.now();
  if(!force && now-lastSweepAt<15_000) return 0;
  lastSweepAt=now;
  let count=0;
  try{
    const stale=await ticketsAwaitingEscalation(now);
    for(const staleTicket of stale){
      let ticket=await escalateTicket(staleTicket.ref);
      const previous=ticket.assignedAgentId;
      const chosen=await chooseFairAgent({excludeAgentId:previous});
      if(chosen){
        ticket=await assignTicket(ticket.ref,chosen.id);
        await logSupportAudit("system","ticket_escalation_reassign",ticket.ref,`${previous??"unassigned"} -> ${chosen.id} no agent reply in 15 minutes`);
      }
      const notifiedAt=new Date().toISOString();
      ticket=await updateSupportTicket(ticket.ref,{escalation_notified_at:notifiedAt},{escalationNotifiedAt:notifiedAt}).catch(()=>ticket);
      await logSupportAudit("system","ticket_escalated_no_reply",ticket.ref,previous?`previous ${previous}`:"unassigned");
      const online=(await listTelegramLinkedAgents()).filter(a=>a.online);
      const targets=online.length?online:await listTelegramLinkedAgents();
      if(targets.length&&(telegramConfigured()||!isSupabaseConfigured()))
        await sendTicketToAgents({ticket,targets,heading:`ESCALATED — no agent reply in 15 minutes: ${ticket.ref}`,preview:ticket.subject,origin,note:chosen?`Reassigned to ${chosen.id} — tap Reply and type. Others: Claim only if ${chosen.id} cannot take it.`:"Tap Reply to answer, or Claim to take it."});
      if(await claimAdminSosNotification(ticket,"escalated_no_reply")){
        void notifyAdminTelegramAlert({ title: `🆘 Support escalated: ${ticket.ref}`,
          lines: [`Customer: ${ticket.customerName}`, `Subject: ${ticket.subject}`,
            `Previous agent: ${previous??"unassigned"}`, `Now assigned: ${ticket.assignedAgentId??"unassigned"}`,
            "No agent reply within 15 minutes."],
          buttons: [[{ text: "Support", callback_data: "view:support" }]] });
        void sendAdminAlertEmail(`${SITE_NAME} support escalation ${ticket.ref}`,[
          `Ticket ${ticket.ref} had no agent reply within 15 minutes and was escalated.`,
          `Previous agent: ${previous??"unassigned"}`,`Now assigned: ${ticket.assignedAgentId??"unassigned"}`,
          `Customer: ${ticket.customerName} <${ticket.customerEmail}>`,`Subject: ${ticket.subject}`,
        ].join("\n")).catch(()=>{});
      }
      count++;
    }
  }catch(e){console.error("[support] escalation sweep failed:",e instanceof Error?e.message:e);}
  return count;
}
