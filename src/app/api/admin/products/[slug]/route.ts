import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { deleteProduct, updateProduct } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * PUT/PATCH /api/admin/products/[slug] -> edit product/plans/prices,
 *   toggle active/featured (partial PATCH works, e.g. { active:false })
 * DELETE    /api/admin/products/[slug] -> delete product + unsold stock
 * Auth-gated. Changes reflect on home/shop/product pages immediately.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { slug } = await params;
    const product = await updateProduct(slug, await req.json());
    return NextResponse.json({ ok: true, product });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed";
    return NextResponse.json({ error: msg }, { status: msg === "Product not found." ? 404 : 400 });
  }
}

export const PATCH = PUT;

export async function DELETE(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { slug } = await params;
    await deleteProduct(slug);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed";
    return NextResponse.json({ error: msg }, { status: msg === "Product not found." ? 404 : 400 });
  }
}
