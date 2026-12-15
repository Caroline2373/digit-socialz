import { NextResponse } from "next/server";
import { logoutCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST /api/auth/logout -> { ok: true }; clears all auth cookies. */
export async function POST() {
  try {
    await logoutCustomer();
  } catch (e) {
    // Cookies are cleared best-effort inside logoutCustomer; a
    // failure must still answer JSON, never an HTML 500.
    console.error("[auth] logout failed:", e instanceof Error ? e.message : e);
  }
  return NextResponse.json({ ok: true });
}
