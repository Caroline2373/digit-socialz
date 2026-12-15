import { NextResponse } from "next/server";
import { normalizeEmail, requestPasswordReset } from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/forgot { email }
 * Always { ok: true } — never reveals whether an account exists.
 * Production sends a Supabase Auth recovery email to /reset-password.
 * Rate limited (per-isolate) so this cannot spam reset emails at an
 * address; the 429 is identical whether or not the account exists.
 */
const IP_RULE = { limit: 20, windowMs: 60 * 60_000 }; // 20 / IP / hour
const EMAIL_RULE = { limit: 3, windowMs: 60 * 60_000 }; // 3 / email / hour

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(body?.email);
  const blocked = enforceRateLimits([
    { key: `forgot:ip:${clientIp(req)}`, rule: IP_RULE },
    ...(email ? [{ key: `forgot:email:${email}`, rule: EMAIL_RULE }] : []),
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many password-reset requests. Please wait a while and try again."
    );
  try {
    const { demo } = await requestPasswordReset(body?.email);
    return NextResponse.json({ ok: true, demo });
  } catch (e) {
    // Still generic success: a failure here must not become an
    // account-existence oracle, and the customer can retry.
    console.error("[auth] forgot failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: true, demo: false });
  }
}
