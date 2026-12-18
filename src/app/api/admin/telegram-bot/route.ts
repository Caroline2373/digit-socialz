import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import {
  AdminTelegramSetupError, adminBotUsername, adminTelegramConfigured,
  adminTelegramStatus, connectAdminTelegramWebhook, generateAdminLinkCode,
  getAdminTelegramState, patchAdminTelegramState,
} from "@/lib/admin-telegram-core";

export const dynamic = "force-dynamic";

/**
 * Admin Telegram bot setup (/ds-control Security section).
 * GET  -> status only (configured/ready/linked/alerts/username)
 * POST {action:"connect"}  register webhook + commands with Telegram
 * POST {action:"link-code"} one-time code + t.me deep link (15 min)
 * POST {action:"unlink"}   remove linked chat
 * POST {action:"alerts", enabled} toggle instant alerts
 * Token/webhook secret are never returned.
 */
const err = (message: string, status = 400) =>
  NextResponse.json({ ok: false, error: message }, { status });

export async function GET() {
  if (!(await isAdmin())) return err("Admin sign-in required.", 401);
  const status = await adminTelegramStatus();
  let linked = false, alertsEnabled = true, linkedAt: string | null = null;
  try {
    const state = await getAdminTelegramState();
    linked = Boolean(state.chatId); alertsEnabled = state.alertsEnabled; linkedAt = state.linkedAt;
  } catch { /* setup pending */ }
  return NextResponse.json({
    configured: adminTelegramConfigured(),
    username: adminBotUsername(),
    ready: status.ready, errorCode: status.errorCode,
    linked, alertsEnabled, linkedAt,
  });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return err("Admin sign-in required.", 401);
  const blocked = enforceRateLimits([
    { key: `admin-telegram-bot:ip:${clientIp(req)}`, rule: { limit: 30, windowMs: 60 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "connect") {
      const result = await connectAdminTelegramWebhook();
      if (!result.ok) return err(result.error || "Telegram connect failed. Try again.", result.status);
      await logAdminAudit(req, "admin_telegram_connect", "admin bot webhook registered");
      return NextResponse.json({ ok: true });
    }
    if (body.action === "link-code") {
      const link = await generateAdminLinkCode();
      await logAdminAudit(req, "admin_telegram_link_code", "one-time admin bot link code generated");
      return NextResponse.json({ ok: true, url: link.url, expiresAt: link.expiresAt });
    }
    if (body.action === "unlink") {
      await patchAdminTelegramState({ chatId: null, username: null, linkedAt: null, pendingAction: null, pendingActionExpiresAt: null });
      await logAdminAudit(req, "admin_telegram_unlink", "admin Telegram unlinked from dashboard");
      return NextResponse.json({ ok: true });
    }
    if (body.action === "alerts") {
      await patchAdminTelegramState({ alertsEnabled: body.enabled === true });
      await logAdminAudit(req, "admin_telegram_alerts", `alerts ${body.enabled === true ? "on" : "off"} from dashboard`);
      return NextResponse.json({ ok: true });
    }
    return err("Unknown action.");
  } catch (e) {
    if (e instanceof AdminTelegramSetupError) return err(e.message, 503);
    return err(e instanceof Error ? e.message : "Failed. Try again.", 500);
  }
}
