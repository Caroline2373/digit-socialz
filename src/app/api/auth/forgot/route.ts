import { NextResponse } from "next/server";
import { requestPasswordReset } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/forgot { email }
 * Always { ok: true } — never reveals whether an account exists.
 * Production sends a Supabase Auth recovery email to /reset-password.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { demo } = await requestPasswordReset(body?.email);
  return NextResponse.json({ ok: true, demo });
}
