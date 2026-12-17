import { cleanEnv, isSupabaseConfigured } from "./supabase";
import { toHex } from "./crypto-util";
import {
  assignTicket,
  chooseFairAgent,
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
import { SITE_NAME } from "./data";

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
  if (cleanEnv(process.env.TELEGRAM_MOCK) === "true") {
    // Demo/local mock: capture the target only, never the secret.
    telegramOutbox.push({ setWebhook: { url: webhookUrl } });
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

async function sendTicketToAgents(input:{
  ticket:SupportTicket; targets:AgentRecord[]; heading:string; preview:string; origin?:string; note?:string;
}) {
  const origin=siteOrigin(input.origin);
  const text=[
    `${SITE_NAME} support`,input.heading,
    `Customer: ${input.ticket.customerName}`,
    `Subject: ${input.ticket.subject}`,
    ...(input.ticket.orderRef?[`Order/service ref: ${input.ticket.orderRef}`]:[]),
    ...(input.ticket.assignedAgentId?[`Assigned: ${input.ticket.assignedAgentId}`]:["Unassigned — first to Claim owns it"]),
    "",input.preview.trim().slice(0,600),"",
    input.note || "Reply to this message in Telegram and your reply goes straight to the customer ticket.",
  ].join("\n");
  for(const agent of input.targets){
    if(!agent.telegramChatId) continue;
    const sent=await sendTelegramMessage({chatId:agent.telegramChatId,text,buttons:ticketButtons(input.ticket,origin)});
    if(sent.ok&&sent.messageId) await recordTelegramMessage({chatId:agent.telegramChatId,messageId:sent.messageId,ticketRef:input.ticket.ref,agentId:agent.id});
  }
}
async function adminFallback(ticket:SupportTicket,reason:string){
  await logSupportAudit("system","ticket_routing_fallback",ticket.ref,reason);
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
  ticket:SupportTicket; kind:"new"|"customer-reply"; preview:string; origin?:string;
}):Promise<SupportTicket>{
  let ticket=input.ticket;
  try{
    void sweepSupportEscalations(input.origin).catch(()=>{});
    const linked=await listTelegramLinkedAgents();
    if(input.kind==="new" && !ticket.assignedAgentId){
      const chosen=await chooseFairAgent();
      if(chosen){
        ticket=await assignTicket(ticket.ref,chosen.id);
        await logSupportAudit("system","ticket_auto_assign",ticket.ref,`${chosen.id} fair least-busy`);
        if(telegramConfigured()||!isSupabaseConfigured())
          await sendTicketToAgents({ticket,targets:[chosen],heading:`New support ticket ${ticket.ref} — assigned to you`,preview:input.preview,origin:input.origin});
        return ticket;
      }
      await adminFallback(ticket,"no online linked agent");
      if(linked.length&&(telegramConfigured()||!isSupabaseConfigured()))
        await sendTicketToAgents({ticket,targets:linked,heading:`New support ticket ${ticket.ref} — no agent online`,preview:input.preview,origin:input.origin,note:"No online agent was available. Tap Claim if you can take this ticket; replying to this message answers the customer."});
      return ticket;
    }
    // customer reply (or pre-assigned new)
    const agents=await listAgentRecords();
    const assigned=agents.find(a=>a.id===ticket.assignedAgentId);
    if(assigned?.active&&assigned.online&&assigned.telegramChatId){
      if(telegramConfigured()||!isSupabaseConfigured())
        await sendTicketToAgents({ticket,targets:[assigned],heading:`Customer replied on ${ticket.ref}`,preview:input.preview,origin:input.origin});
      return ticket;
    }
    const chosen=await chooseFairAgent({excludeAgentId:ticket.assignedAgentId});
    if(chosen){
      const previous=ticket.assignedAgentId;
      ticket=await assignTicket(ticket.ref,chosen.id);
      await logSupportAudit("system","ticket_reassign",ticket.ref,`${previous??"unassigned"} -> ${chosen.id} assigned agent offline/unavailable`);
      if(telegramConfigured()||!isSupabaseConfigured())
        await sendTicketToAgents({ticket,targets:[chosen],heading:`Customer replied on ${ticket.ref} — reassigned to you`,preview:input.preview,origin:input.origin,note:"The previous agent is offline/unavailable, so this ticket was fairly reassigned to you. Reply to this message to answer the customer."});
      return ticket;
    }
    await adminFallback(ticket,"assigned agent offline and no online linked replacement");
    if(linked.length&&(telegramConfigured()||!isSupabaseConfigured()))
      await sendTicketToAgents({ticket,targets:linked,heading:`Customer replied on ${ticket.ref} — needs an online agent`,preview:input.preview,origin:input.origin,note:"Tap Claim if you can take this ticket; replying to this message answers the customer."});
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
        await sendTicketToAgents({ticket,targets,heading:`ESCALATED — no agent reply in 15 minutes: ${ticket.ref}`,preview:ticket.subject,origin,note:chosen?`Reassigned to ${chosen.id}. ${chosen.id}: reply to this message to answer the customer. Others: tap Claim only if ${chosen.id} cannot take it.`:"No other online agent could take it. Tap Claim if you can; replying to this message answers the customer."});
      void sendAdminAlertEmail(`${SITE_NAME} support escalation ${ticket.ref}`,[
        `Ticket ${ticket.ref} had no agent reply within 15 minutes and was escalated.`,
        `Previous agent: ${previous??"unassigned"}`,`Now assigned: ${ticket.assignedAgentId??"unassigned"}`,
        `Customer: ${ticket.customerName} <${ticket.customerEmail}>`,`Subject: ${ticket.subject}`,
      ].join("\n")).catch(()=>{});
      count++;
    }
  }catch(e){console.error("[support] escalation sweep failed:",e instanceof Error?e.message:e);}
  return count;
}
