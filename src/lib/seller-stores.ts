import { isSupabaseConfigured, sbDelete, sbInsert, sbRpc, sbSelect, sbUpdate, SupabaseError } from "./supabase";
import { cleanEnv } from "./supabase";
import { sendPlainEmail } from "./notify";

/** Store Builder: seller stores on name.digitsocialz.com.ng.
 * Server-only. Degrades to setup-pending before seller-stores.sql. */
export const SELLER_STORE_VERSION = 3; // 1 free stores, 2 payments, 3 plans
export const FREE_PRODUCT_LIMIT = 10;
export const PLAN_PRICES_KOBO = { pro: 300_000, premium: 750_000 } as const;
export const PLATFORM_FEE_PERCENT = 5;
export const RESERVED_SLUGS = new Set(["www","admin","support","api","shop","store","stores","seller","sellers","account","login","signup","checkout","cart","wallet","services","ds-control","ds-support","mail","ftp","blog","help","about","contact","terms","privacy","digit","digitsocialz","paystack","webhook","static","assets","cdn","app","dashboard","control","official","system","root","null","undefined"]);

export type SellerPlan = "free" | "pro" | "premium";
export interface SellerStore {
  id: string; ownerUserId: string; ownerEmail: string; slug: string; name: string;
  tagline: string; description: string; whatsapp: string; logoUrl: string; colour: string;
  plan: SellerPlan; effectivePlan: SellerPlan; planExpiresAt: string | null;
  status: "active" | "suspended"; customDomain: string; prioritySupport: boolean;
  paystackSubaccount: string; viewCount: number; orderClickCount: number; createdAt: string;
}
export interface SellerProduct {
  id: string; storeId: string; name: string; description: string; priceKobo: number;
  stock: number | null; imageUrl: string; active: boolean; createdAt: string;
}
export interface SellerOrder {
  id: string; ref: string; storeId: string; productName: string; quantity: number;
  totalKobo: number; platformFeeKobo: number; sellerAmountKobo: number;
  customerName: string; customerEmail: string; customerPhone: string;
  status: string; paymentReference: string; createdAt: string;
}
export class SellerSetupPendingError extends Error {}
export const SELLER_SETUP_MSG = "Store Builder is being set up. Please try again shortly or contact support.";

export function isSellerSetupError(e: unknown): boolean {
  if (!isSupabaseConfigured()) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return /seller_(stores|products|orders|plan_payments)/.test(msg) &&
    /(does not exist|not find|schema cache|42P01|PGRST205|404|permission denied|42501)/i.test(msg);
}
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  if (!isSupabaseConfigured()) throw new SellerSetupPendingError(SELLER_SETUP_MSG);
  try { return await fn(); } catch (e) {
    if (isSellerSetupError(e)) throw new SellerSetupPendingError(SELLER_SETUP_MSG);
    throw e;
  }
}
export async function sellerStoresReady(): Promise<boolean | null> {
  if (!isSupabaseConfigured()) return null;
  try { await sbSelect("seller_stores", { select: "id", limit: "1" }); return true; }
  catch { return false; }
}
/** Health diagnostic: ready flag + sanitised error code only
 * (e.g. 42501 permission denied = grants missing, PGRST205 =
 * table not in schema cache). Never returns messages/secrets. */
export async function sellerStoresStatus(): Promise<{ ready: boolean | null; errorCode: string | null }> {
  if (!isSupabaseConfigured()) return { ready: null, errorCode: null };
  try { await sbSelect("seller_stores", { select: "id", limit: "1" }); return { ready: true, errorCode: null }; }
  catch (e) {
    const code = e instanceof SupabaseError ? (e.code ?? String(e.status ?? "")) : "";
    return { ready: false, errorCode: /^[A-Za-z0-9_]{1,12}$/.test(code) ? code : "unknown" };
  }
}
export const validSlug = (s: string) => /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(s) && !RESERVED_SLUGS.has(s);
export const normalizeSlug = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
export const normalizeWhatsapp = (v: unknown) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.startsWith("0") && d.length === 11) d = "234" + d.slice(1);
  return d;
};
const effective = (plan: SellerPlan, exp: string | null): SellerPlan =>
  plan === "free" || (exp && new Date(exp).getTime() > Date.now()) ? plan : "free";
const mapStore = (r: any): SellerStore => ({
  id: r.id, ownerUserId: r.owner_user_id, ownerEmail: r.owner_email, slug: r.slug, name: r.name,
  tagline: r.tagline ?? "", description: r.description ?? "", whatsapp: r.whatsapp ?? "",
  logoUrl: r.logo_url ?? "", colour: /^#[0-9a-f]{6}$/i.test(r.colour ?? "") ? r.colour : "#f97316",
  plan: r.plan, effectivePlan: effective(r.plan, r.plan_expires_at), planExpiresAt: r.plan_expires_at,
  status: r.status, customDomain: r.custom_domain ?? "", prioritySupport: Boolean(r.priority_support),
  paystackSubaccount: r.paystack_subaccount ?? "", viewCount: Number(r.view_count ?? 0),
  orderClickCount: Number(r.order_click_count ?? 0), createdAt: r.created_at,
});
const mapProduct = (r: any): SellerProduct => ({
  id: r.id, storeId: r.store_id, name: r.name, description: r.description ?? "",
  priceKobo: Number(r.price_kobo), stock: r.stock === null ? null : Number(r.stock),
  imageUrl: r.image_url ?? "", active: Boolean(r.active), createdAt: r.created_at,
});
const mapOrder = (r: any): SellerOrder => ({
  id: r.id, ref: r.ref, storeId: r.store_id, productName: r.product_name, quantity: r.quantity,
  totalKobo: Number(r.total_kobo), platformFeeKobo: Number(r.platform_fee_kobo),
  sellerAmountKobo: Number(r.seller_amount_kobo), customerName: r.customer_name ?? "",
  customerEmail: r.customer_email ?? "", customerPhone: r.customer_phone ?? "",
  status: r.status, paymentReference: r.payment_reference ?? "", createdAt: r.created_at,
});

export async function getStoreBySlug(slug: string): Promise<SellerStore | null> {
  return guard(async () => {
    const rows = await sbSelect("seller_stores", { slug: `eq.${normalizeSlug(slug)}`, limit: "1" });
    return rows[0] ? mapStore(rows[0]) : null;
  });
}
export async function getStoreByDomain(domain: string): Promise<SellerStore | null> {
  return guard(async () => {
    const rows = await sbSelect("seller_stores", { custom_domain: `eq.${domain.toLowerCase()}`, limit: "1" });
    const s = rows[0] ? mapStore(rows[0]) : null;
    return s && s.effectivePlan === "premium" ? s : null;
  });
}
export async function getStoreForOwner(userId: string): Promise<SellerStore | null> {
  return guard(async () => {
    const rows = await sbSelect("seller_stores", { owner_user_id: `eq.${userId}`, limit: "1" });
    return rows[0] ? mapStore(rows[0]) : null;
  });
}
export async function createStore(input: { userId: string; email: string; slug: string; name: string; whatsapp: string }) {
  const slug = normalizeSlug(input.slug);
  if (!validSlug(slug)) throw new Error("Choose a store name with 3–30 letters, numbers or hyphens. Reserved names are not allowed.");
  if (await getStoreForOwner(input.userId)) throw new Error("You already have a store.");
  if (await getStoreBySlug(slug)) throw new Error("That store name is taken. Try another.");
  return guard(async () => {
    try {
      const rows = await sbInsert("seller_stores", [{
        owner_user_id: input.userId, owner_email: input.email, slug,
        name: input.name.trim().slice(0, 80), whatsapp: normalizeWhatsapp(input.whatsapp),
        terms_accepted_at: new Date().toISOString(),
      }]);
      return mapStore(rows[0]);
    } catch (e) {
      if (e instanceof SupabaseError && (e.code === "23505" || /duplicate|unique/i.test(e.message)))
        throw new Error("That store name is taken. Try another.");
      throw e;
    }
  });
}
export async function updateStore(store: SellerStore, patch: Record<string, unknown>) {
  return guard(async () => {
    const rows = await sbUpdate("seller_stores", { id: `eq.${store.id}` },
      { ...patch, updated_at: new Date().toISOString() });
    return mapStore(rows[0]);
  });
}
export async function listSellerProducts(storeId: string, activeOnly = false): Promise<SellerProduct[]> {
  return guard(async () => {
    const q: Record<string, string> = { store_id: `eq.${storeId}`, order: "created_at.desc", limit: "200" };
    if (activeOnly) q.active = "eq.true";
    return (await sbSelect("seller_products", q)).map(mapProduct);
  });
}
export async function upsertSellerProduct(store: SellerStore, input: any): Promise<SellerProduct> {
  const name = String(input.name ?? "").trim().slice(0, 120);
  const priceKobo = Math.round(Number(input.priceNgn) * 100);
  if (!name) throw new Error("Product name is required.");
  if (!Number.isFinite(priceKobo) || priceKobo < 0 || priceKobo > 100_000_000_00) throw new Error("Enter a valid price.");
  const stockRaw = input.stock === "" || input.stock === null || input.stock === undefined ? null : Math.floor(Number(input.stock));
  if (stockRaw !== null && (!Number.isFinite(stockRaw) || stockRaw < 0)) throw new Error("Stock must be 0 or more, or blank for unlimited.");
  const imageUrl = String(input.imageUrl ?? "").trim().slice(0, 500);
  if (imageUrl && !/^https:\/\//.test(imageUrl)) throw new Error("Product photo must be an https image link.");
  const row = { store_id: store.id, name, description: String(input.description ?? "").slice(0, 1000),
    price_kobo: priceKobo, stock: stockRaw, image_url: imageUrl, active: input.active !== false,
    updated_at: new Date().toISOString() };
  return guard(async () => {
    if (input.id) {
      const rows = await sbUpdate("seller_products", { id: `eq.${input.id}`, store_id: `eq.${store.id}` }, row);
      if (!rows[0]) throw new Error("Product not found.");
      return mapProduct(rows[0]);
    }
    if (store.effectivePlan === "free") {
      const existing = await listSellerProducts(store.id);
      if (existing.length >= FREE_PRODUCT_LIMIT)
        throw new Error(`Free stores can list ${FREE_PRODUCT_LIMIT} products. Upgrade to Pro for unlimited products.`);
    }
    return mapProduct((await sbInsert("seller_products", [row]))[0]);
  });
}
export async function deleteSellerProduct(store: SellerStore, id: string) {
  return guard(() => sbDelete("seller_products", { id: `eq.${id}`, store_id: `eq.${store.id}` }));
}
export async function listSellerOrders(storeId: string): Promise<SellerOrder[]> {
  return guard(async () => (await sbSelect("seller_orders",
    { store_id: `eq.${storeId}`, order: "created_at.desc", limit: "100" })).map(mapOrder));
}
export async function bumpStoreCounter(storeId: string, kind: "view" | "order") {
  try { await sbRpc("seller_store_counter", { p_store: storeId, p_kind: kind }); } catch { /* analytics never break storefront */ }
}
const ref = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export async function createSellerOrder(store: SellerStore, input: any) {
  const products = await listSellerProducts(store.id, true);
  const product = products.find((p) => p.id === input.productId);
  if (!product) throw new Error("That product is no longer available.");
  const quantity = Math.min(99, Math.max(1, Math.floor(Number(input.quantity) || 1)));
  if (product.stock !== null && product.stock < quantity) throw new Error("Not enough stock for that quantity.");
  const totalKobo = product.priceKobo * quantity;
  const fee = Math.round((totalKobo * PLATFORM_FEE_PERCENT) / 100);
  const payOnline = input.payOnline === true && totalKobo > 0;
  const orderRef = ref("sord");
  const order = await guard(async () => mapOrder((await sbInsert("seller_orders", [{
    ref: orderRef, store_id: store.id, product_id: product.id, product_name: product.name,
    quantity, unit_price_kobo: product.priceKobo, total_kobo: totalKobo,
    platform_fee_kobo: fee, seller_amount_kobo: totalKobo - fee,
    customer_name: String(input.customerName ?? "").slice(0, 80),
    customer_email: String(input.customerEmail ?? "").trim().toLowerCase().slice(0, 160),
    customer_phone: normalizeWhatsapp(input.customerPhone),
    status: payOnline ? "pending_payment" : "manual_pending",
    payment_reference: payOnline ? orderRef : "",
  }]))[0]));
  await bumpStoreCounter(store.id, "order");
  // Notify seller by email (best effort; WhatsApp link is returned too).
  sendPlainEmail({ to: store.ownerEmail, subject: `New order on ${store.name}: ${product.name}`,
    body: `New order ${order.ref}\n${quantity} × ${product.name}\nTotal: ₦${(totalKobo / 100).toLocaleString("en-GB")}\nStatus: ${order.status}\nCustomer: ${order.customerName} ${order.customerPhone}` }).catch(() => {});
  return { order, product };
}

/** Paystack initialize for a seller order. Split only when the store
 * has a configured subaccount; otherwise money is held as recorded
 * pending/manual accounting — we never silently keep unaccounted funds:
 * without subaccount we refuse online payment and order stays manual. */
export async function initializeSellerPayment(store: SellerStore, order: SellerOrder, callbackUrl: string) {
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (!key) throw new Error("Online payment is not configured yet. Please order on WhatsApp instead.");
  if (!store.paystackSubaccount)
    throw new Error("This store has not finished online-payment setup. Please order on WhatsApp instead.");
  if (!order.customerEmail) throw new Error("Enter your email to pay online.");
  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email: order.customerEmail, amount: order.totalKobo, currency: "NGN",
      reference: order.ref, callback_url: callbackUrl, subaccount: store.paystackSubaccount,
      bearer: "subaccount", transaction_charge: order.platformFeeKobo,
      metadata: { purpose: "seller_order", store_slug: store.slug, order_ref: order.ref } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.status) throw new Error(json.message || "Payment could not start. Please order on WhatsApp.");
  return json.data.authorization_url as string;
}
export async function confirmSellerPayment(reference: string): Promise<boolean> {
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (!key || !reference.startsWith("sord_")) return false;
  const rows = await guard(() => sbSelect("seller_orders", { ref: `eq.${reference}`, limit: "1" }));
  if (!rows[0]) return false;
  const order = mapOrder(rows[0]);
  if (order.status === "paid" || order.status === "fulfilled") return true;
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  const json = await res.json().catch(() => ({}));
  const d = json.data;
  if (!json.status || d?.status !== "success" || Number(d.amount) !== order.totalKobo || d.currency !== "NGN")
    return false;
  await guard(() => sbUpdate("seller_orders", { ref: `eq.${reference}` },
    { status: "paid", updated_at: new Date().toISOString() }));
  return true;
}
export async function listAllStores(): Promise<(SellerStore & { productCount: number })[]> {
  return guard(async () => {
    const rows = await sbSelect("seller_stores", { order: "created_at.desc", limit: "200" });
    const out = [];
    for (const r of rows) {
      const s = mapStore(r);
      const ps = await sbSelect("seller_products", { store_id: `eq.${s.id}`, select: "id" }).catch(() => []);
      out.push({ ...s, productCount: ps.length });
    }
    return out;
  });
}
export async function adminSetStoreStatus(id: string, status: "active" | "suspended") {
  return guard(() => sbUpdate("seller_stores", { id: `eq.${id}` }, { status, updated_at: new Date().toISOString() }));
}
export async function applyPlanPayment(store: SellerStore, plan: "pro" | "premium", method: "wallet" | "paystack", paymentRef: string) {
  const amountKobo = PLAN_PRICES_KOBO[plan];
  await guard(() => sbInsert("seller_plan_payments", [{
    ref: paymentRef, store_id: store.id, plan, amount_kobo: amountKobo, method, status: "paid",
  }]).catch((e) => { if (!/duplicate|unique/i.test(e.message)) throw e; }));
  const base = store.planExpiresAt && new Date(store.planExpiresAt).getTime() > Date.now() && store.effectivePlan === plan
    ? new Date(store.planExpiresAt).getTime() : Date.now();
  const expires = new Date(base + 30 * 24 * 3600 * 1000).toISOString();
  return updateStore(store, { plan, plan_expires_at: expires, priority_support: plan === "premium" });
}
export const planPaymentRef = () => ref("splan");
