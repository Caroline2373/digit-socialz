import { NextResponse } from "next/server";
import { resetPasswordWithToken } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/reset { accessToken, password }
 * accessToken comes from the recovery-email link fragment and is used
 * once, server-side, to set the new password via Supabase Auth.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await resetPasswordWithToken(body?.accessToken, body?.password);
  if (!result.ok)
    return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
