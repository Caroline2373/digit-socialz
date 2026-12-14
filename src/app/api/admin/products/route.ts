import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { createProduct, listProducts, stockByVariant } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Admin product management (auth-gated, same session as /admin).
 * GET  /api/admin/products  -> all products incl. inactive + stock counts
 * POST /api/admin/products  -> create product { name, category, ..., variants[] }
 * With Supabase env vars set these write to Supabase products/variants
 * (service-role key, server-side only); otherwise the demo store.
 */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [products, stock] = await Promise.all([listProducts({ includeInactive: true }), stockByVariant()]);
  return NextResponse.json({ products, stock });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const product = await createProduct(await req.json());
    return NextResponse.json({ ok: true, product }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
