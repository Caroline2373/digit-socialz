import { NextResponse } from "next/server";
import { resetPasswordWithToken } from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/reset { accessToken, password }
 * accessToken comes from the recovery-email link fragment and is used
 * once, server-side, to set the new password via Supabase Auth.
 * Rate limited per IP (per-isolate) against token guessing.
 */
const IP_RULE = { limit: 20, windowMs: 15 * 60_000 }; // 20 / IP / 15 min

export async function POST(req: Request) {
  const blocked = enforceRateLimits([
    { key: `reset:ip:${clientIp(req)}`, rule: IP_RULE },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many attempts. Please wait a few minutes and try again."
    );
  const body = await req.json().catch(() => ({}));
  try {
    const result = await resetPasswordWithToken(body?.accessToken, body?.password);
    if (!result.ok)
      return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[auth] reset failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not reset your password right now. Please try again in a moment." },
      { status: 502 }
    );
  }
}
