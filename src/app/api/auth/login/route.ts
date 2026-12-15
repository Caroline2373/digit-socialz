import { NextResponse } from "next/server";
import { isDemoAuth, loginCustomer, normalizeEmail } from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/login { email, password }
 * -> { ok: true, user: { email, name? }, demo }  session cookies set
 * -> { error: "Invalid email or password." }     401 (generic on purpose)
 * -> 429 when rate limited (per-isolate, see rate-limit.ts). The
 * email+IP bucket is the credential-stuffing brake; the IP-only
 * bucket is generous because Nigerian mobile CGNAT shares IPs.
 */
const IP_RULE = { limit: 60, windowMs: 15 * 60_000 }; // 60 / IP / 15 min
const EMAIL_IP_RULE = { limit: 10, windowMs: 15 * 60_000 }; // 10 / email+IP / 15 min

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const ip = clientIp(req);
  const email = normalizeEmail(body?.email);
  const blocked = enforceRateLimits([
    { key: `login:ip:${ip}`, rule: IP_RULE },
    ...(email ? [{ key: `login:email-ip:${email}:${ip}`, rule: EMAIL_IP_RULE }] : []),
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many login attempts. Please wait a few minutes and try again."
    );
  try {
    const result = await loginCustomer(body ?? {});
    if (!result.ok)
      return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, user: result.user ?? null, demo: isDemoAuth() });
  } catch (e) {
    console.error("[auth] login failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not sign you in right now. Please try again in a moment." },
      { status: 502 }
    );
  }
}
