import { NextResponse } from "next/server";
import { listProducts, stockByVariant } from "@/lib/store";
import { publicProduct } from "@/lib/data";
import { getCurrentCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/products — live catalog (active products only).
 * Sign-in required: browsing products/prices is members-only, so this
 * API enforces the same wall as /shop (cart/checkout use it after
 * login so admin price/product edits show instantly).
 * Never includes stock secrets, only counts.
 */
export async function GET() {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json(
      { error: "Sign in to browse products." },
      { status: 401 }
    );
  const [all, stock] = await Promise.all([listProducts(), stockByVariant()]);
  const products = all.map((p) => ({
    ...publicProduct(p),
    variants: p.variants.filter((v) => v.active),
  }));
  return NextResponse.json({ products, stock });
}
