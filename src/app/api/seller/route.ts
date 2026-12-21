import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import {
  createStore, deleteSellerProduct, getStoreForOwner, listSellerOrders,
  listSellerProducts, normalizeWhatsapp, ownerSellerStore, SellerSetupPendingError,
  submitApplication, updateStore, upsertSellerProduct,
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
    const prefill = { name: customer.name ?? "", email: customer.email, phone: customer.phone ?? "" };
    if (!store) return NextResponse.json({ store: null, prefill });
    const [products, orders] = await Promise.all([
      listSellerProducts(store.id), listSellerOrders(store.id)]);
    // Owner never receives their full bank account number back.
    const paidOrders = orders.filter((o) => o.status === "paid" || o.status === "fulfilled");
    const earnings = { grossKobo: paidOrders.reduce((a, o) => a + o.totalKobo, 0),
      paidOrders: paidOrders.length,
      pendingOrders: orders.filter((o) => o.status === "manual_pending" || o.status === "pending_payment").length };
    return NextResponse.json({ store: ownerSellerStore(store), products, earnings, orders: orders.map(({ platformFeeKobo: _f, sellerAmountKobo: _s, ...o }) => o), prefill });
  } catch (e) { return err(e); }
}

export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const isApplication = body.action === "create" || body.action === "application";
  const limited = enforceRateLimits([
    { key: `seller:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } },
    ...(isApplication ? [{ key: `seller-apply:${customer.id}`, rule: { limit: 5, windowMs: 60 * 60_000 } }] : []),
  ]);
  if (limited) return rateLimitedResponse(limited);
  try {
    if (body.action === "create") {
      if (body.terms !== true) throw new Error("Please accept the seller terms first.");
      const store = await createStore({ userId: customer.id, email: customer.email,
        slug: body.slug, name: String(body.name ?? ""), whatsapp: body.whatsapp ?? customer.phone ?? "",
        fullName: body.fullName ?? customer.name ?? "", phone: body.phone ?? customer.phone ?? "",
        category: body.category, description: body.description, sampleInfo: body.sampleInfo,
        bankName: body.bankName, bankAccountName: body.bankAccountName,
        bankAccountNumber: body.bankAccountNumber });
      return NextResponse.json({ store: ownerSellerStore(store) });
    }
    const store = await getStoreForOwner(customer.id);
    if (!store) throw new Error("Create your store first.");
    if (body.action === "application") {
      if (store.status !== "active" && store.status !== "suspended" && body.terms !== true)
        throw new Error("Please accept the seller terms first.");
      const updated = await submitApplication(store, body);
      return NextResponse.json({ store: ownerSellerStore(updated) });
    }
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
        // Description is part of the reviewed application.
        whatsapp: normalizeWhatsapp(body.whatsapp ?? store.whatsapp),
        colour, logo_url: logoUrl, custom_domain: customDomain,
      });
      return NextResponse.json({ store: ownerSellerStore(updated) });
    }
    if (body.action === "product") return NextResponse.json({ product: await upsertSellerProduct(store, body.product ?? {}) });
    if (body.action === "deleteProduct") { await deleteSellerProduct(store, String(body.id)); return NextResponse.json({ ok: true }); }
    if (body.action === "orderStatus") {
      if (store.status !== "active") throw new Error("Orders open after your store is approved.");
      const { sbUpdate } = await import("@/lib/supabase");
      if (!["fulfilled", "cancelled", "manual_pending"].includes(body.status)) throw new Error("Invalid status.");
      const rows = await sbUpdate("seller_orders", { id: `eq.${body.id}`, store_id: `eq.${store.id}`, ...(body.status === "cancelled" ? { status: "neq.cancelled" } : {}) },
        { status: body.status, updated_at: new Date().toISOString() });
      if (body.status === "cancelled" && rows[0]) {
        const { restoreSellerStock } = await import("@/lib/seller-stores");
        await restoreSellerStock(rows[0].product_id ?? null, Number(rows[0].quantity) || 0);
      }
      return NextResponse.json({ ok: true });
    }
    throw new Error("Unknown action.");
  } catch (e) { return err(e); }
}
