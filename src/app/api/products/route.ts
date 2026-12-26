import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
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
 *
 * Pagination: optional ?limit=&offset= (clamped server-side).
 * Default is the whole catalog — it is small/admin-managed and the
 * cart needs every plan for variant lookup, so no UI pages it.
 * Caching: deliberately private/no-store. Prices and stock must be
 * fresh (admin edits + stock counts), the response is behind the
 * sign-in wall, and a shared/CDN cache could leak the members-only
 * catalog or serve stale prices. Static assets are CDN-cached by
 * the platform; this payload is small and DB-indexed instead.
 */
export async function GET(req: Request) {
  const sectionGate = await sectionApiGate("products"); if (sectionGate) return sectionGate;
  try {
    const customer = await getCurrentCustomer({ allowRefresh: true });
    if (!customer)
      return NextResponse.json(
        { error: "Sign in to browse products." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    const params = new URL(req.url).searchParams;
    const paged = params.has("limit") || params.has("offset");
    const limit = paged ? Number(params.get("limit")) || undefined : undefined;
    const offset = paged ? Number(params.get("offset")) || 0 : undefined;
    const [all, stock] = await Promise.all([
      listProducts({ limit, offset }), stockByVariant(),
    ]);
    const products = all.map((p) => ({
      ...publicProduct(p),
      variants: p.variants.filter((v) => v.active),
    }));
    return NextResponse.json(
      {
        products, stock,
        ...(paged
          ? { pagination: { limit: limit ?? products.length, offset: offset ?? 0, returned: products.length } }
          : {}),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    console.error("[products] GET failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not load products right now. Please refresh in a moment." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
