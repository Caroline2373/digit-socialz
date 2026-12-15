import { NextResponse } from "next/server";
import { isDemoAuth, loginCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/login { email, password }
 * -> { ok: true, user: { email, name? }, demo }  session cookies set
 * -> { error: "Invalid email or password." }     401 (generic on purpose)
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await loginCustomer(body ?? {});
  if (!result.ok)
    return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, user: result.user ?? null, demo: isDemoAuth() });
}
