import { NextResponse } from "next/server";
import { isDemoAuth, signupCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/signup { name?, email, password }
 * -> { ok: true, user: { email, name? }, demo }            session cookies set
 * -> { ok: true, needsConfirmation: true, user, demo }     confirm email first
 * -> { error } with 400/409/429/502
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await signupCustomer(body ?? {});
  if (!result.ok)
    return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({
    ok: true,
    user: result.user ?? null,
    ...(result.needsConfirmation ? { needsConfirmation: true } : {}),
    demo: isDemoAuth(),
  });
}
