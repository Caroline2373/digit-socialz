import { NextResponse } from "next/server";
import { checkPassword } from "@/lib/admin-auth";
import { isTotpConfigured, totpSecretFromEnv, verifyTotpCode } from "@/lib/totp";
import { sha256Hex, timingSafeEqualStr, randomHex } from "@/lib/crypto-util";
import { enforceRateLimits } from "@/lib/rate-limit";
import { logAdminAuditEvent } from "@/lib/admin-audit";
import {
  AdminTelegramSetupError, adminDashboardText, adminOrdersText, adminSellerDetailText,
  adminSellersText, adminStockText, adminSupportText, adminVtuText,
  answerAdminCallback, claimAdminTelegramUpdate, deleteAdminTelegramMessage,
  executeSellerAction, getAdminTelegramState, patchAdminTelegramState,
  registerAdminBotProfile, sendAdminTelegramMessage,
  adminTelegramConfigured, adminTelegramMockMode, adminWebhookSecret,
  type AdminButton,
} from "@/lib/admin-telegram";
import { siteOrigin } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/**
 * POST /api/telegram/admin-webhook — owner-only admin bot.
 * Webhook secret header + private chat only + single linked chat.
 * Linking: dashboard one-time code -> /start <code> -> admin
 * password -> authenticator code (when TOTP configured). Password
 * and code messages are deleted best-effort and never logged/stored.
 * Sensitive seller actions need a second confirm tap (nonce+expiry).
 * Refunds/product delete/price change are website-only by design.
 */
const NO_ACCESS =
  "🟠 Digit Socialz Admin\nOwner only. Link from the admin dashboard: Security → Admin Telegram bot → Generate link code.";
const SETUP =
  "🟠 Digit Socialz Admin\nSetup is not finished yet. Run supabase/admin-telegram.sql once in Supabase, then generate a fresh link code in the admin dashboard.";

async function reply(chatId: string, text: string, buttons?: AdminButton[][], keyboard = false, forceReplyPlaceholder?: string) {
  return sendAdminTelegramMessage({ chatId, text, buttons, persistentKeyboard: keyboard, forceReplyPlaceholder });
}

const helpText = (origin: string, alerts: boolean) => [
  "🟠 Digit Socialz Admin",
  "Use the buttons below, or type / for commands.",
  "",
  "Dashboard · Sellers · Orders · Stock",
  "Data & airtime · Support · Alerts · Help",
  `/alerts — instant alerts are ${alerts ? "ON" : "OFF"}`,
  "/unlink — remove this Telegram (asks to confirm)",
  "",
  "Seller approve/reject/suspend asks you to confirm first.",
  "Refunds, product delete and price changes stay on the website.",
  `Admin site: ${origin}/ds-control`,
].join("\n");

async function showView(chatId: string, view: string, origin: string) {
  const out =
    view === "sellers" ? await adminSellersText()
    : view === "orders" ? await adminOrdersText(origin)
    : view === "stock" ? await adminStockText(origin)
    : view === "vtu" ? await adminVtuText(origin)
    : view === "support" ? await adminSupportText(origin)
    : await adminDashboardText(origin);
  await reply(chatId, out.text, out.buttons, true);
}

async function setPendingAction(action: Record<string, unknown>) {
  const nonce = randomHex(8);
  await patchAdminTelegramState({
    pendingAction: { ...action, nonce },
    pendingActionExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  });
  return nonce;
}

export async function POST(req: Request) {
  if (!adminTelegramConfigured() && !adminTelegramMockMode())
    return NextResponse.json({ ok: false, error: "Admin Telegram is not set up yet." }, { status: 503 });
  const secret = req.headers.get("x-telegram-bot-api-secret-token") || "";
  const expected = await adminWebhookSecret();
  if (adminTelegramConfigured() && (!expected || !timingSafeEqualStr(secret, expected)))
    return NextResponse.json({ ok: false }, { status: 401 });

  const update = await req.json().catch(() => ({}));
  if (!(await claimAdminTelegramUpdate(update?.update_id)))
    return NextResponse.json({ ok: true, duplicate: true });
  const origin = siteOrigin(new URL(req.url).origin) || "https://digitsocialz.com.ng";
  void registerAdminBotProfile().catch(() => {});

  try {
    const cb = update?.callback_query;
    const msg = update?.message;
    const chatType = String(cb?.message?.chat?.type ?? msg?.chat?.type ?? "");
    const chatId = String(cb?.message?.chat?.id ?? msg?.chat?.id ?? "");
    if (!chatId) return NextResponse.json({ ok: true });
    if (chatType && chatType !== "private") {
      if (cb) await answerAdminCallback(String(cb.id), "Private chat only.");
      else await reply(chatId, "Private chat only. Message this bot directly.");
      return NextResponse.json({ ok: true });
    }
    const blocked = enforceRateLimits([{ key: `admin-telegram:${chatId}`, rule: { limit: 60, windowMs: 60_000 } }]);
    if (blocked) {
      if (cb) await answerAdminCallback(String(cb.id), "Too many actions. Wait a minute.");
      return NextResponse.json({ ok: true });
    }

    let state;
    try { state = await getAdminTelegramState(); }
    catch (e) {
      if (e instanceof AdminTelegramSetupError) {
        if (cb) await answerAdminCallback(String(cb.id), "Setup not finished.");
        else await reply(chatId, SETUP);
        return NextResponse.json({ ok: true });
      }
      throw e;
    }
    const isLinked = Boolean(state.chatId) && state.chatId === chatId;
    const username = (cb?.from?.username ?? msg?.from?.username) ? String(cb?.from?.username ?? msg?.from?.username) : null;

    /* ---------- inline buttons ---------- */
    if (cb) {
      const data = String(cb.data || "");
      if (!isLinked) {
        await answerAdminCallback(String(cb.id), "No access. Link from the admin dashboard first.");
        return NextResponse.json({ ok: true });
      }
      const colon = data.indexOf(":");
      const head = colon >= 0 ? data.slice(0, colon) : data;
      const arg = colon >= 0 ? data.slice(colon + 1) : "";
      if (head === "view") {
        await answerAdminCallback(String(cb.id), "Loading…");
        await showView(chatId, arg || "dashboard", origin);
      } else if (head === "seller") {
        await answerAdminCallback(String(cb.id), "Loading store…");
        const detail = await adminSellerDetailText(arg || "");
        await reply(chatId, detail.text, detail.buttons, true);
      } else if (["seller-approve", "seller-suspend", "seller-reactivate"].includes(head)) {
        const action = head.replace("seller-", "");
        const detail = await adminSellerDetailText(arg || "");
        if (!detail.store) { await answerAdminCallback(String(cb.id), "Store not found."); return NextResponse.json({ ok: true }); }
        const nonce = await setPendingAction({ type: "seller", action, storeId: detail.store.id });
        await answerAdminCallback(String(cb.id), "Confirm first");
        await reply(chatId,
          `Confirm: ${action} ${detail.store.name} (${detail.store.slug}.digitsocialz.com.ng)?\n\nThis takes effect immediately and the seller is emailed where applicable.`,
          [[{ text: `Yes, ${action}`, callback_data: `confirm:${nonce}` }, { text: "Cancel", callback_data: "cancel-pending" }]]);
      } else if (head === "seller-reject") {
        const detail = await adminSellerDetailText(arg || "");
        if (!detail.store) { await answerAdminCallback(String(cb.id), "Store not found."); return NextResponse.json({ ok: true }); }
        await setPendingAction({ type: "seller-reject-reason", storeId: detail.store.id, storeName: detail.store.name });
        await answerAdminCallback(String(cb.id), "Type the reason");
        await reply(chatId,
          `Reject ${detail.store.name} — type the reason now. The seller sees it and can fix + resubmit. You will confirm before it sends.`,
          undefined, false, "Reason for rejection…");
      } else if (head === "alerts-toggle") {
        const next = !state.alertsEnabled;
        await patchAdminTelegramState({ alertsEnabled: next });
        await logAdminAuditEvent("admin_telegram_alerts", `alerts ${next ? "on" : "off"} via admin Telegram bot`);
        await answerAdminCallback(String(cb.id), `Alerts ${next ? "ON" : "OFF"}`);
        await reply(chatId, `Instant alerts are now ${next ? "ON" : "OFF"}.`, undefined, true);
      } else if (head === "unlink") {
        const nonce = await setPendingAction({ type: "unlink" });
        await answerAdminCallback(String(cb.id), "Confirm first");
        await reply(chatId, "Unlink this Telegram from admin? Alerts stop and this chat loses admin access. You can link again from the dashboard.",
          [[{ text: "Yes, unlink", callback_data: `confirm:${nonce}` }, { text: "Cancel", callback_data: "cancel-pending" }]]);
      } else if (head === "cancel-pending") {
        await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
        await answerAdminCallback(String(cb.id), "Cancelled.");
        await reply(chatId, "Cancelled. Nothing changed.", undefined, true);
      } else if (head === "confirm") {
        const pending = state.pendingAction;
        const fresh = pending && state.pendingActionExpiresAt && new Date(state.pendingActionExpiresAt).getTime() > Date.now();
        if (!fresh || pending?.nonce !== arg) {
          await answerAdminCallback(String(cb.id), "That confirm expired. Tap the action again.");
          await reply(chatId, "That confirmation expired (5 minutes). Nothing changed — tap the action again.", undefined, true);
          return NextResponse.json({ ok: true });
        }
        await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
        if (pending.type === "unlink") {
          await patchAdminTelegramState({ chatId: null, username: null, linkedAt: null });
          await logAdminAuditEvent("admin_telegram_unlink", "admin Telegram unlinked via bot");
          await answerAdminCallback(String(cb.id), "Unlinked.");
          await reply(chatId, "Unlinked. This chat no longer has admin access.");
        } else if (pending.type === "seller") {
          try {
            const done = await executeSellerAction(String(pending.action), String(pending.storeId), String(pending.reason ?? ""));
            await answerAdminCallback(String(cb.id), "Done.");
            await reply(chatId, done, [[{ text: "Sellers", callback_data: "view:sellers" }, { text: "Dashboard", callback_data: "view:dashboard" }]], true);
          } catch (e) {
            await answerAdminCallback(String(cb.id), "Could not do that.");
            await reply(chatId, e instanceof Error ? e.message : "Could not complete that action.", undefined, true);
          }
        } else {
          await answerAdminCallback(String(cb.id), "Unknown action.");
        }
      } else {
        await answerAdminCallback(String(cb.id), "Unknown action.");
      }
      return NextResponse.json({ ok: true });
    }

    /* ---------- messages ---------- */
    if (!msg) return NextResponse.json({ ok: true });
    let text = String(msg.text || "").trim();
    if (!text) return NextResponse.json({ ok: true });
    const messageId = Number(msg.message_id) || 0;

    // Activation in progress for this chat: password, then TOTP.
    const pendingFresh = state.pendingChatId === chatId && state.pendingStep &&
      state.pendingExpiresAt && new Date(state.pendingExpiresAt).getTime() > Date.now();
    if (pendingFresh && !/^\//.test(text)) {
      await deleteAdminTelegramMessage(chatId, messageId);
      const authBlocked = enforceRateLimits([{ key: `admin-telegram-auth:${chatId}`, rule: { limit: 10, windowMs: 15 * 60_000 } }]);
      if (authBlocked) { await reply(chatId, "Too many attempts. Wait 15 minutes, then generate a fresh link code in the dashboard."); return NextResponse.json({ ok: true }); }
      if (state.pendingStep === "password") {
        if (!checkPassword(text)) {
          const attempts = state.pendingAttempts + 1;
          if (attempts >= 5) {
            await patchAdminTelegramState({ pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0, linkCodeHash: null, linkCodeExpiresAt: null });
            await logAdminAuditEvent("admin_telegram_link_failed", "too many password attempts via admin Telegram bot");
            await reply(chatId, "Too many wrong attempts. Linking cancelled — generate a fresh code in the admin dashboard.");
          } else {
            await patchAdminTelegramState({ pendingAttempts: attempts });
            await reply(chatId, `Wrong admin password (${attempts}/5). Type it again, or /cancel.`, undefined, false, "Admin password…");
          }
          return NextResponse.json({ ok: true });
        }
        if (isTotpConfigured()) {
          await patchAdminTelegramState({ pendingStep: "totp", pendingAttempts: 0, pendingExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
          await reply(chatId, "Password accepted. Now type the 6-digit authenticator code.", undefined, false, "6-digit code…");
          return NextResponse.json({ ok: true });
        }
        // No TOTP configured: password alone completes linking.
        const oldChat = state.chatId && state.chatId !== chatId ? state.chatId : null;
        await patchAdminTelegramState({
          chatId, username, linkedAt: new Date().toISOString(), alertsEnabled: true,
          linkCodeHash: null, linkCodeExpiresAt: null,
          pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0,
        });
        await logAdminAuditEvent("admin_telegram_link", "admin Telegram linked (password only, TOTP not configured)");
        if (oldChat) await reply(oldChat, "Admin Telegram was linked to a different chat. This chat no longer has admin access.").catch(() => {});
        await reply(chatId, "✓ Linked as Digit Socialz Admin.\n\nTip: turn on authenticator two-factor in the dashboard for stronger protection.", undefined, true);
        await showView(chatId, "dashboard", origin);
        return NextResponse.json({ ok: true });
      }
      if (state.pendingStep === "totp") {
        const ok = await verifyTotpCode(totpSecretFromEnv(), text, true).catch(() => false);
        if (!ok) {
          const attempts = state.pendingAttempts + 1;
          if (attempts >= 5) {
            await patchAdminTelegramState({ pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0, linkCodeHash: null, linkCodeExpiresAt: null });
            await logAdminAuditEvent("admin_telegram_link_failed", "too many authenticator attempts via admin Telegram bot");
            await reply(chatId, "Too many wrong codes. Linking cancelled — generate a fresh code in the admin dashboard.");
          } else {
            await patchAdminTelegramState({ pendingAttempts: attempts });
            await reply(chatId, `Wrong or expired code (${attempts}/5). Type a fresh 6-digit code, or /cancel.`, undefined, false, "6-digit code…");
          }
          return NextResponse.json({ ok: true });
        }
        const oldChat = state.chatId && state.chatId !== chatId ? state.chatId : null;
        await patchAdminTelegramState({
          chatId, username, linkedAt: new Date().toISOString(), alertsEnabled: true,
          linkCodeHash: null, linkCodeExpiresAt: null,
          pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0,
        });
        await logAdminAuditEvent("admin_telegram_link", "admin Telegram linked (password + authenticator)");
        if (oldChat) await reply(oldChat, "Admin Telegram was linked to a different chat. This chat no longer has admin access.").catch(() => {});
        await reply(chatId, "✓ Linked as Digit Socialz Admin. Instant alerts are ON.", undefined, true);
        await showView(chatId, "dashboard", origin);
        return NextResponse.json({ ok: true });
      }
    }

    if (/^\/cancel(?:@\S+)?$/i.test(text)) {
      if (state.pendingChatId === chatId)
        await patchAdminTelegramState({ pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0 });
      if (isLinked) await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
      await reply(chatId, "Cancelled.", undefined, isLinked);
      return NextResponse.json({ ok: true });
    }

    // /start <one-time code> begins activation.
    const startMatch = text.match(/^\/start(?:@\S+)?\s+(\S+)$/);
    if (startMatch) {
      const codeHash = await sha256Hex(startMatch[1]);
      const valid = state.linkCodeHash && state.linkCodeExpiresAt &&
        new Date(state.linkCodeExpiresAt).getTime() > Date.now() &&
        timingSafeEqualStr(codeHash, state.linkCodeHash);
      if (!valid) {
        await reply(chatId, "That link code is wrong or expired (15 minutes). Generate a fresh one in the admin dashboard: Security → Admin Telegram bot.");
        return NextResponse.json({ ok: true });
      }
      await patchAdminTelegramState({
        pendingChatId: chatId, pendingUsername: username, pendingStep: "password",
        pendingExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), pendingAttempts: 0,
      });
      await reply(chatId,
        "🟠 Digit Socialz Admin linking\nStep 1: type your admin password now.\n\nIt is checked on the server, never stored, and your message is deleted where Telegram allows.",
        undefined, false, "Admin password…");
      return NextResponse.json({ ok: true });
    }

    if (!isLinked) { await reply(chatId, NO_ACCESS); return NextResponse.json({ ok: true }); }

    // Reject-reason capture (plain text while pending).
    const pending = state.pendingAction;
    const pendingActionFresh = pending && state.pendingActionExpiresAt &&
      new Date(state.pendingActionExpiresAt).getTime() > Date.now();
    if (pendingActionFresh && pending?.type === "seller-reject-reason" && !/^\//.test(text)) {
      const reason = text.slice(0, 500);
      if (reason.length < 3) { await reply(chatId, "Reason is too short. Type a short reason, or /cancel.", undefined, false, "Reason for rejection…"); return NextResponse.json({ ok: true }); }
      const nonce = await setPendingAction({ type: "seller", action: "reject", storeId: pending.storeId, reason });
      await reply(chatId,
        `Confirm reject ${String(pending.storeName ?? "this store")}?\n\nReason the seller will see:\n“${reason}”`,
        [[{ text: "Yes, reject", callback_data: `confirm:${nonce}` }, { text: "Cancel", callback_data: "cancel-pending" }]]);
      return NextResponse.json({ ok: true });
    }

    const keyboard: Record<string, string> = {
      dashboard: "/dashboard", sellers: "/sellers", orders: "/orders", stock: "/stock",
      "data & airtime": "/vtu", support: "/support", alerts: "/alerts", help: "/help",
    };
    if (keyboard[text.toLowerCase()]) text = keyboard[text.toLowerCase()];

    if (/^\/(start|help)(?:@\S+)?$/i.test(text)) await reply(chatId, helpText(origin, state.alertsEnabled), undefined, true);
    else if (/^\/dashboard(?:@\S+)?$/i.test(text)) await showView(chatId, "dashboard", origin);
    else if (/^\/sellers(?:@\S+)?$/i.test(text)) await showView(chatId, "sellers", origin);
    else if (/^\/orders(?:@\S+)?$/i.test(text)) await showView(chatId, "orders", origin);
    else if (/^\/stock(?:@\S+)?$/i.test(text)) await showView(chatId, "stock", origin);
    else if (/^\/vtu(?:@\S+)?$/i.test(text)) await showView(chatId, "vtu", origin);
    else if (/^\/support(?:@\S+)?$/i.test(text)) await showView(chatId, "support", origin);
    else if (/^\/alerts(?:@\S+)?$/i.test(text))
      await reply(chatId, `Instant alerts are ${state.alertsEnabled ? "ON" : "OFF"}.\nNew orders, seller applications, payments, data/airtime failures and support escalations.`,
        [[{ text: state.alertsEnabled ? "Turn alerts OFF" : "Turn alerts ON", callback_data: "alerts-toggle" }]], true);
    else if (/^\/unlink(?:@\S+)?$/i.test(text)) {
      const nonce = await setPendingAction({ type: "unlink" });
      await reply(chatId, "Unlink this Telegram from admin? Alerts stop and this chat loses admin access.",
        [[{ text: "Yes, unlink", callback_data: `confirm:${nonce}` }, { text: "Cancel", callback_data: "cancel-pending" }]]);
    } else if (/^\//.test(text)) await reply(chatId, "Unknown command. Type / to see commands, or tap a button below.", undefined, true);
    else await reply(chatId, helpText(origin, state.alertsEnabled), undefined, true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin-telegram] webhook failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: true });
  }
}
