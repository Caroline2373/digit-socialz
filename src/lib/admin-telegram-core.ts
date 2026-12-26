import { cleanEnv, isSupabaseConfigured, sbInsertIgnore, sbSelect, sbUpdate, SupabaseError } from "./supabase";
import { randomHex, sha256Hex, timingSafeEqualStr } from "./crypto-util";
import { allowDemoMode } from "./demo-guard";

/**
 * Admin Telegram bot core — separate bot from support.
 * Env: ADMIN_TELEGRAM_BOT_TOKEN (secret), ADMIN_TELEGRAM_BOT_USERNAME
 * (plain, default digitsocialzadmin_bot), ADMIN_TELEGRAM_WEBHOOK_SECRET
 * (secret; derived from token if unset, like support bot).
 * This module imports no business modules, so payments/VTU/seller/
 * support code can fire alerts without circular imports. Alerts are
 * fail-open: they never block or fail a transaction.
 */
export const ADMIN_BOT_VERSION = 5;
export const DEFAULT_ADMIN_BOT_USERNAME = "digitsocialzadmin_bot";
export const adminBotToken = () => cleanEnv(process.env.ADMIN_TELEGRAM_BOT_TOKEN);
export const adminBotUsername = () =>
  cleanEnv(process.env.ADMIN_TELEGRAM_BOT_USERNAME).replace(/^@/, "") || DEFAULT_ADMIN_BOT_USERNAME;
export const adminTelegramConfigured = () => Boolean(adminBotToken());
export const adminTelegramMockMode = () =>
  allowDemoMode() && cleanEnv(process.env.ADMIN_TELEGRAM_MOCK) === "true";

export async function adminWebhookSecret(): Promise<string> {
  const override = cleanEnv(process.env.ADMIN_TELEGRAM_WEBHOOK_SECRET);
  if (override) return override;
  const token = adminBotToken();
  if (!token) return "";
  return sha256Hex(`digit-socialz-admin-telegram-webhook:${token}`);
}

export interface AdminTelegramState {
  chatId: string | null;
  username: string | null;
  linkedAt: string | null;
  alertsEnabled: boolean;
  linkCodeHash: string | null;
  linkCodeExpiresAt: string | null;
  pendingChatId: string | null;
  pendingUsername: string | null;
  pendingStep: string | null;
  pendingExpiresAt: string | null;
  pendingAttempts: number;
  pendingAction: Record<string, unknown> | null;
  pendingActionExpiresAt: string | null;
}

const emptyState = (): AdminTelegramState => ({
  chatId: null, username: null, linkedAt: null, alertsEnabled: true,
  linkCodeHash: null, linkCodeExpiresAt: null, pendingChatId: null,
  pendingUsername: null, pendingStep: null, pendingExpiresAt: null,
  pendingAttempts: 0, pendingAction: null, pendingActionExpiresAt: null,
});

const g = globalThis as any;
const demoState: AdminTelegramState = (g.__adminTelegramState ??= emptyState());
const demoUpdates: Set<number> = (g.__adminTelegramUpdates ??= new Set());
export const adminTelegramOutbox: any[] = (g.__adminTelegramOutbox ??= []);

export class AdminTelegramSetupError extends Error {}
const isSetupErr = (e: unknown) =>
  /admin_telegram|42P01|42703|42501|PGRST20[45]|permission denied|does not exist|schema cache/i
    .test(e instanceof Error ? e.message : String(e));

const mapState = (r: any): AdminTelegramState => ({
  chatId: r.chat_id ?? null, username: r.username ?? null,
  linkedAt: r.linked_at ?? null, alertsEnabled: r.alerts_enabled !== false,
  linkCodeHash: r.link_code_hash ?? null, linkCodeExpiresAt: r.link_code_expires_at ?? null,
  pendingChatId: r.pending_chat_id ?? null, pendingUsername: r.pending_username ?? null,
  pendingStep: r.pending_step ?? null, pendingExpiresAt: r.pending_expires_at ?? null,
  pendingAttempts: Number(r.pending_attempts ?? 0),
  pendingAction: r.pending_action && typeof r.pending_action === "object" ? r.pending_action : null,
  pendingActionExpiresAt: r.pending_action_expires_at ?? null,
});

export async function adminTelegramStatus(): Promise<{ ready: boolean | null; errorCode: string | null }> {
  if (!isSupabaseConfigured()) return { ready: null, errorCode: null };
  try {
    await sbSelect("admin_telegram_state", { select: "id,chat_id,alerts_enabled", limit: "1" });
    return { ready: true, errorCode: null };
  } catch (e) {
    const code = e instanceof SupabaseError ? (e.code ?? String(e.status ?? "")) : "";
    return { ready: false, errorCode: /^[A-Za-z0-9_]{1,12}$/.test(code) ? code : "unknown" };
  }
}

export async function getAdminTelegramState(): Promise<AdminTelegramState> {
  if (!isSupabaseConfigured()) return { ...demoState };
  try {
    let rows = await sbSelect("admin_telegram_state", { id: "eq.1", limit: "1" });
    if (!rows[0]) {
      await sbInsertIgnore("admin_telegram_state", [{ id: 1 }], "id");
      rows = await sbSelect("admin_telegram_state", { id: "eq.1", limit: "1" });
    }
    return rows[0] ? mapState(rows[0]) : emptyState();
  } catch (e) {
    if (isSetupErr(e)) throw new AdminTelegramSetupError("Admin Telegram is being set up. Run supabase/admin-telegram.sql once, then try again.");
    throw e;
  }
}

const COLS: Record<keyof AdminTelegramState, string> = {
  chatId: "chat_id", username: "username", linkedAt: "linked_at",
  alertsEnabled: "alerts_enabled", linkCodeHash: "link_code_hash",
  linkCodeExpiresAt: "link_code_expires_at", pendingChatId: "pending_chat_id",
  pendingUsername: "pending_username", pendingStep: "pending_step",
  pendingExpiresAt: "pending_expires_at", pendingAttempts: "pending_attempts",
  pendingAction: "pending_action", pendingActionExpiresAt: "pending_action_expires_at",
};

export async function patchAdminTelegramState(patch: Partial<AdminTelegramState>): Promise<AdminTelegramState> {
  if (!isSupabaseConfigured()) { Object.assign(demoState, patch); return { ...demoState }; }
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(patch)) row[COLS[k as keyof AdminTelegramState]] = v;
  try {
    await getAdminTelegramState();
    const rows = await sbUpdate("admin_telegram_state", { id: "eq.1" }, row);
    return rows[0] ? mapState(rows[0]) : getAdminTelegramState();
  } catch (e) {
    if (e instanceof AdminTelegramSetupError) throw e;
    if (isSetupErr(e)) throw new AdminTelegramSetupError("Admin Telegram is being set up. Run supabase/admin-telegram.sql once, then try again.");
    throw e;
  }
}

/** One-time link code for the admin dashboard. Only its hash is stored. */
export async function generateAdminLinkCode(): Promise<{ code: string; expiresAt: string; url: string }> {
  const code = `admin_${randomHex(12)}`;
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  await patchAdminTelegramState({
    linkCodeHash: await sha256Hex(code), linkCodeExpiresAt: expiresAt,
    pendingChatId: null, pendingUsername: null, pendingStep: null,
    pendingExpiresAt: null, pendingAttempts: 0,
  });
  return { code, expiresAt, url: `https://t.me/${adminBotUsername()}?start=${encodeURIComponent(code)}` };
}

export async function claimAdminTelegramUpdate(updateId: unknown): Promise<boolean> {
  const id = Number(updateId);
  if (!Number.isFinite(id) || id <= 0) return true;
  if (!isSupabaseConfigured()) {
    if (demoUpdates.has(id)) return false;
    demoUpdates.add(id); return true;
  }
  try {
    const rows = await sbInsertIgnore("admin_telegram_updates", [{ update_id: id }], "update_id");
    return Array.isArray(rows) ? rows.length > 0 : true;
  } catch { return true; /* dedupe table pending: never block the bot */ }
}

export interface AdminButton { text: string; callback_data?: string; url?: string }

export const ADMIN_REPLY_KEYBOARD = [
  [{ text: "🏠 Dashboard" }, { text: "🛍️ Products" }],
  [{ text: "📦 Stock" }, { text: "🧾 Orders" }],
  [{ text: "🏪 Sellers" }, { text: "📶 Data & airtime" }],
  [{ text: "🎧 Support" }, { text: "🚀 Boost" }],
  [{ text: "👛 Wallet" }, { text: "⚙️ Settings" }],
] as const;

export const ADMIN_BOT_COMMANDS = [
  { command: "start", description: "Admin home / link check" },
  { command: "dashboard", description: "Revenue, orders, wallet, float, pending" },
  { command: "products", description: "Products, plans, prices, add stock" },
  { command: "stock", description: "Stock levels, add/remove stock" },
  { command: "orders", description: "Orders, fulfil, refund to wallet" },
  { command: "wallet", description: "Wallet owed to customers" },
  { command: "sellers", description: "Approve and manage seller stores" },
  { command: "vtu", description: "Data & airtime plans, prices, sync" },
  { command: "support", description: "Tickets and support agents" },
  { command: "boost", description: "Boost / SMM services, orders, balance" },
  { command: "alerts", description: "Instant alerts on/off" },
  { command: "sections", description: "Hide/unhide website sections" },
  { command: "settings", description: "Security, audit, unlink" },
  { command: "cancel", description: "Cancel current step" },
  { command: "help", description: "How to use this bot" },
] as const;

async function callAdminApi(method: string, payload: Record<string, unknown>): Promise<any> {
  const token = adminBotToken();
  if (!token && !allowDemoMode()) return null;
  if (!token || adminTelegramMockMode()) {
    adminTelegramOutbox.push({ [method]: payload });
    return { ok: true, result: { message_id: adminTelegramOutbox.length + 5000 } };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok !== true) { console.error(`[admin-telegram] ${method} failed`, res.status); return null; }
    return data;
  } catch (e) {
    console.error(`[admin-telegram] ${method} error:`, e instanceof Error ? e.name : "unknown");
    return null;
  }
}

export async function sendAdminTelegramMessage(input: {
  chatId: string; text: string; buttons?: AdminButton[][];
  persistentKeyboard?: boolean; forceReplyPlaceholder?: string;
}): Promise<{ ok: boolean; messageId?: number }> {
  const data = await callAdminApi("sendMessage", {
    chat_id: input.chatId, text: input.text.slice(0, 4000),
    disable_web_page_preview: true,
    ...(input.buttons?.length
      ? { reply_markup: { inline_keyboard: input.buttons } }
      : input.forceReplyPlaceholder
        ? { reply_markup: { force_reply: true, selective: true, input_field_placeholder: input.forceReplyPlaceholder.slice(0, 64) } }
        : input.persistentKeyboard
          ? { reply_markup: { keyboard: ADMIN_REPLY_KEYBOARD.map((r) => r.map((b) => ({ ...b }))), resize_keyboard: true, is_persistent: true, input_field_placeholder: "Tap a button or type /…" } }
          : {}),
  });
  return { ok: Boolean(data), messageId: data?.result?.message_id };
}

export async function answerAdminCallback(id: string, text: string): Promise<void> {
  await callAdminApi("answerCallbackQuery", { callback_query_id: id, text: text.slice(0, 200) });
}

/** Best-effort delete of a password/code message the admin just sent. */
export async function deleteAdminTelegramMessage(chatId: string, messageId: number): Promise<void> {
  if (messageId > 0) await callAdminApi("deleteMessage", { chat_id: chatId, message_id: messageId });
}

let profileAt = 0;
export async function registerAdminBotProfile(force = false): Promise<boolean> {
  if (!adminTelegramConfigured() && !adminTelegramMockMode()) return false;
  if (!force && Date.now() - profileAt < 60 * 60_000) return true;
  const results = await Promise.all([
    callAdminApi("setMyCommands", { commands: ADMIN_BOT_COMMANDS.map((c) => ({ ...c })) }),
    callAdminApi("setMyDescription", { description: "Digit Socialz admin only. Link from the admin dashboard (Security → Admin Telegram bot) with your admin password and authenticator code. Full admin dashboard: products, stock, orders, wallet, sellers, data & airtime, support, settings and instant alerts. Type / for commands." }),
    callAdminApi("setMyShortDescription", { short_description: "Digit Socialz admin dashboard in Telegram. Owner only." }),
  ]);
  const ok = results.every(Boolean);
  if (ok) profileAt = Date.now();
  return ok;
}

export async function connectAdminTelegramWebhook(): Promise<{ ok: boolean; status: number; error?: string }> {
  const token = adminBotToken();
  if (!token && !adminTelegramMockMode())
    return { ok: false, status: 503, error: "Admin bot token is not saved yet. Add the ADMIN_TELEGRAM_BOT_TOKEN secret in Cloudflare, wait for the deploy, then tap Connect again." };
  let origin: string;
  try {
    origin = new URL(cleanEnv(process.env.NEXT_PUBLIC_SITE_URL) || "https://digitsocialz.com.ng").origin;
  } catch { return { ok: false, status: 500, error: "Site URL is not valid, so the webhook address cannot be built." }; }
  const webhookUrl = `${origin}/api/telegram/admin-webhook`;
  if (!origin.startsWith("https://") && !adminTelegramMockMode())
    return { ok: false, status: 500, error: "Site URL must start with https:// for Telegram to accept the webhook." };
  if (adminTelegramMockMode() || !token) {
    adminTelegramOutbox.push({ setWebhook: { url: webhookUrl } });
    await registerAdminBotProfile(true);
    return { ok: true, status: 200 };
  }
  try {
    const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(10_000) });
    const me = await meRes.json().catch(() => ({})) as any;
    if (!meRes.ok || me?.ok !== true)
      return { ok: false, status: 502, error: meRes.status === 401
        ? "Telegram rejected the admin bot token. Check ADMIN_TELEGRAM_BOT_TOKEN in Cloudflare matches @BotFather exactly, then tap Connect again."
        : "Telegram could not be reached to check the bot. Wait a minute and tap Connect again." };
    const actual = String(me.result?.username || "");
    if (actual && actual.toLowerCase() !== adminBotUsername().toLowerCase())
      return { ok: false, status: 409, error: `That token belongs to @${actual}, not @${adminBotUsername()}. Fix ADMIN_TELEGRAM_BOT_USERNAME or save the right token, then tap Connect again.` };
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: webhookUrl, secret_token: await adminWebhookSecret(), allowed_updates: ["message", "callback_query"] }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({})) as any;
    if (!res.ok || data?.ok !== true)
      return { ok: false, status: 502, error: "Telegram did not accept the webhook. Wait a minute and tap Connect again." };
    await registerAdminBotProfile(true);
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: "Telegram could not be reached. Wait a minute and tap Connect again." };
  }
}

/**
 * Instant alert to the linked admin. Fail-open, never throws,
 * never blocks a transaction. No credentials/tokens/PINs/bank
 * details may ever be passed in lines.
 */
export async function notifyAdminTelegramAlert(input: {
  title: string; lines?: string[]; buttons?: AdminButton[][];
}): Promise<void> {
  try {
    if (!adminTelegramConfigured() && !adminTelegramMockMode()) return;
    const state = await getAdminTelegramState();
    if (!state.chatId || !state.alertsEnabled) return;
    await sendAdminTelegramMessage({
      chatId: state.chatId,
      text: [`🟠 Digit Socialz Admin`, input.title, "────────────", ...(input.lines ?? [])].join("\n"),
      buttons: input.buttons,
    });
  } catch { /* alerts never break the underlying flow */ }
}

export const timingSafeEqual = timingSafeEqualStr;
