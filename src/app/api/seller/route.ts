import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import {
  createStore, deleteSellerProduct, getStoreForOwner, listSellerOrders,
  listSellerProducts, normalizeWhatsapp, SellerSetupPendingError, updateStore,
  upsertSellerProduct,
} from "@/lib/seller-stores";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
const err = (e: unknown) => e instanceof SellerSetupPendingError
  ? NextResponse.json({ error: e.message, setupPending: true }, { status: 503 })
  : NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 400 });

export async function GET() {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    const store = await getStoreForOwner(customer.id);
    if (!store) return NextResponse.json({ store: null });
    const [products, orders] = await Promise.all([
      listSellerProducts(store.id), listSellerOrders(store.id)]);
    return NextResponse.json({ store, products, orders });
  } catch (e) { return err(e); }
}

export async function POST(req: Request) {
  const limited = enforceRateLimits([{ key: `seller:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } }]);
  if (limited) return rateLimitedResponse(limited);
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "create") {
      if (body.terms !== true) throw new Error("Please accept the seller terms first.");
      const store = await createStore({ userId: customer.id, email: customer.email,
        slug: body.slug, name: String(body.name ?? customer.name ?? ""), whatsapp: body.whatsapp ?? customer.phone ?? "" });
      return NextResponse.json({ store });
    }
    const store = await getStoreForOwner(customer.id);
    if (!store) throw new Error("Create your store first.");
    if (store.status === "suspended") throw new Error("Your store is suspended. Contact support.");
    if (body.action === "update") {
      const colour = /^#[0-9a-f]{6}$/i.test(body.colour ?? "") ? body.colour : store.colour;
      const logoUrl = String(body.logoUrl ?? "").trim().slice(0, 500);
      if (logoUrl && !/^https:\/\//.test(logoUrl)) throw new Error("Logo must be an https image link.");
      let customDomain = store.customDomain;
      if (typeof body.customDomain === "string") {
        const d = body.customDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (d && store.effectivePlan !== "premium") throw new Error("Custom domain is a Premium feature.");
        if (d && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) throw new Error("Enter a valid domain, for example yourshop.com.ng.");
        customDomain = d;
      }
      const updated = await updateStore(store, {
        name: String(body.name ?? store.name).slice(0, 80),
        tagline: String(body.tagline ?? "").slice(0, 140),
        description: String(body.description ?? "").slice(0, 1000),
        whatsapp: normalizeWhatsapp(body.whatsapp ?? store.whatsapp),
        colour, logo_url: logoUrl, custom_domain: customDomain,
      });
      return NextResponse.json({ store: updated });
    }
    if (body.action === "product") return NextResponse.json({ product: await upsertSellerProduct(store, body.product ?? {}) });
    if (body.action === "deleteProduct") { await deleteSellerProduct(store, String(body.id)); return NextResponse.json({ ok: true }); }
    if (body.action === "orderStatus") {
      const { sbUpdate } = await import("@/lib/supabase");
      if (!["fulfilled", "cancelled", "manual_pending"].includes(body.status)) throw new Error("Invalid status.");
      await sbUpdate("seller_orders", { id: `eq.${body.id}`, store_id: `eq.${store.id}` },
        { status: body.status, updated_at: new Date().toISOString() });
      return NextResponse.json({ ok: true });
    }
    throw new Error("Unknown action.");
  } catch (e) { return err(e); }
}
