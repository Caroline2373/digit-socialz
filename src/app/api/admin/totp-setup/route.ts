import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  generateTotpSecret,
  isTotpConfigured,
  otpauthUrl,
  verifyTotpCode,
} from "@/lib/totp";
import { logAdminAudit } from "@/lib/admin-audit";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Two-factor setup, only while ADMIN_TOTP_SECRET is unset and only
 * for a signed-in admin:
 *  POST { action: "generate" }        -> { secret, otpauthUrl }
 *  POST { action: "verify", secret, code } -> { ok } test code check
 * The generated secret is returned once to the signed-in admin and
 * never stored or logged server-side; it becomes real only when
 * the owner pastes it into the ADMIN_TOTP_SECRET host secret.
 */
export async function POST(req: Request) {
  if (!(await isAdmin()))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = enforceRateLimits([
    { key: `admin-totp-setup:ip:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  if (isTotpConfigured())
    return NextResponse.json(
      { error: "Two-factor is already enabled. Clear ADMIN_TOTP_SECRET in the host to reset it." },
      { status: 409 }
    );

  const body = await req.json().catch(() => ({}));
  if (body?.action === "generate") {
    const secret = generateTotpSecret();
    await logAdminAudit(req, "admin_2fa_setup_started");
    return NextResponse.json(
      { ok: true, secret, otpauthUrl: otpauthUrl(secret) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }
  if (body?.action === "verify") {
    const ok = await verifyTotpCode(
      String(body?.secret || ""),
      String(body?.code || ""),
      false // test only — do not consume the code
    );
    if (ok) await logAdminAudit(req, "admin_2fa_setup_verified");
    return NextResponse.json(
      ok
        ? { ok: true }
        : { error: "That code does not match. Check the app entry and try the current code." },
      { status: ok ? 200 : 400, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
