import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { createProduct, listProducts, stockByVariant } from "@/lib/store";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { logAdminAudit } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";

/**
 * Admin product management (auth-gated, same session as /ds-control).
 * GET  /api/admin/products  -> all products incl. inactive + stock counts
 * POST /api/admin/products  -> create product { name, category, ..., variants[] }
 * With Supabase env vars set these write to Supabase products/variants
 * (service-role key, server-side only); otherwise the demo store.
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    // Optional ?limit=&offset=; default whole catalog (the admin
    // product manager edits it as one list).
    const params = new URL(req.url).searchParams;
    const limit = params.has("limit") ? Number(params.get("limit")) || undefined : undefined;
    const offset = params.has("offset") ? Number(params.get("offset")) || 0 : undefined;
    const [products, stock] = await Promise.all([
      listProducts({ includeInactive: true, limit, offset }), stockByVariant(),
    ]);
    return NextResponse.json(
      { products, stock },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    console.error("[admin/products] GET failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not load products right now." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = enforceRateLimits([
    { key: `admin-products:ip:${clientIp(req)}`, rule: { limit: 120, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    const product = await createProduct(await req.json());
    await logAdminAudit(req, "product_created", `${product.name} (${product.slug})`);
    return NextResponse.json({ ok: true, product }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
