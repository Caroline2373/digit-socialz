import { NextResponse } from "next/server";
import { logoutCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST /api/auth/logout -> { ok: true }; clears all auth cookies. */
export async function POST() {
  await logoutCustomer();
  return NextResponse.json({ ok: true });
}
