import { isSupabaseConfigured, sbDelete, sbInsert, sbRpc, sbSelect, sbUpdate, SupabaseError } from "./supabase";
import { cleanEnv } from "./supabase";
import { sendAdminAlertEmail, sendPlainEmail } from "./notify";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { assertPaystackMode, parsePaystackMetadata, paystackDomainOk } from "./payments";
import { claimVaultUnits } from "./seller-vault";

/** Store Builder: seller stores on name.digitsocialz.com.ng.
 * Server-only. Degrades to setup-pending before seller-stores.sql. */
export const SELLER_STORE_VERSION = 12; // 12 = platform Paystack checkout + earnings ledger, premium storefront
export const PLAN_PRODUCT_LIMITS: Record<SellerPlan, number | null> = { free: 5, pro: 20, premium: null };
export const FREE_PRODUCT_LIMIT = PLAN_PRODUCT_LIMITS.free;
export const CREATION_FEE_KOBO = 100_000; // ₦1,000 one-time, before approval/opening
export const PLAN_GRACE_DAYS = 7;
const CREATION_FEE_LAUNCH = Date.parse("2026-12-21T00:00:00+01:00");
export const planLabel = (plan: SellerPlan) => plan === "premium" ? "Max" : plan === "pro" ? "Pro" : "Free";
export const PLAN_PRICES_KOBO = { pro: 300_000, premium: 750_000 } as const;
export const PLATFORM_FEE_PERCENT = 5;
export const RESERVED_SLUGS = new Set(["www","admin","support","api","shop","store","stores","seller","sellers","account","login","signup","checkout","cart","wallet","services","ds-control","ds-support","mail","ftp","blog","help","about","contact","terms","privacy","digit","digitsocialz","paystack","webhook","static","assets","cdn","app","dashboard","control","official","system","root","null","undefined"]);

export type SellerPlan = "free" | "pro" | "premium";
/** active = approved and open. New/legacy stores start pending. */
export type SellerStatus = "pending" | "active" | "rejected" | "suspended";
export interface SellerStore {
  id: string; ownerUserId: string; ownerEmail: string; slug: string; name: string;
  tagline: string; description: string; whatsapp: string; logoUrl: string; colour: string;
  plan: SellerPlan; effectivePlan: SellerPlan; planExpiresAt: string | null;
  status: SellerStatus; customDomain: string; prioritySupport: boolean;
  fullName: string; phone: string; category: string; sampleInfo: string;
  bankName: string; bankAccountName: string; bankAccountNumber: string;
  applicationSubmittedAt: string | null; reviewedAt: string | null; rejectionReason: string;
  paystackSubaccount: string; viewCount: number; orderClickCount: number; createdAt: string;
  creationFeePaidAt: string | null; creationFeeRef: string; creationFeeMethod: string;
  creationFeeGrandfathered: boolean; planGraceEndsAt: string | null; inPlanGrace: boolean;
}
export interface SellerProduct {
  id: string; storeId: string; name: string; description: string; priceKobo: number;
  stock: number | null; imageUrl: string; active: boolean; createdAt: string;
  deliveryType: "manual" | "vault";
}
export interface SellerOrder {
  id: string; ref: string; storeId: string; productId: string | null; productName: string; quantity: number;
  totalKobo: number; platformFeeKobo: number; sellerAmountKobo: number;
  customerName: string; customerEmail: string; customerPhone: string;
  status: string; paymentReference: string; createdAt: string;
  disputeStatus: string; disputeReason: string; deliveredAt: string | null;
}
export class SellerSetupPendingError extends Error {}
export const SELLER_SETUP_MSG = "Store Builder is being set up. Please try again shortly or contact support.";

export function isSellerSetupError(e: unknown): boolean {
  if (!isSupabaseConfigured()) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return (/(seller_(stores|products|orders|plan_payments)|creation_fee|full_name|sample_info|bank_account|application_submitted_at|reviewed_at|rejection_reason)/.test(msg) &&
    /(does not exist|not find|schema cache|42P01|42703|PGRST20[45]|404|permission denied|42501|column)/i.test(msg));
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
  try { await sbSelect("seller_stores", { select: "id,application_submitted_at,bank_account_number", limit: "1" }); return true; }
  catch { return false; }
}
/** Health diagnostic: ready flag + sanitised error code only
 * (e.g. 42501 permission denied = grants missing, PGRST205 =
 * table not in schema cache). Never returns messages/secrets. */
export async function sellerStoresStatus(): Promise<{ ready: boolean | null; errorCode: string | null }> {
  if (!isSupabaseConfigured()) return { ready: null, errorCode: null };
  try { await sbSelect("seller_stores", { select: "id,application_submitted_at,bank_account_number", limit: "1" }); return { ready: true, errorCode: null }; }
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
const graceEnd = (exp: string | null) => exp ? new Date(new Date(exp).getTime() + PLAN_GRACE_DAYS * 86400_000).toISOString() : null;
const effective = (plan: SellerPlan, exp: string | null): SellerPlan =>
  plan === "free" || (exp && new Date(graceEnd(exp)!).getTime() > Date.now()) ? plan : "free";
const mapStore = (r: any): SellerStore => ({
  id: r.id, ownerUserId: r.owner_user_id, ownerEmail: r.owner_email, slug: r.slug, name: r.name,
  tagline: r.tagline ?? "", description: r.description ?? "", whatsapp: r.whatsapp ?? "",
  logoUrl: r.logo_url ?? "", colour: /^#[0-9a-f]{6}$/i.test(r.colour ?? "") ? r.colour : "#FF7A00",
  plan: r.plan, effectivePlan: effective(r.plan, r.plan_expires_at), planExpiresAt: r.plan_expires_at,
  // Legacy stores created before approval (active, never reviewed,
  // no application) are treated as pending even before SQL re-run.
  status: (r.status === "active" && !r.reviewed_at && !r.application_submitted_at ? "pending" : r.status) as SellerStatus,
  customDomain: r.custom_domain ?? "", prioritySupport: Boolean(r.priority_support),
  fullName: r.full_name ?? "", phone: r.phone ?? "", category: r.category ?? "",
  sampleInfo: r.sample_info ?? "", bankName: r.bank_name ?? "",
  bankAccountName: r.bank_account_name ?? "", bankAccountNumber: r.bank_account_number ?? "",
  applicationSubmittedAt: r.application_submitted_at ?? null, reviewedAt: r.reviewed_at ?? null,
  rejectionReason: r.rejection_reason ?? "",
  paystackSubaccount: r.paystack_subaccount ?? "", viewCount: Number(r.view_count ?? 0),
  orderClickCount: Number(r.order_click_count ?? 0), createdAt: r.created_at,
  creationFeePaidAt: r.creation_fee_paid_at ?? null,
  creationFeeRef: r.creation_fee_ref ?? "", creationFeeMethod: r.creation_fee_method ?? "",
  // Existing approved stores are grandfathered: no retro charge.
  creationFeeGrandfathered: Boolean(r.creation_fee_grandfathered) ||
    (!r.creation_fee_paid_at && (r.status === "active" || r.status === "suspended") &&
     Date.parse(r.reviewed_at ?? r.created_at ?? "") < CREATION_FEE_LAUNCH),
  planGraceEndsAt: r.plan !== "free" ? graceEnd(r.plan_expires_at) : null,
  inPlanGrace: Boolean(r.plan !== "free" && r.plan_expires_at &&
    new Date(r.plan_expires_at).getTime() <= Date.now() &&
    new Date(graceEnd(r.plan_expires_at)!).getTime() > Date.now()),
});
const mapProduct = (r: any): SellerProduct => ({
  id: r.id, storeId: r.store_id, name: r.name, description: r.description ?? "",
  priceKobo: Number(r.price_kobo), stock: r.stock === null ? null : Number(r.stock),
  imageUrl: r.image_url ?? "", active: Boolean(r.active), createdAt: r.created_at,
  deliveryType: r.delivery_type === "vault" ? "vault" : "manual",
});
const mapOrder = (r: any): SellerOrder => ({
  id: r.id, ref: r.ref, storeId: r.store_id, productId: r.product_id ?? null, productName: r.product_name, quantity: r.quantity,
  totalKobo: Number(r.total_kobo), platformFeeKobo: Number(r.platform_fee_kobo),
  sellerAmountKobo: Number(r.seller_amount_kobo), customerName: r.customer_name ?? "",
  customerEmail: r.customer_email ?? "", customerPhone: r.customer_phone ?? "",
  status: r.status, paymentReference: r.payment_reference ?? "", createdAt: r.created_at,
  disputeStatus: r.dispute_status ?? "", disputeReason: r.dispute_reason ?? "", deliveredAt: r.delivered_at ?? null,
});


export const SELLER_CATEGORIES = ["Fashion & clothing","Food & drinks","Beauty & skincare","Phones & gadgets",
  "Digital products","Home & living","Services","Health & fitness","Kids & baby","Other"];
export const maskAccountNumber = (n: string) => n ? `••••${n.slice(-4)}` : "";
/** Strip private fields before a store reaches the public storefront. */
export function publicSellerStore(store: SellerStore) {
  const { ownerUserId, ownerEmail, fullName, phone, bankName, bankAccountName,
    bankAccountNumber, paystackSubaccount, rejectionReason, ...pub } = store;
  return pub;
}
/** Owner view: own bank account number masked, never sent in full. */
export function ownerSellerStore(store: SellerStore) {
  return { ...store, bankAccountNumber: "", bankAccountNumberMasked: maskAccountNumber(store.bankAccountNumber) };
}
export interface SellerApplicationInput {
  fullName?: unknown; phone?: unknown; category?: unknown; description?: unknown;
  sampleInfo?: unknown; bankName?: unknown; bankAccountName?: unknown; bankAccountNumber?: unknown;
}
/** Validate required application info. Bank details are private:
 * stored server-side only, shown in full to admin only, never logged. */
export function validateApplication(input: SellerApplicationInput, existing?: SellerStore) {
  const fullName = String(input.fullName ?? existing?.fullName ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (fullName.length < 5 || !fullName.includes(" ")) throw new Error("Enter your full name (first and last name).");
  const phone = normalizeWhatsapp(input.phone ?? existing?.phone ?? "");
  if (!/^\d{10,15}$/.test(phone)) throw new Error("Enter a valid phone / WhatsApp number.");
  const category = String(input.category ?? existing?.category ?? "").trim().slice(0, 60);
  if (!category) throw new Error("Choose what you sell (category).");
  const description = String(input.description ?? existing?.description ?? "").trim().slice(0, 1000);
  if (description.length < 20) throw new Error("Describe your store in at least 20 characters.");
  const sampleInfo = String(input.sampleInfo ?? existing?.sampleInfo ?? "").trim().slice(0, 1000);
  if (sampleInfo.length < 10) throw new Error("Add sample products with prices, for example: Ankara dress — ₦15,000.");
  const bankName = String(input.bankName ?? existing?.bankName ?? "").trim().slice(0, 60);
  if (bankName.length < 2) throw new Error("Enter your bank name for payouts.");
  const bankAccountName = String(input.bankAccountName ?? existing?.bankAccountName ?? "").trim().slice(0, 80);
  if (bankAccountName.length < 3) throw new Error("Enter the bank account name.");
  const rawAcct = String(input.bankAccountNumber ?? "").replace(/\D/g, "");
  const bankAccountNumber = rawAcct || existing?.bankAccountNumber || "";
  if (!/^\d{10,11}$/.test(bankAccountNumber)) throw new Error("Enter a valid 10-digit bank account number.");
  return { full_name: fullName, phone, category, description, sample_info: sampleInfo,
    bank_name: bankName, bank_account_name: bankAccountName, bank_account_number: bankAccountNumber };
}
export const creationFeeSettled = (store: SellerStore) =>
  Boolean(store.creationFeePaidAt) || store.creationFeeGrandfathered;
export function applicationMissing(store: SellerStore): string[] {
  const m: string[] = [];
  if (!store.fullName) m.push("full name");
  if (!store.phone) m.push("phone");
  if (!store.category) m.push("category");
  if (store.description.trim().length < 20) m.push("description");
  if (!store.sampleInfo) m.push("sample products");
  if (!store.bankName || !store.bankAccountName || !store.bankAccountNumber) m.push("bank details");
  if (!store.applicationSubmittedAt) m.push("submitted application");
  if (!creationFeeSettled(store)) m.push("₦1,000 store creation fee");
  return m;
}
async function alertNewApplication(store: SellerStore) {
  void notifyAdminTelegramAlert({ title: `🏪 New seller application: ${store.name}`,
    lines: [`Store: ${store.slug}.digitsocialz.com.ng`, `Seller: ${store.fullName}`, `Category: ${store.category}`, "Waiting for your approval."],
    buttons: [[{ text: "Review seller", callback_data: `seller:${store.id}` }, { text: "All sellers", callback_data: "view:sellers" }]] });
  // No bank details in email or Telegram, ever.
  await sendAdminAlertEmail(`New seller application: ${store.name}`,
    `A seller applied to open a store and is waiting for approval.\n\nStore: ${store.name} (${store.slug}.digitsocialz.com.ng)\nSeller: ${store.fullName} · ${store.ownerEmail} · ${store.phone}\nCategory: ${store.category}\n\nReview it in Admin → Seller stores.`).catch(() => {});
  await sendPlainEmail({ to: store.ownerEmail, subject: "Your Digit Socialz store application is under review",
    body: `Hello ${store.fullName || store.name},\n\nWe received your application for ${store.name} (${store.slug}.digitsocialz.com.ng). Pay the one-time ₦1,000 store creation fee from My store, then admin reviews your application. Your store stays hidden until the fee is paid and admin approves it. You can add draft products meanwhile. We will email you once a decision is made.` }).catch(() => {});
}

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
export async function createStore(input: { userId: string; email: string; slug: string; name: string; whatsapp: string } & SellerApplicationInput) {
  const slug = normalizeSlug(input.slug);
  if (!validSlug(slug)) throw new Error("Choose a store name with 3–30 letters, numbers or hyphens. Reserved names are not allowed.");
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) throw new Error("Enter your business / store name.");
  const whatsapp = normalizeWhatsapp(input.whatsapp);
  if (!/^\d{10,15}$/.test(whatsapp)) throw new Error("Enter a valid WhatsApp number for orders.");
  const application = validateApplication(input);
  if (await getStoreForOwner(input.userId)) throw new Error("You already have a store.");
  if (await getStoreBySlug(slug)) throw new Error("That store name is taken. Try another.");
  const store = await guard(async () => {
    try {
      const rows = await sbInsert("seller_stores", [{
        owner_user_id: input.userId, owner_email: input.email, slug, name, whatsapp,
        ...application, status: "pending", rejection_reason: "",
        application_submitted_at: new Date().toISOString(),
        terms_accepted_at: new Date().toISOString(),
      }]);
      return mapStore(rows[0]);
    } catch (e) {
      if (e instanceof SupabaseError && (e.code === "23505" || /duplicate|unique/i.test(e.message)))
        throw new Error("That store name is taken. Try another.");
      throw e;
    }
  });
  await alertNewApplication(store);
  return store;
}
/** Edit application and (re)submit for approval. Approved sellers may
 * update contact/bank details without going back to pending. */
export async function submitApplication(store: SellerStore, input: SellerApplicationInput & { slug?: unknown; name?: unknown; whatsapp?: unknown }) {
  const application = validateApplication(input, store);
  const patch: Record<string, unknown> = { ...application };
  if (typeof input.name === "string" && input.name.trim()) patch.name = input.name.trim().slice(0, 80);
  if (input.whatsapp !== undefined) {
    const whatsapp = normalizeWhatsapp(input.whatsapp);
    if (!/^\d{10,15}$/.test(whatsapp)) throw new Error("Enter a valid WhatsApp number for orders.");
    patch.whatsapp = whatsapp;
  }
  if (input.slug !== undefined && normalizeSlug(input.slug) !== store.slug) {
    if (store.status === "active" || store.status === "suspended")
      throw new Error("Your store link cannot change after approval. Contact support if you must change it.");
    const slug = normalizeSlug(input.slug);
    if (!validSlug(slug)) throw new Error("Choose a store name with 3–30 letters, numbers or hyphens. Reserved names are not allowed.");
    const taken = await getStoreBySlug(slug);
    if (taken && taken.id !== store.id) throw new Error("That store name is taken. Try another.");
    patch.slug = slug;
  }
  const resubmitting = store.status !== "active" && store.status !== "suspended";
  if (resubmitting) {
    patch.status = "pending"; patch.rejection_reason = "";
    patch.application_submitted_at = new Date().toISOString();
    patch.terms_accepted_at = new Date().toISOString();
  }
  const updated = await updateStore(store, patch);
  if (resubmitting) await alertNewApplication(updated);
  return updated;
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
  const deliveryType = input.deliveryType === "vault" ? "vault" : "manual";
  const row: Record<string, unknown> = { store_id: store.id, name, description: String(input.description ?? "").slice(0, 1000),
    price_kobo: priceKobo, stock: deliveryType === "vault" ? (input.id ? undefined : 0) : stockRaw,
    image_url: imageUrl, active: input.active !== false, delivery_type: deliveryType,
    updated_at: new Date().toISOString() };
  if (row.stock === undefined) delete row.stock; // vault stock = available units, managed by vault
  return guard(async () => {
    if (input.id) {
      if (row.active) {
        const limit = PLAN_PRODUCT_LIMITS[store.effectivePlan];
        if (limit !== null) {
          const all = await listSellerProducts(store.id);
          const current = all.find((x) => x.id === input.id);
          const activeCount = all.filter((x) => x.active).length;
          if (current && !current.active && activeCount >= limit)
            throw new Error(`Your ${planLabel(store.effectivePlan)} plan shows ${limit} live products. Hide another product or upgrade first.`);
        }
      }
      let rows;
      try { rows = await sbUpdate("seller_products", { id: `eq.${input.id}`, store_id: `eq.${store.id}` }, row); }
      catch (e) { if (deliveryType === "vault") throw new Error("Stock vault setup is pending. Ask admin to run seller-vault.sql first.");
        const { delivery_type: _d, ...rest } = row; rows = await sbUpdate("seller_products", { id: `eq.${input.id}`, store_id: `eq.${store.id}` }, rest); }
      if (!rows[0]) throw new Error("Product not found.");
      return mapProduct(rows[0]);
    }
    const limit = PLAN_PRODUCT_LIMITS[store.effectivePlan];
    if (limit !== null) {
      const existing = await listSellerProducts(store.id);
      if (existing.length >= limit)
        throw new Error(`${planLabel(store.effectivePlan)} stores can list ${limit} products. ${store.effectivePlan === "free" ? "Upgrade to Pro for 20 products or Max for unlimited." : "Upgrade to Max for unlimited products."} Nothing was charged.`);
    }
    try { return mapProduct((await sbInsert("seller_products", [row]))[0]); }
    catch (e) { if (deliveryType === "vault") throw new Error("Stock vault setup is pending. Ask admin to run seller-vault.sql first.");
      const { delivery_type: _d, ...rest } = row; return mapProduct((await sbInsert("seller_products", [rest]))[0]); }
  });
}
export async function deleteSellerProduct(store: SellerStore, id: string) {
  return guard(() => sbDelete("seller_products", { id: `eq.${id}`, store_id: `eq.${store.id}` }));
}
/** Products customers may see: active only, capped at plan limit
 * (oldest first) so expiry/downgrade hides excess, deletes nothing. */
export async function listVisibleSellerProducts(store: SellerStore): Promise<SellerProduct[]> {
  const active = (await listSellerProducts(store.id, true))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const limit = PLAN_PRODUCT_LIMITS[store.effectivePlan];
  return limit === null ? active : active.slice(0, limit);
}
export async function listSellerOrders(storeId: string): Promise<SellerOrder[]> {
  return guard(async () => (await sbSelect("seller_orders",
    { store_id: `eq.${storeId}`, order: "created_at.desc", limit: "100" })).map(mapOrder));
}
export async function bumpStoreCounter(storeId: string, kind: "view" | "order") {
  try { await sbRpc("seller_store_counter", { p_store: storeId, p_kind: kind }); } catch { /* analytics never break storefront */ }
}
const ref = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;


/** Atomically take seller stock (Batch 1: stock never decremented,
 * so a 1-unit product could oversell forever). Compare-and-swap on
 * the stock value just read; a lost race re-reads and retries, so
 * two buyers can never both take the last unit. Unlimited (null)
 * stock is untouched. Returns false when stock ran out. */
async function decrementSellerStock(product: SellerProduct, quantity: number): Promise<boolean> {
  if (product.stock === null) return true;
  let seen = product.stock;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (seen < quantity) return false;
    const rows = await guard(() => sbUpdate("seller_products",
      { id: `eq.${product.id}`, stock: `eq.${seen}` },
      { stock: seen - quantity, updated_at: new Date().toISOString() }));
    if (rows[0]) return true;
    const fresh = await guard(() => sbSelect("seller_products",
      { select: "stock", id: `eq.${product.id}`, limit: "1" }));
    if (!fresh[0] || fresh[0].stock === null) return fresh[0]?.stock === null;
    seen = Number(fresh[0].stock);
  }
  return false;
}
/** Put stock back when an order that reserved it is cancelled /
 * payment could not start. Best-effort CAS, never blocks the reply. */
export async function restoreSellerStock(productId: string | null, quantity: number) {
  if (!productId || quantity <= 0) return;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const rows = await sbSelect("seller_products", { select: "stock", id: `eq.${productId}`, limit: "1" });
      if (!rows[0] || rows[0].stock === null) return;
      const seen = Number(rows[0].stock);
      const updated = await sbUpdate("seller_products",
        { id: `eq.${productId}`, stock: `eq.${seen}` },
        { stock: seen + quantity, updated_at: new Date().toISOString() });
      if (updated[0]) return;
    }
  } catch { /* stock restore is best-effort; admin can correct */ }
}

export async function createSellerOrder(store: SellerStore, input: any) {
  const products = await listVisibleSellerProducts(store);
  const product = products.find((p) => p.id === input.productId);
  if (!product) throw new Error("That product is no longer available.");
  const quantity = Math.min(99, Math.max(1, Math.floor(Number(input.quantity) || 1)));
  if (product.stock !== null && product.stock < quantity) throw new Error("Not enough stock for that quantity.");
  const totalKobo = product.priceKobo * quantity;
  if (input.expectedTotalKobo != null && Math.round(Number(input.expectedTotalKobo)) !== totalKobo)
    throw new Error(`The price changed to ₦${(totalKobo / 100).toLocaleString("en-GB")}. Refresh the store and order again — nothing was charged.`);
  const fee = Math.round((totalKobo * PLATFORM_FEE_PERCENT) / 100);
  const payOnline = input.payOnline === true && totalKobo > 0;
  // Duplicate guard: same buyer/product/total still pending in the
  // last 15 minutes returns the existing order — double taps and
  // retries never create a second order or reserve stock twice.
  const email = String(input.customerEmail ?? "").trim().toLowerCase();
  const phone = normalizeWhatsapp(input.customerPhone);
  if (email || phone) {
    const recent = await guard(() => sbSelect("seller_orders", {
      store_id: `eq.${store.id}`, product_id: `eq.${product.id}`,
      status: `eq.${payOnline ? "pending_payment" : "manual_pending"}`,
      created_at: `gte.${new Date(Date.now() - 15 * 60_000).toISOString()}`,
      order: "created_at.desc", limit: "10" })).catch(() => []);
    const dup = recent.map(mapOrder).find((o) => o.quantity === quantity && o.totalKobo === totalKobo
      && ((email && o.customerEmail === email) || (phone && o.customerPhone === phone)));
    if (dup) return { order: dup, product, duplicate: true as const };
  }
  const orderRef = ref("sord");
  if (!(await decrementSellerStock(product, quantity)))
    throw new Error("Not enough stock for that quantity.");
  let order: SellerOrder;
  try {
  order = await guard(async () => mapOrder((await sbInsert("seller_orders", [{
    ref: orderRef, store_id: store.id, product_id: product.id, product_name: product.name,
    quantity, unit_price_kobo: product.priceKobo, total_kobo: totalKobo,
    platform_fee_kobo: fee, seller_amount_kobo: totalKobo - fee,
    customer_name: String(input.customerName ?? "").slice(0, 80),
    customer_email: String(input.customerEmail ?? "").trim().toLowerCase().slice(0, 160),
    customer_phone: normalizeWhatsapp(input.customerPhone),
    status: payOnline ? "pending_payment" : "manual_pending",
    payment_reference: payOnline ? orderRef : "",
  }]))[0]));
  } catch (e) { await restoreSellerStock(product.id, quantity); throw e; }
  await bumpStoreCounter(store.id, "order");
  void notifyAdminTelegramAlert({ title: `🏪 Seller order on ${store.name}`,
    lines: [`${quantity} × ${product.name}`, `Total: ₦${(totalKobo / 100).toLocaleString("en-GB")} · Platform fee: ₦${(fee / 100).toLocaleString("en-GB")}`, `Status: ${order.status}`] });
  // Notify seller by email (best effort; WhatsApp link is returned too).
  sendPlainEmail({ to: store.ownerEmail, subject: `New order on ${store.name}: ${product.name}`,
    body: `New order ${order.ref}\n${quantity} × ${product.name}\nTotal: ₦${(totalKobo / 100).toLocaleString("en-GB")}\nStatus: ${order.status}\nCustomer: ${order.customerName} ${order.customerPhone}` }).catch(() => {});
  return { order, product, duplicate: false as const };
}

/** Paystack initialize for a seller order. Split only when the store
 * has a configured subaccount; otherwise money is held as recorded
 * pending/manual accounting — we never silently keep unaccounted funds:
 * without subaccount we refuse online payment and order stays manual. */
export async function initializeSellerPayment(store: SellerStore, order: SellerOrder, callbackUrl: string) {
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (!key) throw new Error("Online payment is not configured yet. Please try again shortly.");
  if (!order.customerEmail) throw new Error("Enter your email to pay online.");
  assertPaystackMode();
  // Platform checkout: money lands in the Digit Socialz Paystack
  // account; the seller share is recorded in the earnings ledger
  // as owed to the seller. A configured subaccount still splits
  // directly (legacy stores) with the platform fee as charge.
  const split = store.paystackSubaccount
    ? { subaccount: store.paystackSubaccount, bearer: "subaccount", transaction_charge: order.platformFeeKobo }
    : {};
  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email: order.customerEmail, amount: order.totalKobo, currency: "NGN",
      reference: order.ref, callback_url: callbackUrl, ...split,
      metadata: { purpose: "seller_order", store_id: store.id, store_slug: store.slug, order_ref: order.ref,
        seller_amount_kobo: order.sellerAmountKobo, platform_fee_kobo: order.platformFeeKobo,
        settlement: store.paystackSubaccount ? "subaccount" : "platform_ledger" } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.status) throw new Error(json.message || "Payment could not start. Please try again.");
  return json.data.authorization_url as string;
}
/** Record seller earnings owed exactly once per paid online order.
 * Requires supabase/seller-earnings.sql; before it runs this is a
 * no-op and the amount stays derivable from seller_orders. */
export async function recordSellerEarning(order: SellerOrder) {
  try {
    await sbInsert("seller_earnings", [{
      order_id: order.id, store_id: order.storeId, order_ref: order.ref,
      gross_kobo: order.totalKobo, platform_fee_kobo: order.platformFeeKobo,
      seller_amount_kobo: order.sellerAmountKobo, status: "owed",
    }]);
  } catch (e) {
    if (!/duplicate|unique|does not exist|schema cache|42P01|PGRST20[45]/i.test(e instanceof Error ? e.message : String(e)))
      void notifyAdminTelegramAlert({ title: "⚠️ Seller earning ledger failed",
        lines: [`Order: ${order.ref}`, "Seller amount is still on the order record. Check seller-earnings.sql."] });
  }
}
export async function sellerEarningsStatus(): Promise<boolean> {
  try { await sbSelect("seller_earnings", { select: "id", limit: "1" }); return true; } catch { return false; }
}
export async function confirmSellerPayment(reference: string): Promise<boolean> {
  try { assertPaystackMode(); } catch { return false; }
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (!key || !reference.startsWith("sord_")) return false;
  const rows = await guard(() => sbSelect("seller_orders", { ref: `eq.${reference}`, limit: "1" }));
  if (!rows[0]) return false;
  const order = mapOrder(rows[0]);
  if (order.status === "paid" || order.status === "fulfilled") { await recordSellerEarning(order); return true; }
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  const json = await res.json().catch(() => ({}));
  const d = json.data;
  const meta = parsePaystackMetadata(d?.metadata);
  if (!json.status || d?.status !== "success" || Number(d.amount) !== order.totalKobo || d.currency !== "NGN"
      || !paystackDomainOk(d)
      || (meta.purpose !== undefined && meta.purpose !== "seller_order")
      || (meta.order_ref !== undefined && meta.order_ref !== reference)
      || (meta.store_id !== undefined && meta.store_id !== order.storeId))
    return false;
  // State guard: only a pending_payment order can become paid; a
  // cancelled/refunded order can never be resurrected by a replay.
  const updated = await guard(() => sbUpdate("seller_orders",
    { ref: `eq.${reference}`, status: "eq.pending_payment" },
    { status: "paid", updated_at: new Date().toISOString() }));
  if (!updated[0]) return order.status === "paid" || order.status === "fulfilled";
  await recordSellerEarning(order);
  await deliverSellerOrder({ ...order, status: "paid" }).catch(() => {});
  void notifyAdminTelegramAlert({ title: "💰 Seller order paid online",
    lines: [`Order: ${order.ref}`, `Product: ${order.productName}`, `Total: ₦${(order.totalKobo / 100).toLocaleString("en-GB")}`, `Owed to seller: ₦${(order.sellerAmountKobo / 100).toLocaleString("en-GB")}`] });
  return true;
}
export async function listAllStores() {
  return guard(async () => {
    const rows = await sbSelect("seller_stores", { order: "created_at.desc", limit: "200" });
    const out = [];
    for (const r of rows) {
      const store = mapStore(r);
      const products = await listSellerProducts(store.id).catch(() => []);
      out.push({ ...store, productCount: products.length,
        products: products.slice(0, 10).map((p) => ({ id: p.id, name: p.name,
          priceKobo: p.priceKobo, imageUrl: p.imageUrl, active: p.active })) });
    }
    const rank = (st: SellerStatus) => st === "pending" ? 0 : st === "rejected" ? 1 : st === "active" ? 2 : 3;
    return out.sort((a, b) => rank(a.status) - rank(b.status));
  });
}
export async function getStoreById(id: string): Promise<SellerStore | null> {
  return guard(async () => {
    const rows = await sbSelect("seller_stores", { id: `eq.${id}`, limit: "1" });
    return rows[0] ? mapStore(rows[0]) : null;
  });
}
export async function adminReviewStore(id: string, decision: "approve" | "reject", reason = "") {
  const store = await getStoreById(id);
  if (!store) throw new Error("Store not found.");
  if (decision === "approve") {
    const missing = applicationMissing(store);
    if (missing.length) throw new Error(`Cannot approve yet — missing: ${missing.join(", ")}. Ask the seller to complete their application.`);
    const updated = await updateStore(store, { status: "active", rejection_reason: "",
      reviewed_at: new Date().toISOString() });
    await sendPlainEmail({ to: store.ownerEmail, subject: `Your store ${store.name} is approved and open`,
      body: `Hello ${store.fullName || store.name},\n\nGood news — ${store.name} is approved. Your store is now open at ${store.slug}.digitsocialz.com.ng. Add your products and share your link to start selling.` }).catch(() => {});
    return updated;
  }
  const cleanReason = reason.trim().slice(0, 500);
  if (cleanReason.length < 3) throw new Error("Give a short reason so the seller knows what to fix.");
  const updated = await updateStore(store, { status: "rejected", rejection_reason: cleanReason,
    reviewed_at: new Date().toISOString() });
  await sendPlainEmail({ to: store.ownerEmail, subject: `Your store application needs changes: ${store.name}`,
    body: `Hello ${store.fullName || store.name},\n\nYour application for ${store.name} was not approved yet.\n\nReason: ${cleanReason}\n\nOpen My store, fix the details and resubmit. Your store stays hidden until it is approved.` }).catch(() => {});
  return updated;
}
export async function adminSetStoreStatus(id: string, status: "active" | "suspended") {
  const store = await getStoreById(id);
  if (!store) throw new Error("Store not found.");
  if (status === "suspended" && store.status !== "active")
    throw new Error("Only an approved, open store can be suspended.");
  if (status === "active" && store.status !== "suspended")
    throw new Error("Use Approve for pending applications. Only a suspended store can be reactivated.");
  return updateStore(store, { status });
}
export async function applyPlanPayment(store: SellerStore, plan: "pro" | "premium", method: "wallet" | "paystack", paymentRef: string) {
  const amountKobo = PLAN_PRICES_KOBO[plan];
  // Idempotent by payment reference (Batch 1 replay fix): the same
  // ₦3,000/₦7,500 payment can only ever extend the plan ONCE, no
  // matter how many times verify/webhook/redirect replays it. A
  // reference already recorded for another store/plan/amount is a
  // hard mismatch, never a free upgrade.
  const existing = await guard(() => sbSelect("seller_plan_payments",
    { ref: `eq.${paymentRef}`, limit: "1" }));
  if (existing[0]) {
    const row = existing[0];
    if (row.store_id !== store.id || row.plan !== plan || Number(row.amount_kobo) !== amountKobo)
      throw new Error("That payment reference does not match this store plan.");
    if (row.status === "paid") return (await getStoreById(store.id)) ?? store;
    // A failed/pending row for this ref must not activate anything.
    throw new Error("That plan payment is not confirmed as paid.");
  }
  try {
    await guard(() => sbInsert("seller_plan_payments", [{
      ref: paymentRef, store_id: store.id, plan, amount_kobo: amountKobo, method, status: "paid",
    }]));
  } catch (e) {
    if (/duplicate|unique/i.test(e instanceof Error ? e.message : String(e))) {
      // Lost a race with a concurrent verify of the same payment:
      // the winner extends the plan; this call changes nothing.
      return (await getStoreById(store.id)) ?? store;
    }
    throw e;
  }
  const fresh = (await getStoreById(store.id).catch(() => null)) ?? store;
  const base = fresh.planExpiresAt && new Date(fresh.planExpiresAt).getTime() > Date.now() && fresh.effectivePlan === plan
    ? new Date(fresh.planExpiresAt).getTime() : Date.now();
  const expires = new Date(base + 30 * 24 * 3600 * 1000).toISOString();
  const updated = await updateStore(fresh, { plan, plan_expires_at: expires, priority_support: plan === "premium" });
  void notifyAdminTelegramAlert({ title: `💰 Seller plan paid: ${store.name}`,
    lines: [`Plan: ${plan}`, `Amount: ₦${(amountKobo / 100).toLocaleString("en-GB")} via ${method}`] });
  return updated;
}
export const planPaymentRef = () => ref("splan");
export const creationFeeRef = () => ref("sfee");
/** Record the ₦1,000 creation fee exactly once (idempotent by ref).
 * Requires supabase/seller-store-premium.sql; before it runs this
 * throws setup-pending instead of taking money unrecorded. */
export async function applyCreationFee(store: SellerStore, method: "wallet" | "paystack", paymentRef: string) {
  if (creationFeeSettled(store)) return store;
  const existing = await guard(() => sbSelect("seller_plan_payments", { ref: `eq.${paymentRef}`, limit: "1" }));
  if (existing[0]) {
    const row = existing[0];
    if (row.store_id !== store.id || row.plan !== "creation" || Number(row.amount_kobo) !== CREATION_FEE_KOBO)
      throw new Error("That payment reference does not match this store creation fee.");
    if (row.status !== "paid") throw new Error("That creation-fee payment is not confirmed as paid.");
  } else {
    try {
      await guard(() => sbInsert("seller_plan_payments", [{
        ref: paymentRef, store_id: store.id, plan: "creation",
        amount_kobo: CREATION_FEE_KOBO, method, status: "paid",
      }]));
    } catch (e) {
      if (!/duplicate|unique/i.test(e instanceof Error ? e.message : String(e))) throw e;
    }
  }
  const updated = await updateStore(store, {
    creation_fee_paid_at: new Date().toISOString(),
    creation_fee_ref: paymentRef, creation_fee_method: method,
  });
  void notifyAdminTelegramAlert({ title: `💰 Store creation fee paid: ${store.name}`,
    lines: [`Amount: ₦1,000 via ${method}`, "Application can now be approved."] });
  return updated;
}

/** Expire stale unpaid seller orders (72h) and restore their
 * reserved stock, so abandoned checkouts cannot hold stock forever.
 * Traffic-driven from /api/health, throttled per isolate. */
let lastSellerSweep = 0;
export async function expireStaleSellerOrders(): Promise<number> {
  if (Date.now() - lastSellerSweep < 15 * 60_000) return 0;
  lastSellerSweep = Date.now();
  if (!isSupabaseConfigured()) return 0;
  try {
    const cutoff = new Date(Date.now() - 72 * 3600_000).toISOString();
    const rows = await sbSelect("seller_orders", {
      status: "in.(pending_payment,manual_pending)",
      created_at: `lt.${cutoff}`, limit: "50",
    }).catch(() => []);
    let n = 0;
    for (const r of rows) {
      const updated = await sbUpdate("seller_orders",
        { id: `eq.${r.id}`, status: `eq.${r.status}` },
        { status: "cancelled", updated_at: new Date().toISOString() }).catch(() => []);
      if (updated[0]) { n++; await restoreSellerStock(r.product_id ?? null, Number(r.quantity) || 0); }
    }
    return n;
  } catch { return 0; }
}

/** Auto-deliver vault stock after payment is confirmed. Exactly
 * once: claimVaultUnits returns the same units on replay. Manual
 * products stay "paid" for the seller to fulfil. */
export async function deliverSellerOrder(order: SellerOrder): Promise<string[]> {
  if (!order.productId) return [];
  const rows = await guard(() => sbSelect("seller_products", { id: `eq.${order.productId}`, limit: "1" }));
  if (!rows[0] || rows[0].delivery_type !== "vault") return [];
  const units = await claimVaultUnits(order.id, order.productId, order.quantity);
  if (units.length) {
    await guard(() => sbUpdate("seller_orders", { id: `eq.${order.id}` },
      { status: "fulfilled", delivered_at: new Date().toISOString(), updated_at: new Date().toISOString() })).catch(() => []);
    if (order.customerEmail) await sendPlainEmail({ to: order.customerEmail,
      subject: `Your order ${order.ref} is delivered`,
      body: `Thank you for your order.

${order.quantity} × ${order.productName}

Your delivery:
${units.join("\n---\n")}

Keep this private. If anything does not work, reply to the store or contact support with order ref ${order.ref}.` }).catch(() => {});
  }
  return units;
}
/** Seller confirms an offline (WhatsApp/transfer) payment, then
 * vault delivery runs. Fulfilment before this is blocked. */
export async function confirmOfflineSellerPayment(store: SellerStore, orderId: string) {
  const rows = await guard(() => sbSelect("seller_orders", { id: `eq.${orderId}`, store_id: `eq.${store.id}`, limit: "1" }));
  if (!rows[0]) throw new Error("Order not found.");
  const order = mapOrder(rows[0]);
  if (order.status === "paid" || order.status === "fulfilled") return order;
  if (order.status !== "manual_pending") throw new Error("Only a WhatsApp/manual order can be marked paid offline. Online orders confirm automatically.");
  const updated = await guard(() => sbUpdate("seller_orders",
    { id: `eq.${orderId}`, status: "eq.manual_pending" },
    { status: "paid", payment_reference: order.paymentReference || `offline_${order.ref}`, updated_at: new Date().toISOString() }));
  if (!updated[0]) throw new Error("Order changed. Refresh and try again.");
  await deliverSellerOrder({ ...order, status: "paid" }).catch(() => {});
  const fresh = await guard(() => sbSelect("seller_orders", { id: `eq.${orderId}`, limit: "1" }));
  return mapOrder(fresh[0]);
}

/** Cancel a pending-payment order whose Paystack initialize failed,
 * restoring reserved stock. Never touches a paid order. */
export async function cancelUnpaidSellerOrder(order: SellerOrder) {
  const rows = await sbUpdate("seller_orders",
    { id: `eq.${order.id}`, status: "eq.pending_payment" },
    { status: "cancelled", updated_at: new Date().toISOString() }).catch(() => []);
  if (rows[0]) await restoreSellerStock(order.productId, order.quantity);
}
