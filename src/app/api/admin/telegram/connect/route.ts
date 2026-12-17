import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  connectTelegramWebhook,
  telegramBotUsername,
  telegramConfigured,
} from "@/lib/telegram";
import { logSupportAudit } from "@/lib/support";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Admin Telegram setup (/ds-control Support section).
 * The owner's whole job: add the ONE TELEGRAM_BOT_TOKEN secret
 * in Cloudflare, then tap "Connect Telegram bot" — this route
 * registers the webhook with Telegram server-side.
 * GET  -> { configured, username } (username is public; the
 *         token/webhook secret are never returned)
 * POST -> { ok: true } or { ok: false, error } status only
 */
const err = (message: string, status = 400) =>
  NextResponse.json({ ok: false, error: message }, { status });

export async function GET() {
  if (!(await isAdmin())) return err("Admin sign-in required.", 401);
  return NextResponse.json({
    configured: telegramConfigured(),
    username: telegramBotUsername(),
  });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return err("Admin sign-in required.", 401);
  const blocked = enforceRateLimits([
    {
      key: `admin-telegram-connect:ip:${clientIp(req)}`,
      rule: { limit: 20, windowMs: 60 * 60_000 },
    },
  ]);
  if (blocked) return rateLimitedResponse(blocked);

  const result = await connectTelegramWebhook();
  if (!result.ok)
    return err(result.error || "Telegram connect failed. Try again.", result.status);
  await logSupportAudit("admin", "telegram_connect", "", "webhook registered");
  return NextResponse.json({ ok: true });
}
