import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { verifyRecipient, VtuError } from "@/lib/vtu";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const blocked = enforceRateLimits([{ key: `vtu-verify:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } }]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    const b = await req.json();
    const r = await verifyRecipient(String(b.service ?? ""), String(b.provider ?? ""), String(b.recipient ?? "").replace(/[\s-]/g, ""));
    return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Verify failed" },
      { status: e instanceof VtuError ? e.status : 400 });
  }
}
