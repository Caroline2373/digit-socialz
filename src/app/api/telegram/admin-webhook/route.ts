import { NextResponse } from "next/server";
import { checkPassword } from "@/lib/admin-auth";
import { isTotpConfigured, totpSecretFromEnv, verifyTotpCode } from "@/lib/totp";
import { sha256Hex, timingSafeEqualStr, randomHex } from "@/lib/crypto-util";
import { enforceRateLimits } from "@/lib/rate-limit";
import { logAdminAuditEvent } from "@/lib/admin-audit";
import {
  AdminTelegramSetupError, addStockFromBot, adminAgentText, adminAgentsText,
  adminDashboardText, adminOrderDetailText, adminOrdersText, adminProductDetailText,
  adminProductEditText, adminProductsText, adminSectionsText, adminSettingsText, adminStockText, adminSupportText, adminTicketAssignText,
  adminTicketText, adminVariantText, adminVtuPlanText, adminVtuSettingsText,
  adminVtuText, adminWalletText, adminSmmText, answerAdminCallback, claimAdminTelegramUpdate,
  deleteAdminTelegramMessage, executeAdminAction, getAdminTelegramState,
  parseMoney, patchAdminTelegramState, registerAdminBotProfile,
  sendAdminTelegramMessage, adminTelegramConfigured, adminTelegramMockMode,
  adminWebhookSecret, type AdminButton, type BotView,
} from "@/lib/admin-telegram";
import { siteOrigin } from "@/lib/telegram";
export const dynamic = "force-dynamic";

/**
 * Owner-only admin bot v2 — full dashboard mirror.
 * Linking unchanged. Mutations: confirm tap (nonce+expiry);
 * sensitive ones (stock add/remove, delete, refund, bank reveal,
 * price changes, agent password) also need authenticator code
 * when TOTP is configured. Stock credentials: TOTP first, then
 * paste; message deleted best-effort, never stored in pending
 * state, never echoed/logged (audit count only).
 */
const NO_ACCESS = "🟠 Digit Socialz Admin\nOwner only. Link from the admin dashboard: Security → Admin Telegram bot → Generate link code.";
const SETUP = "🟠 Digit Socialz Admin\nSetup is not finished yet. Run supabase/admin-telegram.sql once in Supabase, then generate a fresh link code in the admin dashboard.";
const reply = (chatId: string, text: string, buttons?: AdminButton[][], keyboard = false, ph?: string) =>
  sendAdminTelegramMessage({ chatId, text, buttons, persistentKeyboard: keyboard, forceReplyPlaceholder: ph });
const show = async (chatId: string, v: BotView) => reply(chatId, v.text, v.buttons, true);

const helpText = (alerts: boolean) => [
  "🟠 Digit Socialz Admin — full control", "",
  "🏠 Dashboard — revenue, wallet, float, pending", "",
  "🛍️ Products — create/edit/hide/feature/delete, plans & prices", "",
  "📦 Stock — add stock here (authenticator first, paste one per line), remove unsold", "",
  "🧾 Orders — detail, fulfil, refund to wallet", "",
  "👛 Wallet — wallet owed to customers", "",
  "📶 Data & airtime — plans, prices, toggles, catalogue sync, requery", "",
  "🎧 Support — tickets, reply, assign, agents", "",
  "🚀 Boost — status, balance, orders, turn ON/OFF", "",
  "🧩 /sections — hide/unhide any website section (Products, Data & airtime, Boost, Support)", "",
  "⚙️ Settings — website sections, alerts, audit, unlink", "",
  `Alerts are ${alerts ? "ON" : "OFF"}. /cancel stops any step.`,
  "Sensitive actions ask for confirmation and, when 2FA is on, an authenticator code.",
].join("\n");

async function setPending(action: Record<string, unknown>, mins = 10) {
  const nonce = randomHex(8);
  await patchAdminTelegramState({ pendingAction: { ...action, nonce }, pendingActionExpiresAt: new Date(Date.now() + mins * 60_000).toISOString() });
  return nonce;
}
const SENSITIVE = new Set(["product-delete","variant-delete","stock-remove","order-refund","order-fulfil","order-fail","vtu-toggle","vtu-setting","vtu-requery","agent-active","agent-unlink","agent-logout","ticket-message","agent-reset","agent-create","vtu-sync-ck","vtu-sync-vy","boost-on","boost-off","section-toggle"]);
const isSensitive = (action: string, p: any) =>
  SENSITIVE.has(action) ||
  (action === "variant-field" && ["priceNgn","compareAtNgn"].includes(p?.field)) ||
  action === "vtu-field" ||
  action === "variant-add" || action === "product-create";

async function askConfirm(chatId: string, label: string, action: string, payload: Record<string, unknown>) {
  const nonce = await setPending({ type: "confirm", action, payload, label });
  const totp = isSensitive(action, payload) && isTotpConfigured();
  await reply(chatId, `Confirm:\n\n${label}\n\n${totp ? "After confirming, you will type your authenticator code." : "This takes effect immediately."}`,
    [[{ text: "✅ Confirm", callback_data: `confirm:${nonce}` }, { text: "✖️ Cancel", callback_data: "cancel-pending" }]]);
}
async function runAction(chatId: string, action: string, payload: any) {
  try { await show(chatId, await executeAdminAction(action, payload)); }
  catch (e) { await reply(chatId, `⚠️ ${e instanceof Error ? e.message : "Could not complete that."}`, undefined, true); }
}

async function startFlow(chatId: string, spec: string) {
  const [flow, ...args] = spec.split("|");
  const prompts: Record<string, [string, string]> = {
    "product-create": ["New product (created hidden).\n\nStep 1/6: product name?", "e.g. CapCut Pro"],
    "product-search": ["Type product name/category to search.", "Search…"],
    "order-search": ["Type order ID, email, name or status.", "Search…"],
    "vtu-search": ["Type network/plan to search, e.g. MTN 1GB.", "Search…"],
    "agent-create": ["New support agent.\n\nStep 1/2: full name?", "Full name…"],
  };
  let prompt: [string, string] | undefined = prompts[flow];
  let data: Record<string, unknown> = {};
  if (flow === "product-field") { data = { slug: args[0], field: args[1] }; prompt = [`Type the new ${args[1]} for this product.${args[1] === "features" ? " One feature per line." : ""}`, "New value…"]; }
  if (flow === "variant-field") { data = { slug: args[0], variantId: args[1], field: args[2] }; prompt = [`Type the new ${args[2]}.${["priceNgn","compareAtNgn"].includes(args[2]) ? " Naira only, e.g. 3500. Send 0 to clear compare-at." : ""}`, "New value…"]; }
  if (flow === "variant-add") { data = { slug: args[0] }; prompt = ["Add plan.\n\nStep 1/4: plan label?", "e.g. 1 Month"]; }
  if (flow === "stock-remove") { data = { slug: args[0], variantId: args[1] }; prompt = ["Remove unsold stock.\n\nHow many? Type a number, or 'all'. Sold stock is never touched.", "Number or all…"]; }
  if (flow === "seller-reject") { data = { id: args[0] }; prompt = ["Type the rejection reason. The seller sees it and can fix + resubmit.", "Reason…"]; }
  if (flow === "seller-subaccount") { data = { id: args[0] }; prompt = ["Type the Paystack subaccount code (ACCT_xxxx), or 'none' to clear.", "ACCT_…"]; }
  if (flow === "vtu-field") { data = { id: args[0], field: args[1] }; prompt = [`Type the new ${args[1]}.${["priceKobo","costKobo"].includes(args[1]) ? " Naira, e.g. 490." : ""}`, "New value…"]; }
  if (flow === "vtu-setting") { data = { field: args[0] }; prompt = [`Type the new ${args[0] === "airtimeMarkupPercent" ? "markup percent (0–50)" : "electricity fee in naira"}.`, "Number…"]; }
  if (flow === "ticket-reply") { data = { ref: args[0] }; prompt = ["Type your reply to the customer (as Digit Socialz Admin).", "Reply…"]; }
  if (flow === "ticket-note") { data = { ref: args[0] }; prompt = ["Type an internal note (customer never sees it).", "Internal note…"]; }
  if (!prompt) { await reply(chatId, "Unknown step. Tap a button below.", undefined, true); return; }
  await setPending({ type: "flow", flow, step: 0, data }, 15);
  await reply(chatId, `${prompt[0]}\n\n/cancel to stop.`, undefined, false, prompt[1]);
}

/** Handle one wizard input. Returns true if consumed. */
async function handleFlow(chatId: string, pending: any, text: string): Promise<boolean> {
  const flow = String(pending.flow), step = Number(pending.step || 0), data = { ...(pending.data || {}) };
  const next = async (prompt: string, ph: string, patch: Record<string, unknown> = {}) => {
    await setPending({ type: "flow", flow, step: step + 1, data: { ...data, ...patch } }, 15);
    await reply(chatId, `${prompt}\n\n/cancel to stop.`, undefined, false, ph);
  };
  const money = parseMoney(text);
  switch (flow) {
    case "product-search": await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null }); await show(chatId, await adminProductsText(0, text)); return true;
    case "order-search": await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null }); await show(chatId, await adminOrdersText(0, text)); return true;
    case "vtu-search": await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null }); await show(chatId, await adminVtuText(0, text)); return true;
    case "product-create": {
      const steps: [string, string, string][] = [
        ["name", "Step 2/6: category?", "e.g. AI Tools"], ["category", "Step 3/6: short tagline? (or send - to skip)", "Tagline…"],
        ["tagline", "Step 4/6: first plan label?", "e.g. 1 Month"], ["planLabel", "Step 5/6: plan price in naira?", "e.g. 3500"],
        ["price", "Step 6/6: duration in days?", "e.g. 30"]];
      if (step < 5) {
        const [key, prompt, ph] = steps[step];
        if (key === "price" && (money === null || money <= 0)) { await reply(chatId, "Enter a valid price, e.g. 3500.", undefined, false, "Price…"); return true; }
        await next(prompt, ph, { [key]: key === "price" ? money : text === "-" ? "" : text }); return true;
      }
      const duration = parseMoney(text); if (!duration) { await reply(chatId, "Enter duration days, e.g. 30.", undefined, false, "Days…"); return true; }
      await askConfirm(chatId, `Create product “${data.name}” (${data.category}), plan ${data.planLabel} at ₦${Number(data.price).toLocaleString()}, ${duration} days? It starts hidden.`,
        "product-create", { ...data, duration }); return true;
    }
    case "variant-add": {
      if (step === 0) { await next("Step 2/4: price in naira?", "e.g. 3500", { label: text }); return true; }
      if (step === 1) { if (money === null || money < 0) { await reply(chatId, "Enter a valid price.", undefined, false, "Price…"); return true; } await next("Step 3/4: compare-at price in naira? Send 0 for none.", "e.g. 5000 or 0", { price: money }); return true; }
      if (step === 2) { await next("Step 4/4: duration in days?", "e.g. 30", { compare: money ?? 0 }); return true; }
      const duration = parseMoney(text); if (!duration) { await reply(chatId, "Enter days, e.g. 30.", undefined, false, "Days…"); return true; }
      await askConfirm(chatId, `Add plan ${data.label} at ₦${Number(data.price).toLocaleString()} (${duration} days)?`, "variant-add", { ...data, duration }); return true;
    }
    case "agent-create": {
      if (step === 0) { await next("Step 2/2: agent email?", "email…", { name: text }); return true; }
      await askConfirm(chatId, `Create support agent ${data.name} <${text}>? A temporary password will be shown once here.`, "agent-create", { name: data.name, email: text }); return true;
    }
    case "product-field":
      await askConfirm(chatId, `Set ${data.field} to:\n“${text.slice(0, 300)}”?`, "product-field", { ...data, value: text }); return true;
    case "variant-field": {
      const numeric = ["priceNgn","compareAtNgn","durationDays"].includes(String(data.field));
      if (numeric && money === null) { await reply(chatId, "Enter a number, e.g. 3500.", undefined, false, "Number…"); return true; }
      await askConfirm(chatId, `Set plan ${data.field} to ${numeric ? money : text}?`, "variant-field", { ...data, value: numeric ? money : text }); return true;
    }
    case "stock-remove": {
      const count = /^all$/i.test(text) ? 10000 : parseMoney(text);
      if (!count) { await reply(chatId, "Type a number or 'all'.", undefined, false, "Number…"); return true; }
      await askConfirm(chatId, `Remove ${/^all$/i.test(text) ? "ALL" : count} unsold stock item(s) from this plan?`, "stock-remove", { ...data, count }); return true;
    }
    case "seller-reject":
      if (text.length < 3) { await reply(chatId, "Reason too short.", undefined, false, "Reason…"); return true; }
      await askConfirm(chatId, `Reject this seller?\n\nReason: “${text.slice(0, 300)}”`, "seller-reject", { id: data.id, reason: text.slice(0, 500) }); return true;
    case "seller-subaccount":
      await askConfirm(chatId, `Set Paystack subaccount to ${/^none$/i.test(text) ? "(cleared)" : text}?`, "seller-subaccount", { id: data.id, code: /^none$/i.test(text) ? "" : text }); return true;
    case "vtu-field": {
      const numeric = ["priceKobo","costKobo"].includes(String(data.field));
      if (numeric && money === null) { await reply(chatId, "Enter naira, e.g. 490.", undefined, false, "₦…"); return true; }
      await askConfirm(chatId, `Set VTU plan ${data.field} to ${numeric ? `₦${money}` : text}?`, "vtu-field", { ...data, value: numeric ? money : text }); return true;
    }
    case "vtu-setting": {
      if (money === null) { await reply(chatId, "Enter a number.", undefined, false, "Number…"); return true; }
      await askConfirm(chatId, `Set ${data.field} to ${money}?`, "vtu-setting", { ...data, value: money }); return true;
    }
    case "ticket-reply":
      await askConfirm(chatId, `Send this reply on ${data.ref}?\n\n“${text.slice(0, 500)}”`, "ticket-message", { ref: data.ref, body: text, internal: false }); return true;
    case "ticket-note":
      await askConfirm(chatId, `Save internal note on ${data.ref}?`, "ticket-message", { ref: data.ref, body: text, internal: true }); return true;
    default: return false;
  }
}

async function showView(chatId: string, view: string, alerts: boolean) {
  const [name, arg] = view.split(":");
  const page = Number(arg) || 0;
  const out =
    name === "products" ? await adminProductsText(page)
    : name === "stock" ? await adminStockText(page)
    : name === "orders" ? await adminOrdersText(page)
    : name === "wallet" ? await adminWalletText()
    : name === "sellers" ? {text:"Seller stores were removed.",buttons:[[{text:"🏠 Dashboard",callback_data:"view:dashboard"}]]}
    : name === "vtu" ? await adminVtuText(page)
    : name === "support" ? await adminSupportText(page)
    : name === "boost" ? await adminSmmText(page)
    : name === "agents" ? await adminAgentsText()
    : name === "sections" ? await adminSectionsText()
    : name === "settings" ? await adminSettingsText(alerts)
    : await adminDashboardText();
  await show(chatId, out);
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
  void registerAdminBotProfile().catch(() => {});
  try {
    const cb = update?.callback_query, msg = update?.message;
    const chatType = String(cb?.message?.chat?.type ?? msg?.chat?.type ?? "");
    const chatId = String(cb?.message?.chat?.id ?? msg?.chat?.id ?? "");
    if (!chatId) return NextResponse.json({ ok: true });
    if (chatType && chatType !== "private") {
      if (cb) await answerAdminCallback(String(cb.id), "Private chat only.");
      else await reply(chatId, "Private chat only. Message this bot directly.");
      return NextResponse.json({ ok: true });
    }
    if (enforceRateLimits([{ key: `admin-telegram:${chatId}`, rule: { limit: 90, windowMs: 60_000 } }])) {
      if (cb) await answerAdminCallback(String(cb.id), "Too many actions. Wait a minute.");
      return NextResponse.json({ ok: true });
    }
    let state;
    try { state = await getAdminTelegramState(); }
    catch (e) {
      if (e instanceof AdminTelegramSetupError) {
        if (cb) await answerAdminCallback(String(cb.id), "Setup not finished."); else await reply(chatId, SETUP);
        return NextResponse.json({ ok: true });
      } throw e;
    }
    const isLinked = Boolean(state.chatId) && state.chatId === chatId;
    const username = (cb?.from?.username ?? msg?.from?.username) ? String(cb?.from?.username ?? msg?.from?.username) : null;
    const pending = state.pendingAction;
    const pendingFresh = Boolean(pending && state.pendingActionExpiresAt && new Date(state.pendingActionExpiresAt).getTime() > Date.now());

    /* ---------- callbacks ---------- */
    if (cb) {
      const data = String(cb.data || "");
      if (!isLinked) { await answerAdminCallback(String(cb.id), "No access. Link from the admin dashboard first."); return NextResponse.json({ ok: true }); }
      const colon = data.indexOf(":"); const head = colon >= 0 ? data.slice(0, colon) : data; const arg = colon >= 0 ? data.slice(colon + 1) : "";
      const ack = (t = "Loading…") => answerAdminCallback(String(cb.id), t);
      try {
        if (head === "view") { await ack(); await showView(chatId, arg || "dashboard", state.alertsEnabled); }
        else if (["products","stock","orders","vtu","support","boost"].includes(head)) { await ack(); await showView(chatId, `${head}:${arg}`, state.alertsEnabled); }
        else if (head === "product") { await ack(); await show(chatId, await adminProductDetailText(arg)); }
        else if (head === "product-edit") { await ack(); await show(chatId, await adminProductEditText(arg)); }
        else if (head === "variant") { const [slug, vid] = arg.split("|"); await ack(); await show(chatId, await adminVariantText(slug, vid)); }
        else if (head === "order") { await ack(); await show(chatId, await adminOrderDetailText(arg)); }
        else if (head === "seller" || arg.startsWith("seller-")) { await ack("Removed"); await reply(chatId, "Seller stores were removed.", [[{text:"🏠 Dashboard",callback_data:"view:dashboard"}]], true); }
        else if (head === "vtu-plan") { await ack(); await show(chatId, await adminVtuPlanText(arg)); }
        else if (head === "vtu-settings") { await ack(); await show(chatId, await adminVtuSettingsText()); }
        else if (head === "agent") { await ack(); await show(chatId, await adminAgentText(arg)); }
        else if (head === "ticket") { await ack(); await show(chatId, await adminTicketText(arg)); }
        else if (head === "ticket-assign") { await ack(); await show(chatId, await adminTicketAssignText(arg)); }
        else if (head === "flow") { await ack("Type below"); await startFlow(chatId, arg); }
        else if (head === "stock-add") {
          const [slug, vid] = arg.split("|"); await ack("Authenticator first");
          if (isTotpConfigured()) {
            await setPending({ type: "totp", action: "stock-paste", payload: { slug, variantId: vid } }, 10);
            await reply(chatId, "➕ Add stock — security first.\n\nType your 6-digit authenticator code. Then you will paste the accounts.", undefined, false, "6-digit code…");
          } else {
            await setPending({ type: "stock-paste", payload: { slug, variantId: vid } }, 10);
            await reply(chatId, "➕ Add stock.\n\nPaste accounts now: one per line (or blocks separated by a line with ---). Max 500.\n\nYour message will be deleted and credentials never echoed/logged. /cancel to stop.", undefined, false, "Paste accounts…");
          }
        }
        else if (head === "act") {
          const [action, ...rest] = arg.split("|");
          const payload: Record<string, unknown> =
            action.startsWith("product-") && action !== "product-create" ? { slug: rest[0] }
            : action.startsWith("variant-") ? { slug: rest[0], variantId: rest[1] }
            : action.startsWith("order-") ? { id: rest[0] }
            
            : action.startsWith("vtu-") && action !== "vtu-toggle" ? { id: rest[0] }
            : action === "vtu-toggle" || action === "section-toggle" ? { key: rest[0] }
            : action.startsWith("agent-") ? { id: rest[0] }
            : action === "ticket-assign" ? { ref: rest[0], agentId: rest[1] || "" }
            : action === "ticket-status" ? { ref: rest[0], status: rest[1] }
            : action === "ticket-escalate" ? { ref: rest[0] }
            : {};
          await ack("Confirm first");
          const sectionLabels: Record<string,string> = { products:"Products / Shop", vtu:"Data & airtime", boost:"Boost", support:"Support tickets" };
          const label = action === "section-toggle" ? `Toggle website section “${sectionLabels[rest[0]] || rest[0]}” — hide/unhide it completely for customers/guests?`
            : action === "boost-off" ? "Turn Boost OFF and hide it from customers?"
            : action === "boost-on" ? "Turn Boost Admin enable ON?"
            : `${action.replace(/-/g, " ")}${rest.filter(Boolean).length ? ` — ${rest.filter(Boolean).join(" · ")}` : ""}?`;
          await askConfirm(chatId, label, action, payload);
        }
        else if (head === "alerts-toggle") {
          const next = !state.alertsEnabled;
          await patchAdminTelegramState({ alertsEnabled: next });
          await logAdminAuditEvent("admin_telegram_alerts", `alerts ${next ? "on" : "off"} via admin Telegram bot`);
          await ack(`Alerts ${next ? "ON" : "OFF"}`);
          await show(chatId, await adminSettingsText(next));
        }
        else if (head === "unlink") {
          const nonce = await setPending({ type: "unlink" });
          await ack("Confirm first");
          await reply(chatId, "Unlink this Telegram from admin? Alerts stop and this chat loses admin access.",
            [[{ text: "Yes, unlink", callback_data: `confirm:${nonce}` }, { text: "Cancel", callback_data: "cancel-pending" }]]);
        }
        else if (head === "cancel-pending") {
          await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
          await ack("Cancelled."); await reply(chatId, "Cancelled. Nothing changed.", undefined, true);
        }
        else if (head === "confirm") {
          if (!pendingFresh || pending?.nonce !== arg) {
            await ack("Expired."); await reply(chatId, "That confirmation expired. Nothing changed — tap the action again.", undefined, true);
            return NextResponse.json({ ok: true });
          }
          if (pending.type === "unlink") {
            await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null, chatId: null, username: null, linkedAt: null });
            await logAdminAuditEvent("admin_telegram_unlink", "admin Telegram unlinked via bot");
            await ack("Unlinked."); await reply(chatId, "Unlinked. This chat no longer has admin access.");
          } else if (pending.type === "confirm") {
            const action = String(pending.action), payload = pending.payload as any;
            if (isSensitive(action, payload) && isTotpConfigured()) {
              await setPending({ type: "totp", action, payload }, 10);
              await ack("Authenticator code");
              await reply(chatId, "🔐 Type your 6-digit authenticator code to finish this action.", undefined, false, "6-digit code…");
            } else {
              await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
              await ack("Working…"); await runAction(chatId, action, payload);
            }
          } else { await ack("That button is old."); await reply(chatId,"That button is no longer available.",[[{text:"🏠 Dashboard",callback_data:"view:dashboard"}]],true); }
        }
        else { await ack("That button is old."); await reply(chatId,"That button is no longer available.",[[{text:"🏠 Dashboard",callback_data:"view:dashboard"}]],true); }
      } catch (e) {
        await ack("Could not do that.").catch(() => {});
        await reply(chatId, `⚠️ ${e instanceof Error ? e.message : "Something went wrong."}`, undefined, true);
      }
      return NextResponse.json({ ok: true });
    }

    /* ---------- messages ---------- */
    if (!msg) return NextResponse.json({ ok: true });
    let text = String(msg.text || "").trim();
    if (!text) return NextResponse.json({ ok: true });
    const messageId = Number(msg.message_id) || 0;

    // Linking activation (password -> TOTP), unchanged.
    const linking = state.pendingChatId === chatId && state.pendingStep &&
      state.pendingExpiresAt && new Date(state.pendingExpiresAt).getTime() > Date.now();
    if (linking && !/^\//.test(text)) {
      await deleteAdminTelegramMessage(chatId, messageId);
      if (enforceRateLimits([{ key: `admin-telegram-auth:${chatId}`, rule: { limit: 10, windowMs: 15 * 60_000 } }])) {
        await reply(chatId, "Too many attempts. Wait 15 minutes, then generate a fresh link code."); return NextResponse.json({ ok: true });
      }
      const fail = async (what: string) => {
        const attempts = state.pendingAttempts + 1;
        if (attempts >= 5) {
          await patchAdminTelegramState({ pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0, linkCodeHash: null, linkCodeExpiresAt: null });
          await logAdminAuditEvent("admin_telegram_link_failed", `too many ${what} attempts via admin Telegram bot`);
          await reply(chatId, "Too many wrong attempts. Linking cancelled — generate a fresh code in the dashboard.");
        } else {
          await patchAdminTelegramState({ pendingAttempts: attempts });
          await reply(chatId, `Wrong ${what} (${attempts}/5). Try again, or /cancel.`, undefined, false, what === "password" ? "Admin password…" : "6-digit code…");
        }
      };
      const linked = async (note: string) => {
        const oldChat = state.chatId && state.chatId !== chatId ? state.chatId : null;
        await patchAdminTelegramState({ chatId, username, linkedAt: new Date().toISOString(), alertsEnabled: true, linkCodeHash: null, linkCodeExpiresAt: null, pendingChatId: null, pendingUsername: null, pendingStep: null, pendingExpiresAt: null, pendingAttempts: 0 });
        await logAdminAuditEvent("admin_telegram_link", note);
        if (oldChat) await reply(oldChat, "Admin Telegram was linked to a different chat. This chat no longer has admin access.").catch(() => {});
        await reply(chatId, "✓ Linked as Digit Socialz Admin. Full dashboard below.", undefined, true);
        await showView(chatId, "dashboard", true);
      };
      if (state.pendingStep === "password") {
        if (!checkPassword(text)) { await fail("password"); return NextResponse.json({ ok: true }); }
        if (isTotpConfigured()) {
          await patchAdminTelegramState({ pendingStep: "totp", pendingAttempts: 0, pendingExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
          await reply(chatId, "Password accepted. Now type the 6-digit authenticator code.", undefined, false, "6-digit code…");
        } else await linked("admin Telegram linked (password only, TOTP not configured)");
        return NextResponse.json({ ok: true });
      }
      if (state.pendingStep === "totp") {
        const ok = await verifyTotpCode(totpSecretFromEnv(), text, true).catch(() => false);
        if (!ok) { await fail("code"); return NextResponse.json({ ok: true }); }
        await linked("admin Telegram linked (password + authenticator)");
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
    const startMatch = text.match(/^\/start(?:@\S+)?\s+(\S+)$/);
    if (startMatch) {
      const codeHash = await sha256Hex(startMatch[1]);
      const valid = state.linkCodeHash && state.linkCodeExpiresAt &&
        new Date(state.linkCodeExpiresAt).getTime() > Date.now() && timingSafeEqualStr(codeHash, state.linkCodeHash);
      if (!valid) { await reply(chatId, "That link code is wrong or expired (15 minutes). Generate a fresh one in the admin dashboard."); return NextResponse.json({ ok: true }); }
      await patchAdminTelegramState({ pendingChatId: chatId, pendingUsername: username, pendingStep: "password", pendingExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), pendingAttempts: 0 });
      await reply(chatId, "🟠 Digit Socialz Admin linking\nStep 1: type your admin password now.\n\nChecked on the server, never stored, message deleted where Telegram allows.", undefined, false, "Admin password…");
      return NextResponse.json({ ok: true });
    }
    if (!isLinked) { await reply(chatId, NO_ACCESS); return NextResponse.json({ ok: true }); }

    // TOTP gate for sensitive action / stock paste.
    if (pendingFresh && pending?.type === "totp" && !/^\//.test(text)) {
      await deleteAdminTelegramMessage(chatId, messageId);
      if (enforceRateLimits([{ key: `admin-telegram-auth:${chatId}`, rule: { limit: 10, windowMs: 15 * 60_000 } }])) {
        await reply(chatId, "Too many code attempts. Wait 15 minutes."); return NextResponse.json({ ok: true });
      }
      const ok = await verifyTotpCode(totpSecretFromEnv(), text, true).catch(() => false);
      if (!ok) { await reply(chatId, "Wrong or expired code. Type a fresh 6-digit code, or /cancel. (A code just used cannot be reused — wait for the next one.)", undefined, false, "6-digit code…"); return NextResponse.json({ ok: true }); }
      const action = String(pending.action), payload = pending.payload as any;
      if (action === "stock-paste") {
        await setPending({ type: "stock-paste", payload }, 10);
        await reply(chatId, "✓ Authenticator accepted.\n\nPaste accounts now: one per line (or blocks separated by ---). Max 500.\n\nYour message will be deleted; credentials never echoed/logged. /cancel to stop.", undefined, false, "Paste accounts…");
      } else {
        await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
        await runAction(chatId, action, payload);
      }
      return NextResponse.json({ ok: true });
    }
    // Stock paste: delete first, add immediately, never store/echo.
    if (pendingFresh && pending?.type === "stock-paste" && !/^\//.test(text)) {
      await deleteAdminTelegramMessage(chatId, messageId);
      await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });
      try { await show(chatId, await addStockFromBot(String((pending.payload as any).slug), String((pending.payload as any).variantId), text)); }
      catch (e) { await reply(chatId, `⚠️ ${e instanceof Error ? e.message : "Could not add stock."}`, undefined, true); }
      return NextResponse.json({ ok: true });
    }
    // Wizard input.
    if (pendingFresh && pending?.type === "flow" && !/^\//.test(text)) {
      try { if (await handleFlow(chatId, pending, text)) return NextResponse.json({ ok: true }); }
      catch (e) { await reply(chatId, `⚠️ ${e instanceof Error ? e.message : "That step failed."}`, undefined, true); return NextResponse.json({ ok: true }); }
    }
    if (pending && !pendingFresh) await patchAdminTelegramState({ pendingAction: null, pendingActionExpiresAt: null });

    const keyboard: Record<string, string> = {
      "🏠 dashboard": "/dashboard", dashboard: "/dashboard", "🛍️ products": "/products", products: "/products",
      "📦 stock": "/stock", stock: "/stock", "🧾 orders": "/orders", orders: "/orders",
      "📶 data & airtime": "/vtu", "data & airtime": "/vtu",
      "🎧 support": "/support", support: "/support", "🚀 boost": "/boost", boost: "/boost", "⚙️ settings": "/settings", settings: "/settings",
      alerts: "/alerts", help: "/help", "👛 wallet": "/wallet", wallet: "/wallet", sections: "/sections", "website sections": "/sections", "🧩 sections": "/sections",
    };
    if (keyboard[text.toLowerCase()]) text = keyboard[text.toLowerCase()];
    const cmd = text.match(/^\/(start|help|dashboard|products|stock|orders|wallet|vtu|support|boost|alerts|sections|settings|unlink)(?:@\S+)?$/i)?.[1]?.toLowerCase();
    if (cmd === "start" || cmd === "help") await reply(chatId, helpText(state.alertsEnabled), undefined, true);
    else if (cmd === "alerts") await show(chatId, await adminSettingsText(state.alertsEnabled));
    else if (cmd === "unlink") {
      const nonce = await setPending({ type: "unlink" });
      await reply(chatId, "Unlink this Telegram from admin?", [[{ text: "Yes, unlink", callback_data: `confirm:${nonce}` }, { text: "Cancel", callback_data: "cancel-pending" }]]);
    }
    else if (cmd) await showView(chatId, cmd, state.alertsEnabled);
    else if (/^\//.test(text)) await reply(chatId, "Unknown command. Type / to see commands, or tap a button below.", undefined, true);
    else await reply(chatId, helpText(state.alertsEnabled), undefined, true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[admin-telegram] webhook failed:", e instanceof Error ? e.name : "unknown");
    return NextResponse.json({ ok: true });
  }
}
