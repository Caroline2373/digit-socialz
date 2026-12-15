import { NextResponse } from "next/server";
import {
  adminCookieOptions,
  adminCookieValue,
  checkPassword,
  isAdminConfigured,
} from "@/lib/admin-auth";
import {
  isTotpConfigured,
  totpSecretFromEnv,
  verifyRecoveryCode,
  verifyTotpCode,
} from "@/lib/totp";
import { turnstileConfigured, verifyTurnstile } from "@/lib/turnstile";
import { logAdminAudit } from "@/lib/admin-audit";
import { sendAdminAlertEmail } from "@/lib/notify";
import { SITE_NAME } from "@/lib/data";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// One shared admin password + optional TOTP: brute-force brake
// (per-isolate). Every attempt — password, code, captcha — counts.
const IP_RULE = { limit: 10, windowMs: 15 * 60_000 }; // 10 / IP / 15 min

export async function POST(req: Request) {
  const blocked = enforceRateLimits([
    { key: `admin-login:ip:${clientIp(req)}`, rule: IP_RULE },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many login attempts. Please wait a few minutes and try again."
    );
  if (!isAdminConfigured())
    return NextResponse.json(
      { error: "Admin password not configured. Set ADMIN_PASSWORD in the host environment variables and redeploy." },
      { status: 503 }
    );

  const body = await req.json().catch(() => ({}));
  const password = String(body?.password || "");
  const code = String(body?.code || "");

  // Turnstile: when keys are configured the check is mandatory and
  // fails closed (production included). Unconfigured = demo/local
  // bypass, same rule as sign-up.
  if (turnstileConfigured()) {
    const host = req.headers.get("host") || "";
    const siteHost = (() => {
      try { return new URL(process.env.NEXT_PUBLIC_SITE_URL || "").hostname; }
      catch { return ""; }
    })();
    const verdict = await verifyTurnstile(body?.turnstileToken, clientIp(req), {
      expectedAction: "admin-login",
      expectedHostnames: [host, siteHost].filter(Boolean),
    });
    if (!verdict.ok) {
      await logAdminAudit(req, "admin_login_failed", "captcha");
      return NextResponse.json(
        { error: "Security check failed. Please complete it and try again." },
        { status: 403 }
      );
    }
  }

  if (!checkPassword(password)) {
    await logAdminAudit(req, "admin_login_failed", "password");
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }

  if (isTotpConfigured()) {
    const ok =
      (await verifyTotpCode(totpSecretFromEnv(), code)) ||
      (await verifyRecoveryCode(code));
    if (!ok) {
      await logAdminAudit(req, "admin_login_failed", "two-factor code");
      return NextResponse.json(
        {
          error: code
            ? "That 6-digit code is not valid. Check your authenticator app and try again."
            : "Enter the 6-digit code from your authenticator app.",
          needsCode: true,
        },
        { status: 401 }
      );
    }
  }

  await logAdminAudit(
    req,
    "admin_login_success",
    isTotpConfigured() ? "password + two-factor" : "password only (2FA not set up)"
  );
  // Best-effort alert; never blocks the login.
  void sendAdminAlertEmail(
    `${SITE_NAME} admin login`,
    [
      `Someone just signed in to the ${SITE_NAME} admin dashboard (/ds-control).`,
      `Time: ${new Date().toISOString()}`,
      `Two-factor: ${isTotpConfigured() ? "yes" : "not set up yet"}`,
      "",
      "If this was not you, change ADMIN_PASSWORD in Cloudflare immediately and check the audit log in the dashboard.",
    ].join("\n")
  ).catch(() => {});

  const res = NextResponse.json({ ok: true });
  res.cookies.set("admin_session", await adminCookieValue(), adminCookieOptions(req));
  return res;
}
