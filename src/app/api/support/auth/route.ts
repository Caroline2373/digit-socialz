import { NextResponse } from "next/server";
import {
  changeAgentPassword,
  generateTelegramLinkCode,
  getCurrentAgent,
  logSupportAudit,
  loginAgent,
  publicAgent,
  setAgentAvailability,
  setAgentTotp,
  unlinkTelegram,
  SUPPORT_COOKIE,
  SUPPORT_DEVICE_COOKIE,
  SUPPORT_DEVICE_MAX_AGE,
  supportCookieOptions,
  supportCookieValue,
  supportDeviceCookieValue,
  SupportError,
} from "@/lib/support";
import { generateTotpSecret, otpauthUrl, verifyTotpCode } from "@/lib/totp";
import {
  registerTelegramBotProfile,
  sendTelegramMessage,
  telegramBotUsername,
  telegramConfigured,
  telegramLinkUrl,
} from "@/lib/telegram";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Support agent auth for /ds-support.
 * POST   {identifier, password, code?}  login (Support ID or email);
 *        linked agents on a new device get a 6-digit Telegram code
 *        (needsCode + codeSent), then resubmit with the code
 * PATCH  {action:"change-password", currentPassword, newPassword}
 *        {action:"totp-start"} -> {secret, otpauthUrl} (not saved yet)
 *        {action:"totp-confirm", secret, code} -> saves after verify
 *        {action:"totp-disable", code} -> requires a valid code
 * DELETE logout
 * GET    current agent (or null)
 */
export async function GET() {
  const agent = await getCurrentAgent();
  return NextResponse.json({
    agent: agent ? publicAgent(agent) : null,
    telegram: {
      configured: telegramConfigured(),
      username: telegramBotUsername() || null,
    },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const identifier = String(body?.identifier || "").trim();
  const blocked = enforceRateLimits([
    { key: `support-login:ip:${clientIp(req)}`, rule: { limit: 10, windowMs: 15 * 60_000 } },
    {
      key: `support-login:id:${identifier.toLowerCase()}`,
      rule: { limit: 10, windowMs: 15 * 60_000 },
    },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many login attempts. Please wait a few minutes and try again."
    );
  const deviceCookie = req.headers.get("cookie")?.match(
    new RegExp(`(?:^|;\\s*)${SUPPORT_DEVICE_COOKIE}=([^;]+)`)
  )?.[1] ?? "";
  try {
    const agent = await loginAgent({
      identifier,
      password: String(body?.password || ""),
      code: String(body?.code || ""),
      deviceCookie: decodeURIComponent(deviceCookie),
      sendTelegramCode: async (chatId, code) => {
        const sent = await sendTelegramMessage({
          chatId,
          text: `🟠 Digit Socialz Support\nYour sign-in code is ${code}\nIt expires in 5 minutes. If you did not try to sign in, tell admin now.`,
        });
        return sent.ok;
      },
    });
    const res = NextResponse.json({ ok: true, agent: publicAgent(agent) });
    res.cookies.set(
      SUPPORT_COOKIE,
      await supportCookieValue(agent),
      supportCookieOptions(req)
    );
    // Trusted device: this browser skips the Telegram code for
    // 30 days (password still required every sign-in).
    res.cookies.set(
      SUPPORT_DEVICE_COOKIE,
      await supportDeviceCookieValue(agent),
      { ...supportCookieOptions(req), maxAge: SUPPORT_DEVICE_MAX_AGE }
    );
    return res;
  } catch (e) {
    if (e instanceof SupportError) {
      return NextResponse.json(
        {
          error: e.message,
          ...(e.needsCode ? { needsCode: true } : {}),
          ...(e.codeSent ? { codeSent: true } : {}),
        },
        { status: e.status }
      );
    }
    console.error("[support] login failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Login failed. Try again." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const blocked = enforceRateLimits([
    { key: `support-auth-patch:ip:${clientIp(req)}`, rule: { limit: 60, windowMs: 60 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  const agent = await getCurrentAgent();
  if (!agent)
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || "");
  try {
    if (action === "change-password") {
      const updated = await changeAgentPassword(
        agent,
        String(body?.currentPassword || ""),
        String(body?.newPassword || "")
      );
      // Password hash keys the session: re-issue the cookie.
      const res = NextResponse.json({ ok: true, agent: publicAgent(updated) });
      res.cookies.set(
        SUPPORT_COOKIE,
        await supportCookieValue(updated),
        supportCookieOptions(req)
      );
      res.cookies.set(
        SUPPORT_DEVICE_COOKIE,
        await supportDeviceCookieValue(updated),
        { ...supportCookieOptions(req), maxAge: SUPPORT_DEVICE_MAX_AGE }
      );
      return res;
    }
    // Everything below needs a real (non-temporary) password first.
    if (agent.mustChangePassword)
      return NextResponse.json(
        { error: "Set your own password first." },
        { status: 403 }
      );
    if (action === "totp-start") {
      if (agent.totpSecret)
        return NextResponse.json(
          { error: "Two-factor is already on. Disable it first to re-enrol." },
          { status: 409 }
        );
      const secret = generateTotpSecret();
      return NextResponse.json({
        ok: true,
        secret,
        otpauthUrl: otpauthUrl(secret, agent.id),
      });
    }
    if (action === "totp-confirm") {
      const secret = String(body?.secret || "").replace(/\s+/g, "").toUpperCase();
      const code = String(body?.code || "");
      if (!secret || !(await verifyTotpCode(secret, code, false)))
        return NextResponse.json(
          { error: "That code does not match. Check the authenticator and try again." },
          { status: 400 }
        );
      const updated = await setAgentTotp(agent, secret);
      return NextResponse.json({ ok: true, agent: publicAgent(updated) });
    }
    if (action === "totp-disable") {
      if (!agent.totpSecret)
        return NextResponse.json({ ok: true, agent: publicAgent(agent) });
      const ok = await verifyTotpCode(agent.totpSecret, String(body?.code || ""));
      if (!ok)
        return NextResponse.json(
          { error: "Enter a valid 6-digit code to turn two-factor off." },
          { status: 401 }
        );
      const updated = await setAgentTotp(agent, null);
      return NextResponse.json({ ok: true, agent: publicAgent(updated) });
    }
    if (action === "telegram-link-code") {
      if (!telegramConfigured())
        return NextResponse.json(
          { error: "Telegram is not set up yet. Ask admin to finish the bot setup." },
          { status: 503 }
        );
      // Publish/refresh the "/" command menu before the agent
      // opens the bot (throttled; never blocks linking).
      void registerTelegramBotProfile().catch(() => {});
      const { code, expiresAt } = await generateTelegramLinkCode(agent);
      return NextResponse.json({
        ok: true,
        code,
        expiresAt,
        linkUrl: telegramLinkUrl(code),
        username: telegramBotUsername(),
      });
    }
    if (action === "availability") {
      const updated = await setAgentAvailability(agent.id, body?.online === true, agent.id);
      return NextResponse.json({ ok: true, agent: updated });
    }
    if (action === "telegram-unlink") {
      const updated = await unlinkTelegram(agent);
      return NextResponse.json({ ok: true, agent: updated });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) {
    if (e instanceof SupportError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Request failed." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const agent = await getCurrentAgent();
  if (agent) await logSupportAudit(agent.id, "agent_logout");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SUPPORT_COOKIE, "", { ...supportCookieOptions(req), maxAge: 0 });
  return res;
}
