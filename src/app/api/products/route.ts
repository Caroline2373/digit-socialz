import { NextResponse } from "next/server";
import { listProducts, stockByVariant } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/products — public live catalog (active products only).
 * Cart/checkout use this so admin price/product edits show instantly.
 * Never includes stock secrets, only counts.
 */
export async function GET() {
  const [all, stock] = await Promise.all([listProducts(), stockByVariant()]);
  const products = all.map((p) => ({
    ...p,
    variants: p.variants.filter((v) => v.active),
  }));
  return NextResponse.json({ products, stock });
}
