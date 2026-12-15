import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { addStock } from "@/lib/store";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { logAdminAudit } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/stock { variantId, secrets: string }
 * Paste one account per block, separated by a line with just "---",
 * or one single-line code per line. Each becomes a sellable item
 * that the automated delivery hands out after payment.
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = enforceRateLimits([
    { key: `admin-stock:ip:${clientIp(req)}`, rule: { limit: 60, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    const { variantId, secrets } = await req.json();
    const blocks = String(secrets || "").includes("---")
      ? String(secrets).split(/^\s*---\s*$/m)
      : String(secrets || "").split("\n");
    const added = await addStock(variantId, blocks);
    if (added === 0) return NextResponse.json({ error: "Nothing to add — paste at least one account." }, { status: 400 });
    await logAdminAudit(req, "stock_added", `${added} item(s), variant ${String(variantId).slice(0, 80)}`);
    return NextResponse.json({ ok: true, added });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
