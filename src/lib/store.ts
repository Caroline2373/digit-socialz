import { SEED_PRODUCTS, findVariantIn } from "./data";
import { randomHex, sha256Hex } from "./crypto-util";
import {
  isSupabaseConfigured, sbDelete, sbInsert, sbInsertIgnore, sbRpc,
  sbSelect, sbUpdate, sbUpsert, SupabaseError,
} from "./supabase";
import type { Delivery, InventoryItem, Order, OrderItem, OrderStatus, PaymentMethod, Product, Variant } from "./types";

/**
 * DATA STORE — two modes, same async API
 * --------------------------------------
 * SUPABASE MODE (production): when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 * are set, everything persists in Supabase Postgres (see
 * supabase/schema.sql): admin product/price edits, stock, orders and
 * deliveries are permanent and shared across server instances.
 * Fulfillment uses the atomic fulfill_order() RPC
 * (SELECT ... FOR UPDATE SKIP LOCKED), so the same account can never be
 * sold twice. The service-role key is used server-side only.
 *
 * DEMO MODE: without those env vars, the original in-memory store runs
 * (seed catalog + clearly-fake demo stock; resets on restart) so local
 * testing works with zero setup.
 *
 * The catalog lives in the store, not a static file, so the admin can
 * create/edit/deactivate products and change prices in /ds-control anytime
 * and the storefront reflects it immediately. SEED_PRODUCTS is only the
 * initial example catalog (see ensureSeeded below).
 */

export const isSupabaseMode = isSupabaseConfigured;

/* Crypto-random codes (Phase 2): order codes are a bearer-ish
 * identifier on the order/track pages (with email), so they must
 * not come from Math.random. Rejection sampling keeps every
 * character uniform over the 31-char unambiguous alphabet. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const rand = (n: number): string => {
  let out = "";
  while (out.length < n) {
    const bytes = new Uint8Array(n - out.length);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b >= 248) continue; // 248 = 8*31, reject to avoid modulo bias
      out += CODE_ALPHABET[b % 31];
      if (out.length === n) break;
    }
  }
  return out;
};
/** New order code: ORD- + 10 crypto chars (~49 bits; was 6). */
export const newOrderCode = () => `ORD-${rand(10)}`;

export const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "product";

/* Tile colours: gradient classes (lively restore). The DB column
   is named `gradient`; legacy flat-solid values from the
   stripping rounds stay accepted so existing products keep
   rendering until the admin re-picks a colour. */
const TILE_COLOURS = [
  "bg-gradient-to-br from-violet-500 to-violet-800",
  "bg-gradient-to-br from-teal-500 to-teal-700",
  "bg-gradient-to-br from-blue-500 to-blue-800",
  "bg-gradient-to-br from-flame-500 to-flame-700",
  "bg-gradient-to-br from-red-500 to-red-800",
  "bg-gradient-to-br from-emerald-500 to-emerald-700",
  "bg-gradient-to-br from-indigo-500 to-indigo-800",
  "bg-gradient-to-br from-amber-500 to-amber-700",
  "bg-gradient-to-br from-fuchsia-500 to-fuchsia-800",
  "bg-gradient-to-br from-rose-500 to-rose-700",
  // Legacy flat solids (stripping rounds)
  "bg-violet-700", "bg-teal-700", "bg-blue-700", "bg-flame-600",
  "bg-red-700", "bg-emerald-700", "bg-indigo-700", "bg-amber-600",
  "bg-fuchsia-700", "bg-rose-700", "bg-violet-800",
];

function num(v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}
const str = (v: unknown, fallback = "") => (typeof v === "string" && v.trim() ? v.trim() : fallback);

/**
 * Product logo URL: an https URL (Supabase Storage public URL) or,
 * in demo mode, a compressed data URL from the admin uploader.
 * Anything else (javascript:, http:, oversized payloads) is dropped
 * to null so the letter-badge fallback renders instead.
 */
export function sanitizeLogoUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s) && s.length <= 2048) return s;
  if (
    /^data:image\/(png|jpeg|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(s) &&
    s.length <= 300_000 // ~200KB image, base64-inflated
  )
    return s;
  return null;
}

/** Validate + normalize admin product input against the current catalog. Throws Error with a friendly message. */
export function sanitizeProduct(input: any, existingSlug: string | undefined, catalog: Product[]): Product {
  const name = str(input?.name);
  if (!name) throw new Error("Product name is required.");
  const slug = existingSlug ?? slugify(str(input?.slug, name));
  if (!existingSlug && catalog.some((p) => p.slug === slug))
    throw new Error(`A product with slug "${slug}" already exists — pick a different name/slug.`);

  const rawVariants: any[] = Array.isArray(input?.variants) ? input.variants : [];
  if (rawVariants.length === 0) throw new Error("Add at least one plan (e.g. 1 Month) with a price.");

  const usedIds = new Set<string>();
  // Variant ids must be unique across the whole catalog (cart/stock key on them).
  const otherIds = new Set(
    catalog.filter((p) => p.slug !== slug).flatMap((p) => p.variants.map((v) => v.id))
  );
  const variants: Variant[] = rawVariants.map((rv, i) => {
    const label = str(rv?.label, `Plan ${i + 1}`);
    let id = str(rv?.id) || `${slug}-${slugify(label)}`;
    if (usedIds.has(id) || otherIds.has(id)) id = `${id}-${rand(4).toLowerCase()}`;
    usedIds.add(id);
    // Whole naira only: a decimal price would display rounded
    // but charge differently in kobo.
    const priceNgn = Math.round(num(rv?.priceNgn, NaN));
    if (!Number.isFinite(priceNgn) || priceNgn < 0)
      throw new Error(`Plan "${label}": enter a valid price in ₦ (0 or more).`);
    const compareAt = Math.round(num(rv?.compareAtNgn, 0));
    return {
      id, label,
      durationDays: num(rv?.durationDays, 30),
      priceNgn,
      ...(compareAt > priceNgn ? { compareAtNgn: compareAt } : {}),
      active: rv?.active !== false,
    };
  });

  const features = (Array.isArray(input?.features)
    ? input.features
    : String(input?.features ?? "").split("\n")
  ).map((f: any) => String(f).trim()).filter(Boolean).slice(0, 12);

  const gradient = TILE_COLOURS.includes(input?.gradient) ? input.gradient : TILE_COLOURS[0];
  return {
    slug, name,
    category: str(input?.category, "AI Tools"),
    tagline: str(input?.tagline, `${name} — delivered to your email automatically after payment.`),
    description: str(input?.description, str(input?.tagline, name)),
    features: features.length ? features : ["Delivered to your email automatically after payment", "Replacement warranty included"],
    logoUrl: sanitizeLogoUrl(input?.logoUrl),
    emoji: "",
    gradient,
    ...(str(input?.badge) ? { badge: str(input.badge).slice(0, 24) } : {}),
    rating: Math.min(5, Math.max(0, Number(input?.rating) || 5)),
    sales: num(input?.sales, 0),
    warrantyDays: num(input?.warrantyDays, 30),
    deliveryNote: str(input?.deliveryNote, "Delivered to your email automatically after payment."),
    active: input?.active !== false,
    featured: input?.featured === true,
    variants,
  };
}

/* ============================================================
 * DEMO MODE (in-memory; unchanged behavior, resets on restart)
 * ============================================================ */

interface DemoDB {
  products: Product[];
  orders: Map<string, Order>;
  inventory: InventoryItem[];
  deliveries: Delivery[];
}

function seedDemo(): DemoDB {
  const products = structuredClone(SEED_PRODUCTS);
  const inventory: InventoryItem[] = [];
  for (const p of products) {
    for (const v of p.variants) {
      for (let i = 1; i <= (v.demoStock ?? 0); i++) {
        inventory.push({
          id: `inv-${v.id}-${i}`,
          variantId: v.id,
          // Clearly-fake demo credentials. Real stock is added in /ds-control.
          secret: `DEMO ACCOUNT — ${p.name} ${v.label}\nEmail: demo${i}@example.com\nPassword: demo-password-${i}\n(Placeholder only — add real stock in /ds-control)`,
          status: "available",
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
  return { products, orders: new Map(), inventory, deliveries: [] };
}

// Survive Next.js hot-reloads in dev; one instance per server process.
const g = globalThis as unknown as { __storeDb?: DemoDB };
const demoDb: DemoDB = (g.__storeDb ??= seedDemo());

const demoStockCount = (variantId: string) =>
  demoDb.inventory.filter((i) => i.variantId === variantId && i.status === "available").length;

/* ============================================================
 * SUPABASE MODE — row mapping
 * Money: priceNgn <-> price_kobo (x100). Variant.id <-> variants.sku.
 * Order.id <-> orders.order_code. Snapshots on order_items/deliveries
 * keep order history readable after products/plans are edited/deleted.
 * ============================================================ */

const productRow = (p: Product, position: number) => ({
  slug: p.slug, name: p.name, category: p.category, tagline: p.tagline,
  description: p.description, features: p.features, emoji: p.emoji ?? "",
  logo_url: p.logoUrl ?? null,
  gradient: p.gradient ?? TILE_COLOURS[0], badge: p.badge ?? null, rating: p.rating,
  sales_count: p.sales, warranty_days: p.warrantyDays,
  delivery_note: p.deliveryNote, active: p.active, featured: p.featured,
  position, updated_at: new Date().toISOString(),
});

/**
 * True when products.logo_url / order_items.product_logo_url do not
 * exist yet (supabase/product-logo.sql not run). Writes then retry
 * without the logo column so the app works before the migration;
 * the logo simply is not persisted until the SQL is run.
 */
export function isMissingLogoColumn(e: unknown): boolean {
  const code = e instanceof SupabaseError ? e.code : undefined;
  const msg = e instanceof Error ? e.message : "";
  if (!/(logo_url|product_logo_url)/.test(msg)) return false;
  return code === "42703" || code === "PGRST204" ||
    /(does not exist|could not find|schema cache)/i.test(msg);
}

const withoutLogo = (row: Record<string, unknown>) => {
  const { logo_url: _dropped, ...rest } = row;
  return rest;
};

/** Insert a product row; logoPersisted=false when the logo column
 *  is missing and the row was written without it. */
async function insertProductRow(row: ReturnType<typeof productRow>): Promise<{ row: any; logoPersisted: boolean }> {
  try {
    const [inserted] = await sbInsert("products", [row]);
    return { row: inserted, logoPersisted: true };
  } catch (e) {
    if (!isMissingLogoColumn(e)) throw e;
    const [inserted] = await sbInsert("products", [withoutLogo(row)]);
    return { row: inserted, logoPersisted: false };
  }
}

async function updateProductRow(id: string, row: ReturnType<typeof productRow>): Promise<boolean> {
  try {
    await sbUpdate("products", { id: `eq.${id}` }, row);
    return true;
  } catch (e) {
    if (!isMissingLogoColumn(e)) throw e;
    await sbUpdate("products", { id: `eq.${id}` }, withoutLogo(row));
    return false;
  }
}

const variantRow = (productId: string, v: Variant, position: number) => ({
  product_id: productId, sku: v.id, label: v.label,
  duration_days: v.durationDays, price_kobo: v.priceNgn * 100,
  compare_at_kobo: v.compareAtNgn ? v.compareAtNgn * 100 : null,
  active: v.active, position, updated_at: new Date().toISOString(),
});

const rowToVariant = (r: any): Variant => ({
  id: r.sku, label: r.label, durationDays: r.duration_days,
  priceNgn: Math.round(r.price_kobo / 100),
  ...(r.compare_at_kobo ? { compareAtNgn: Math.round(r.compare_at_kobo / 100) } : {}),
  active: r.active !== false,
});

const rowToProduct = (r: any): Product => ({
  slug: r.slug, name: r.name, category: r.category,
  tagline: r.tagline ?? "", description: r.description ?? "",
  features: Array.isArray(r.features) ? r.features : [],
  logoUrl: sanitizeLogoUrl(r.logo_url),
  emoji: "", gradient: TILE_COLOURS.includes(r.gradient) ? r.gradient : TILE_COLOURS[0],
  ...(r.badge ? { badge: r.badge } : {}),
  rating: Number(r.rating ?? 5), sales: r.sales_count ?? 0,
  warrantyDays: r.warranty_days ?? 30,
  deliveryNote: r.delivery_note ?? "Delivered to your email automatically after payment.",
  active: r.active !== false, featured: r.featured === true,
  ...(r.created_at ? { createdAt: r.created_at } : {}),
  variants: [...(r.variants ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map(rowToVariant),
});

const rowToOrder = (r: any): Order => ({
  id: r.order_code, reference: r.reference,
  // Absent until supabase/wallet.sql runs; legacy rows have null user_id.
  userId: r.user_id ?? null,
  paymentMethod: r.payment_method === "wallet" ? "wallet" : "paystack",
  customerName: r.customer_name, email: r.email, whatsapp: r.whatsapp,
  items: [...(r.order_items ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((i): OrderItem => ({
      variantId: i.variant_sku ?? "", productSlug: i.product_slug ?? "",
      productName: i.product_name ?? "", logoUrl: sanitizeLogoUrl(i.product_logo_url),
      variantLabel: i.variant_label ?? "",
      unitPriceNgn: Math.round(i.unit_price_kobo / 100), qty: i.qty,
    })),
  totalNgn: Math.round(r.total_kobo / 100),
  status: r.status, createdAt: r.created_at,
  ...(r.paid_at ? { paidAt: r.paid_at } : {}),
});

const rowToDelivery = (r: any, orderCode: string): Delivery => ({
  id: r.id, orderId: orderCode, variantId: r.variant_sku ?? "",
  inventoryItemId: r.inventory_item_id ?? "", secret: r.secret_snapshot,
  deliveredAt: r.delivered_at, channel: r.channel === "whatsapp" ? "web" : (r.channel ?? "email"),
});

/**
 * First-boot seeding (Supabase mode): if the catalog has never been
 * seeded and is empty, insert the example products (NO stock — fake demo
 * credentials must never be sellable; they show as out of stock until the
 * admin loads real stock, edits prices, or deletes them). A marker row
 * in store_meta makes this one-time: deleting every example product does
 * NOT bring them back. Concurrent first requests are safe (inserts
 * ignore conflicts).
 */
let seedPromise: Promise<void> | null = null;
function ensureSeeded(): Promise<void> {
  if (!isSupabaseMode()) return Promise.resolve();
  seedPromise ??= (async () => {
    const marker = await sbSelect("store_meta", { select: "key", key: "eq.catalog_seeded" });
    if (marker.length > 0) return;
    const existing = await sbSelect("products", { select: "slug", limit: "1" });
    if (existing.length === 0) {
      try {
        await sbInsertIgnore("products", SEED_PRODUCTS.map((p, i) => ({ ...productRow(p, i), active: false, featured: false, badge: null })), "slug");
      } catch (e) {
        if (!isMissingLogoColumn(e)) throw e;
        await sbInsertIgnore(
          "products",
          SEED_PRODUCTS.map((p, i) => withoutLogo({ ...productRow(p, i), active: false, featured: false, badge: null })),
          "slug"
        );
      }
      const rows = await sbSelect("products", {
        select: "id,slug",
        slug: `in.(${SEED_PRODUCTS.map((p) => p.slug).join(",")})`,
      });
      const idBySlug = new Map(rows.map((r: any) => [r.slug, r.id]));
      const variants = SEED_PRODUCTS.flatMap((p) =>
        p.variants.map((v, i) => ({ ...variantRow(idBySlug.get(p.slug), v, i), compare_at_kobo: null })));
      await sbInsertIgnore("variants", variants, "sku");
    }
    await sbInsertIgnore("store_meta", [{ key: "catalog_seeded", value: new Date().toISOString() }], "key");
  })().catch((e) => { seedPromise = null; throw e; });
  return seedPromise;
}

/** Clamp caller-supplied pagination to sane bounds. */
export const clampLimitOffset = (
  limit: number | undefined, offset: number | undefined,
  defaultLimit: number, maxLimit: number
) => ({
  limit: Math.min(maxLimit, Math.max(1, Math.round(limit ?? defaultLimit) || defaultLimit)),
  offset: Math.max(0, Math.round(offset ?? 0) || 0),
});

async function sbCatalog(
  includeInactive: boolean, limit = 1000, offset = 0
): Promise<Product[]> {
  await ensureSeeded();
  const rows = await sbSelect("products", {
    select: "*,variants(*)",
    order: "position.asc,created_at.asc",
    ...(includeInactive ? {} : { active: "eq.true" }),
    limit: String(limit), offset: String(offset),
  });
  return rows.map(rowToProduct);
}

async function sbProductRow(slug: string): Promise<any | null> {
  await ensureSeeded();
  const rows = await sbSelect("products", { select: "*,variants(*)", slug: `eq.${slug}`, limit: "1" });
  return rows[0] ?? null;
}

async function sbOrderRow(filter: Record<string, string>): Promise<any | null> {
  const rows = await sbSelect("orders", { select: "*,order_items(*)", ...filter, limit: "1" });
  return rows[0] ?? null;
}

/* ============================================================
 * Public API (async; dispatches demo vs Supabase)
 * ============================================================ */

/**
 * Graceful degradation for STOREFRONT CATALOG READS ONLY: if Supabase is
 * configured but unreachable/misconfigured (bad key, schema not run, …),
 * home/shop/product pages must not 500 — serve an EMPTY catalogue
 * (Batch 1: placeholder seed products must never resurrect publicly
 * with fake badges/prices) and log the real error. Writes
 * (admin edits, orders, fulfilment) still hit Supabase directly and
 * fail loudly; nothing silently falls back to the demo store.
 * Failures are negative-cached briefly so a dead DB doesn't add a
 * 15s timeout to every page view; /api/health bypasses this and always
 * probes Supabase live.
 */
let catalogDownUntil = 0;
const catalogDown = () => Date.now() < catalogDownUntil;
function markCatalogDown(where: string, e: unknown) {
  catalogDownUntil = Date.now() + 30_000;
  console.error(`[store] Supabase catalog read failed (${where}); serving empty catalogue (no placeholder fallback).`, e);
}
// Supabase-mode failure fallback is EMPTY in both public and admin
// reads — placeholders only ever exist in local demo mode.
const seedCatalog = (_includeInactive: boolean): Product[] => [];

/* Smoothness round 2: short in-isolate caches for DISPLAY reads.
   Catalogue/stock were re-queried from Supabase on every tap
   (home/shop/product/cart), adding a full DB round trip to each
   navigation. 15s/10s TTL + in-flight dedupe makes repeat taps
   instant in a warm isolate. Money paths pass { fresh: true }
   (order creation, wallet stock re-check) and admin writes
   invalidate, so prices/stock at checkout are never stale. */
const CATALOG_TTL_MS = 15_000;
const STOCK_TTL_MS = 10_000;
let catalogCache: { at: number; data: Product[] } | null = null;
let catalogInFlight: Promise<Product[]> | null = null;
let stockCache: { at: number; data: Record<string, number> } | null = null;
let stockInFlight: Promise<Record<string, number>> | null = null;
export function invalidateCatalogCache() {
  catalogCache = null; stockCache = null;
}
async function cachedCatalog(fresh: boolean): Promise<Product[]> {
  if (!fresh && catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS)
    return structuredClone(catalogCache.data);
  if (!fresh && catalogInFlight) return structuredClone(await catalogInFlight);
  const load = sbCatalog(true, 1000, 0);
  if (!fresh) catalogInFlight = load;
  try {
    const data = await load;
    catalogCache = { at: Date.now(), data: structuredClone(data) };
    return data;
  } finally { if (catalogInFlight === load) catalogInFlight = null; }
}

/**
 * Catalog list. Default = whole catalog (capped at 1000), which is
 * what the shop/cart/admin need: it is small and admin-managed, and
 * cart variant lookup needs every plan. Optional limit/offset exist
 * for API callers that want pages; no UI paginates the catalog.
 */
export const isTestProduct = (x: Product) => /^(test|test product|placeholder)$/i.test(x.name.trim()) || /^(test|test-product|placeholder)$/i.test(x.slug.trim());
export async function listProducts(
  opts: { includeInactive?: boolean; limit?: number; offset?: number; fresh?: boolean } = {}
): Promise<Product[]> {
  const { limit, offset } = clampLimitOffset(opts.limit, opts.offset, 1000, 1000);
  if (isSupabaseMode()) {
    if (catalogDown())
      return seedCatalog(!!opts.includeInactive).slice(offset, offset + limit);
    try {
      if (offset === 0 && limit >= 1000) {
        const all = await cachedCatalog(!!opts.fresh);
        return (opts.includeInactive ? all : all.filter((x) => x.active && !isTestProduct(x))).slice(0, limit);
      }
      const rows = await sbCatalog(!!opts.includeInactive, limit, offset); return opts.includeInactive ? rows : rows.filter((x) => !isTestProduct(x));
    } catch (e) {
      markCatalogDown("listProducts", e);
      return seedCatalog(!!opts.includeInactive).slice(offset, offset + limit);
    }
  }
  const list = opts.includeInactive ? demoDb.products : demoDb.products.filter((p) => p.active && !isTestProduct(p));
  return structuredClone(list.slice(offset, offset + limit));
}

export async function getProduct(
  slug: string, opts: { includeInactive?: boolean } = {}
): Promise<Product | undefined> {
  if (isSupabaseMode()) {
    if (!catalogDown()) {
      try {
        const row = await sbProductRow(slug);
        if (!row || (!opts.includeInactive && (!row.active || isTestProduct(rowToProduct(row))))) return undefined;
        return rowToProduct(row);
      } catch (e) {
        markCatalogDown("getProduct", e);
      }
    }
    return seedCatalog(true).find(
      (x) => x.slug === slug && (opts.includeInactive || x.active));
  }
  const p = demoDb.products.find((x) => x.slug === slug && (opts.includeInactive || x.active));
  return p ? structuredClone(p) : undefined;
}

/**
 * Find a plan by id. By default only buyable plans (active product +
 * active variant); pass includeInactive for order/delivery display.
 */
export async function findVariant(variantId: string, opts: { includeInactive?: boolean } = {}) {
  const catalog = await listProducts({ includeInactive: true });
  const found = findVariantIn(catalog, variantId);
  if (!found) return null;
  if (!opts.includeInactive && (!found.product.active || !found.variant.active)) return null;
  return found;
}

/**
 * Batch version of findVariant: ONE catalog load for many plan ids.
 * Delivery views previously called findVariant per delivery, and
 * each call re-queried the whole catalog (N+1). Returns a Map keyed
 * by variant id; missing/inactive plans are simply absent.
 */
export async function findVariants(
  variantIds: string[], opts: { includeInactive?: boolean } = {}
) {
  const out = new Map<string, NonNullable<ReturnType<typeof findVariantIn>>>();
  const unique = [...new Set(variantIds.filter(Boolean))];
  if (unique.length === 0) return out;
  const catalog = await listProducts({ includeInactive: true });
  for (const id of unique) {
    const found = findVariantIn(catalog, id);
    if (!found) continue;
    if (!opts.includeInactive && (!found.product.active || !found.variant.active)) continue;
    out.set(id, found);
  }
  return out;
}

export async function createProduct(input: any): Promise<Product> {
  invalidateCatalogCache();
  const catalog = await listProducts({ includeInactive: true });
  const product = sanitizeProduct(input, undefined, catalog);
  if (!isSupabaseMode()) {
    demoDb.products.push(product);
    return structuredClone(product);
  }
  const { row, logoPersisted } = await insertProductRow(productRow(product, catalog.length));
  try {
    await sbInsert("variants", product.variants.map((v, i) => variantRow(row.id, v, i)));
  } catch (e) {
    await sbDelete("products", { id: `eq.${row.id}` }).catch(() => {});
    throw e;
  }
  // Pre-migration DB: report the logo as not saved so the admin UI
  // can tell the owner to run supabase/product-logo.sql.
  return logoPersisted ? product : { ...product, logoUrl: null };
}

export async function updateProduct(slug: string, input: any): Promise<Product> {
  invalidateCatalogCache();
  const catalog = await listProducts({ includeInactive: true });
  const before = catalog.find((p) => p.slug === slug);
  if (!before) throw new Error("Product not found.");
  const updated = sanitizeProduct({ ...before, ...input }, slug, catalog);
  // Plans the admin removed: drop their unsold stock so counts stay true.
  // Sold items/deliveries are kept for order history (snapshots).
  const keptIds = new Set(updated.variants.map((v) => v.id));
  const removedIds = before.variants.map((v) => v.id).filter((id) => !keptIds.has(id));

  if (!isSupabaseMode()) {
    if (removedIds.length)
      demoDb.inventory = demoDb.inventory.filter(
        (i) => !(removedIds.includes(i.variantId) && i.status === "available"));
    demoDb.products[demoDb.products.findIndex((p) => p.slug === slug)] = updated;
    return structuredClone(updated);
  }

  const row = await sbProductRow(slug);
  if (!row) throw new Error("Product not found.");
  const logoPersisted = await updateProductRow(row.id, productRow(updated, row.position ?? 0));
  await sbUpsert("variants", updated.variants.map((v, i) => variantRow(row.id, v, i)), "sku");
  // Removed plans: two batched deletes (was two queries per plan).
  const removedUuids = (row.variants ?? [])
    .filter((v: any) => removedIds.includes(v.sku))
    .map((v: any) => v.id);
  if (removedUuids.length) {
    await sbDelete("inventory_items", {
      variant_id: `in.(${removedUuids.join(",")})`, status: "eq.available",
    });
    // order_items/deliveries keep name/sku snapshots; their variant_id
    // FK is ON DELETE SET NULL, so history survives this delete.
    await sbDelete("variants", { id: `in.(${removedUuids.join(",")})` });
  }
  return logoPersisted ? updated : { ...updated, logoUrl: before.logoUrl ?? null };
}

export async function deleteProduct(slug: string): Promise<void> {
  invalidateCatalogCache();
  if (!isSupabaseMode()) {
    const idx = demoDb.products.findIndex((p) => p.slug === slug);
    if (idx === -1) throw new Error("Product not found.");
    const variantIds = new Set(demoDb.products[idx].variants.map((v) => v.id));
    demoDb.products.splice(idx, 1);
    // Remove unsold stock for the deleted product; sold records stay.
    demoDb.inventory = demoDb.inventory.filter(
      (i) => !(variantIds.has(i.variantId) && i.status === "available"));
    return;
  }
  const row = await sbProductRow(slug);
  if (!row) throw new Error("Product not found.");
  const variantUuids = (row.variants ?? []).map((v: any) => v.id);
  if (variantUuids.length)
    await sbDelete("inventory_items", {
      variant_id: `in.(${variantUuids.join(",")})`, status: "eq.available",
    });
  // Variants + remaining (sold) inventory cascade; deliveries/order
  // items keep their snapshots with FKs set to NULL.
  await sbDelete("products", { id: `eq.${row.id}` });
}

/* ================= Stock / orders ================= */

export async function stockByVariant(opts: { fresh?: boolean } = {}): Promise<Record<string, number>> {
  if (isSupabaseMode()) {
    // Zero stock (not demo stock) while the DB is down: pages render,
    // but nothing can be bought until Supabase is fixed. See above.
    const zeroStock = () =>
      Object.fromEntries(SEED_PRODUCTS.flatMap((p) => p.variants.map((v) => [v.id, 0])));
    if (catalogDown()) return zeroStock();
    if (!opts.fresh && stockCache && Date.now() - stockCache.at < STOCK_TTL_MS)
      return { ...stockCache.data };
    if (!opts.fresh && stockInFlight) return { ...(await stockInFlight) };
    const load = (async () => {
      await ensureSeeded();
      const rows = await sbRpc<{ sku: string; available: number }[]>("stock_counts");
      return Object.fromEntries(rows.map((r) => [r.sku, r.available]));
    })();
    if (!opts.fresh) stockInFlight = load;
    try {
      const data = await load;
      stockCache = { at: Date.now(), data: { ...data } };
      return data;
    } catch (e) {
      markCatalogDown("stockByVariant", e);
      return zeroStock();
    } finally { if (stockInFlight === load) stockInFlight = null; }
  }
  const out: Record<string, number> = {};
  for (const p of demoDb.products) for (const v of p.variants) out[v.id] = demoStockCount(v.id);
  return out;
}

export async function stockCount(variantId: string): Promise<number> {
  if (isSupabaseMode()) return (await stockByVariant())[variantId] ?? 0;
  return demoStockCount(variantId);
}

/**
 * True when orders.user_id / orders.payment_method do not exist yet
 * (supabase/wallet.sql not run). Order creation then retries without
 * those columns so Paystack checkout is unaffected pre-migration.
 */
export function isMissingOrderWalletColumns(e: unknown): boolean {
  const code = e instanceof SupabaseError ? e.code : undefined;
  if (code === "42703" || code === "PGRST204") return true;
  const msg = e instanceof Error ? e.message : "";
  return /(user_id|payment_method)/.test(msg) &&
    /(does not exist|could not find|schema cache)/i.test(msg);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Same idempotency key reused for a different order: 409. */
export class IdempotencyConflictError extends Error {
  status = 409;
  constructor() {
    super("This checkout was already submitted with different items. Refresh your bag and try again.");
    this.name = "IdempotencyConflictError";
  }
}

const sameItems = (
  a: { variantId: string; qty: number }[],
  b: { variantId: string; qty: number }[]
): boolean => {
  const norm = (xs: { variantId: string; qty: number }[]) => {
    const m = new Map<string, number>();
    for (const x of xs)
      m.set(x.variantId, (m.get(x.variantId) ?? 0) + Math.max(1, Math.min(20, Math.round(x.qty) || 1)));
    return [...m.entries()].sort().map(([k, v]) => `${k}:${v}`).join("|");
  };
  return norm(a) === norm(b);
};

/**
 * Create an order, idempotently when `idempotencyKey` is given
 * (Phase 2): the payment reference is derived deterministically
 * from (account, key), and orders.reference is already UNIQUE, so
 * a retried/double-submitted checkout returns the SAME order
 * instead of creating (and potentially charging) a second one —
 * no extra column/SQL needed. Same key + different items/method
 * is a 409 conflict. Without a key, behaviour is unchanged.
 */
export async function createOrder(input: {
  customerName: string; email: string; whatsapp: string;
  items: { variantId: string; qty: number }[];
  /** Account id (Supabase Auth uid / demo id) placing the order. */
  userId?: string | null;
  paymentMethod?: PaymentMethod;
  idempotencyKey?: string | null;
  /** Total the customer saw at checkout; mismatch = 409, no charge. */
  expectedTotalNgn?: number | null;
}): Promise<{ order: Order; replayed: boolean }> {
  const email = input.email.trim().toLowerCase();
  const paymentMethod = input.paymentMethod ?? "paystack";
  const idemReference = input.idempotencyKey
    ? `ref_idem_${(await sha256Hex(`${input.userId ?? email}:${input.idempotencyKey}`)).slice(0, 40)}`
    : null;
  if (idemReference) {
    const existing = await getOrderByReference(idemReference);
    if (existing) {
      if (
        existing.email !== email ||
        (existing.paymentMethod ?? "paystack") !== paymentMethod ||
        !sameItems(existing.items, input.items)
      )
        throw new IdempotencyConflictError();
      return { order: existing, replayed: true };
    }
  }
  // Prices/stock always come from the live admin-managed catalog.
  const [catalog, stock] = await Promise.all([
    listProducts({ includeInactive: true, fresh: true }), stockByVariant({ fresh: true }),
  ]);
  // Aggregate duplicate cart lines before the stock check, so two
  // lines of the same plan cannot each pass against the same units.
  const wanted = new Map<string, number>();
  for (const { variantId, qty } of input.items)
    wanted.set(variantId, (wanted.get(variantId) ?? 0) + Math.max(1, Math.min(20, Math.round(qty) || 1)));
  const items: OrderItem[] = input.items.map(({ variantId, qty }) => {
    const found = findVariantIn(catalog, variantId);
    if (!found || !found.product.active || !found.variant.active)
      throw new Error("One item in your cart is no longer available. Please refresh the shop.");
    const q = Math.max(1, Math.min(20, Math.round(qty) || 1));
    if ((stock[variantId] ?? 0) < (wanted.get(variantId) ?? q))
      throw new Error(`Out of stock: ${found.product.name} ${found.variant.label}`);
    return {
      variantId, qty: q,
      productSlug: found.product.slug,
      productName: found.product.name,
      logoUrl: found.product.logoUrl ?? null,
      variantLabel: found.variant.label,
      unitPriceNgn: found.variant.priceNgn,
    };
  });
  const order: Order = {
    id: newOrderCode(),
    // 128-bit crypto reference (was Date.now + 8 Math.random chars).
    reference: idemReference ?? `ref_${randomHex(16)}`,
    userId: input.userId ?? null,
    paymentMethod: input.paymentMethod ?? "paystack",
    customerName: input.customerName.trim(),
    email: input.email.trim().toLowerCase(),
    whatsapp: input.whatsapp.trim(),
    items,
    totalNgn: items.reduce((s, i) => s + i.unitPriceNgn * i.qty, 0),
    status: "pending_payment",
    createdAt: new Date().toISOString(),
  };
  // Quote = charge: price moved since checkout was shown.
  if (input.expectedTotalNgn != null && Math.round(Number(input.expectedTotalNgn)) !== order.totalNgn)
    throw new Error(`The total changed to ₦${order.totalNgn.toLocaleString("en-GB")}. Review your bag and tap Pay again — nothing was charged.`);
  if (!isSupabaseMode()) {
    demoDb.orders.set(order.id, order);
    return { order, replayed: false };
  }

  const variantRows = await sbSelect("variants", {
    select: "id,sku",
    sku: `in.(${[...new Set(items.map((i) => i.variantId))].join(",")})`,
  });
  const uuidBySku = new Map(variantRows.map((r: any) => [r.sku, r.id]));
  if (items.some((i) => !uuidBySku.has(i.variantId)))
    throw new Error("One item in your cart is no longer available. Please refresh the shop.");

  // Retry on the (rare) order_code collision.
  for (let attempt = 0; ; attempt++) {
    try {
      const baseRow = {
        order_code: order.id, reference: order.reference,
        customer_name: order.customerName, email: order.email,
        whatsapp: order.whatsapp, total_kobo: order.totalNgn * 100,
        status: order.status,
      };
      // Record the account + payment method. Only a real Auth uid can
      // go in the uuid column; anything else stays null (legacy-style).
      const walletRow = {
        ...baseRow,
        user_id: order.userId && UUID_RE.test(order.userId) ? order.userId : null,
        payment_method: order.paymentMethod ?? "paystack",
      };
      let row: any;
      try {
        [row] = await sbInsert("orders", [walletRow]);
      } catch (e) {
        // Pre-migration database: retry without the wallet columns so
        // Paystack checkout keeps working until wallet.sql is run.
        // (A wallet-paid order cannot reach here pre-migration: the
        // debit fails setup-pending first and no order is delivered.)
        if (!isMissingOrderWalletColumns(e)) throw e;
        [row] = await sbInsert("orders", [baseRow]);
      }
      const itemRows = items.map((i, idx) => ({
        order_id: row.id, variant_id: uuidBySku.get(i.variantId),
        variant_sku: i.variantId, product_slug: i.productSlug,
        product_name: i.productName, product_logo_url: i.logoUrl ?? null,
        variant_label: i.variantLabel,
        qty: i.qty, unit_price_kobo: i.unitPriceNgn * 100, position: idx,
      }));
      try {
        try {
          await sbInsert("order_items", itemRows, {}, "return=minimal");
        } catch (e) {
          // Pre-migration DB (no product_logo_url): retry without
          // the snapshot so checkout is unaffected.
          if (!isMissingLogoColumn(e)) throw e;
          await sbInsert(
            "order_items",
            itemRows.map(({ product_logo_url: _dropped, ...rest }) => rest),
            {}, "return=minimal"
          );
        }
      } catch (e) {
        await sbDelete("orders", { id: `eq.${row.id}` }).catch(() => {});
        throw e;
      }
      order.createdAt = row.created_at ?? order.createdAt;
      return { order, replayed: false };
    } catch (e) {
      if (e instanceof SupabaseError && e.code === "23505") {
        // Idempotency race: a concurrent submit with the same key
        // won the insert — return its order instead of erroring.
        if (idemReference) {
          const existing = await getOrderByReference(idemReference);
          if (existing) {
            if (existing.email !== email || !sameItems(existing.items, input.items))
              throw new IdempotencyConflictError();
            return { order: existing, replayed: true };
          }
        }
        if (attempt < 2) {
          order.id = newOrderCode();
          if (!idemReference) order.reference = `ref_${randomHex(16)}`;
          continue;
        }
      }
      throw e;
    }
  }
}

export async function getOrder(id: string): Promise<Order | undefined> {
  if (isSupabaseMode()) {
    await ensureSeeded();
    const row = await sbOrderRow({ order_code: `eq.${id.trim().toUpperCase()}` });
    return row ? rowToOrder(row) : undefined;
  }
  return demoDb.orders.get(id.toUpperCase());
}

export async function getOrderByReference(ref: string): Promise<Order | undefined> {
  if (isSupabaseMode()) {
    await ensureSeeded();
    const row = await sbOrderRow({ reference: `eq.${ref}` });
    return row ? rowToOrder(row) : undefined;
  }
  return [...demoDb.orders.values()].find((o) => o.reference === ref);
}

/**
 * Admin order list, newest first. Default page = 500 (as before);
 * the admin page asks for smaller pages with "show more".
 */
export async function listOrders(
  page: { limit?: number; offset?: number } = {}
): Promise<Order[]> {
  const { limit, offset } = clampLimitOffset(page.limit, page.offset, 500, 500);
  if (isSupabaseMode()) {
    await ensureSeeded();
    const rows = await sbSelect("orders", {
      select: "*,order_items(*)", order: "created_at.desc",
      limit: String(limit), offset: String(offset),
    });
    return rows.map(rowToOrder);
  }
  return [...demoDb.orders.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(offset, offset + limit);
}

export async function deliveriesForOrder(orderId: string): Promise<Delivery[]> {
  if (isSupabaseMode()) {
    // One query (embedded deliveries) instead of order lookup +
    // deliveries lookup.
    const rows = await sbSelect("orders", {
      select: "order_code,deliveries(*)",
      order_code: `eq.${orderId.trim().toUpperCase()}`, limit: "1",
    });
    const row = rows[0];
    if (!row) return [];
    return [...(row.deliveries ?? [])]
      .sort((a: any, b: any) => String(a.delivered_at).localeCompare(String(b.delivered_at)))
      .map((r: any) => rowToDelivery(r, row.order_code));
  }
  return demoDb.deliveries.filter((d) => d.orderId === orderId);
}

/** Persist an order status change (paid/failed). Mutates the passed object too. */
export async function setOrderStatus(order: Order, status: OrderStatus): Promise<void> {
  order.status = status;
  if (status === "paid") order.paidAt = new Date().toISOString();
  if (!isSupabaseMode()) {
    const stored = demoDb.orders.get(order.id);
    if (stored && stored !== order) {
      stored.status = status;
      if (order.paidAt) stored.paidAt = order.paidAt;
    }
    return;
  }
  await sbUpdate("orders", { order_code: `eq.${order.id}` }, {
    status, ...(status === "paid" ? { paid_at: order.paidAt } : {}),
  });
}

/**
 * Expire stale unpaid orders (Batch 1): pending_payment older than
 * 72h can no longer be paid at Paystack, so mark failed instead of
 * leaving it pending forever. Traffic-driven (health/admin reads),
 * throttled per isolate. Expiry only closes UNPAID checkouts: a
 * genuinely paid late transaction still verifies and delivers via
 * verifyAndFulfill/webhook, so no paid customer loses delivery.
 */
let lastPendingSweep = 0;
export async function expireStalePendingOrders(): Promise<number> {
  if (Date.now() - lastPendingSweep < 15 * 60_000) return 0;
  lastPendingSweep = Date.now();
  const cutoff = new Date(Date.now() - 72 * 3600_000).toISOString();
  try {
    if (!isSupabaseMode()) {
      let n = 0;
      for (const o of demoDb.orders.values())
        if (o.status === "pending_payment" && o.createdAt < cutoff) { o.status = "failed"; n++; }
      return n;
    }
    const rows = await sbUpdate("orders",
      { status: "eq.pending_payment", created_at: `lt.${cutoff}` },
      { status: "failed" });
    return Array.isArray(rows) ? rows.length : 0;
  } catch { return 0; }
}

/**
 * ATOMIC ALLOCATION + DELIVERY. Idempotent: re-running for an
 * already-delivered order returns the existing deliveries.
 * Demo: synchronous in-process allocation (no awaits between check and
 * grab, so simultaneous payments can't take the same item).
 * Supabase: fulfill_order() RPC — locks the order row, then one
 * available inventory row per unit with FOR UPDATE SKIP LOCKED, all in
 * one transaction; also marks the order delivered.
 */
export async function fulfillOrder(order: Order): Promise<Delivery[]> {
  if (isSupabaseMode()) {
    const row = await sbOrderRow({ order_code: `eq.${order.id}` });
    if (!row) throw new Error("Order not found.");
    let rows: any[];
    try {
      rows = await sbRpc<any[]>("fulfill_order", { p_order_id: row.id });
    } catch (e) {
      if (e instanceof Error && e.message.includes("OUT_OF_STOCK"))
        throw new Error("Out of stock during fulfillment — please contact support for a refund or replacement.");
      throw e;
    }
    order.status = "delivered";
    order.paidAt ??= new Date().toISOString();
    return rows.map((r) => rowToDelivery(r, order.id));
  }

  const existing = demoDb.deliveries.filter((d) => d.orderId === order.id);
  if (existing.length > 0) return existing;
  // Pre-check the whole order before allocating anything, so a
  // multi-item order never half-delivers then throws (the Supabase
  // RPC is transactional; demo must match that semantics).
  const needed = new Map<string, number>();
  for (const item of order.items)
    needed.set(item.variantId, (needed.get(item.variantId) ?? 0) + item.qty);
  for (const [variantId, qty] of needed)
    if (demoStockCount(variantId) < qty) {
      const item = order.items.find((i) => i.variantId === variantId);
      throw new Error(`Out of stock during fulfillment: ${item?.productName ?? variantId}`);
    }
  const made: Delivery[] = [];
  for (const item of order.items) {
    for (let n = 0; n < item.qty; n++) {
      const inv = demoDb.inventory.find((i) => i.variantId === item.variantId && i.status === "available");
      if (!inv) throw new Error(`Out of stock during fulfillment: ${item.productName}`);
      inv.status = "sold";
      inv.orderId = order.id;
      inv.soldAt = new Date().toISOString();
      const delivery: Delivery = {
        id: `dlv-${rand(8).toLowerCase()}`,
        orderId: order.id,
        variantId: item.variantId,
        inventoryItemId: inv.id,
        secret: inv.secret,
        deliveredAt: new Date().toISOString(),
        channel: "email",
      };
      demoDb.deliveries.push(delivery);
      made.push(delivery);
    }
  }
  order.status = "delivered";
  order.paidAt ??= new Date().toISOString();
  const stored = demoDb.orders.get(order.id);
  if (stored && stored !== order) { stored.status = "delivered"; stored.paidAt ??= order.paidAt; }
  return made;
}

export async function addStock(variantId: string, secrets: string[]): Promise<number> {
  // Allow stocking inactive products too (prepare before activating).
  const clean = secrets.map((s) => s.trim()).filter(Boolean);
  if (!isSupabaseMode()) {
    if (!findVariantIn(demoDb.products, variantId))
      throw new Error("Unknown plan — refresh the admin page.");
    for (const secret of clean) {
      demoDb.inventory.push({
        id: `inv-${variantId}-${rand(6).toLowerCase()}`,
        variantId, secret, status: "available",
        createdAt: new Date().toISOString(),
      });
    }
    return clean.length;
  }
  await ensureSeeded();
  const rows = await sbSelect("variants", { select: "id", sku: `eq.${variantId}`, limit: "1" });
  if (!rows[0]) throw new Error("Unknown plan — refresh the admin page.");
  for (let i = 0; i < clean.length; i += 500) {
    await sbInsert("inventory_items",
      clean.slice(i, i + 500).map((secret) => ({ variant_id: rows[0].id, secret, status: "available" })),
      {}, "return=minimal");
  }
  return clean.length;
}

/** Remove up to count unsold stock items for a plan (admin bot/dashboard). Sold items never touched. */
export async function removeUnsoldStock(variantId: string, count: number): Promise<number> {
  const n = Math.max(0, Math.min(10000, Math.floor(count)));
  if (!n) return 0;
  if (!isSupabaseMode()) {
    let removed = 0;
    demoDb.inventory = demoDb.inventory.filter((i) => {
      if (removed < n && i.variantId === variantId && i.status === "available") { removed++; return false; }
      return true;
    });
    return removed;
  }
  await ensureSeeded();
  const v = await sbSelect("variants", { select: "id", sku: `eq.${variantId}`, limit: "1" });
  if (!v[0]) throw new Error("Unknown plan.");
  const rows = await sbSelect("inventory_items", { select: "id", variant_id: `eq.${v[0].id}`, status: "eq.available", order: "created_at.asc", limit: String(n) });
  if (!rows.length) return 0;
  await sbDelete("inventory_items", { id: `in.(${rows.map((r:any)=>r.id).join(",")})`, status: "eq.available" });
  return rows.length;
}

export interface AdminStats {
  totalOrders: number; deliveredOrders: number; revenueNgn: number;
  availableStock: number; soldStock: number;
  totalProducts: number; activeProducts: number;
}

export async function adminStats(): Promise<AdminStats> {
  if (isSupabaseMode()) {
    await ensureSeeded();
    const s = await sbRpc<any>("admin_stats");
    return {
      totalOrders: s.total_orders ?? 0,
      deliveredOrders: s.delivered_orders ?? 0,
      revenueNgn: Math.round((s.revenue_kobo ?? 0) / 100),
      availableStock: s.available_stock ?? 0,
      soldStock: s.sold_stock ?? 0,
      totalProducts: s.total_products ?? 0,
      activeProducts: s.active_products ?? 0,
    };
  }
  const orders = [...demoDb.orders.values()];
  const paid = orders.filter((o) => o.status === "paid" || o.status === "delivered");
  return {
    totalOrders: orders.length,
    deliveredOrders: orders.filter((o) => o.status === "delivered").length,
    revenueNgn: paid.reduce((sum, o) => sum + o.totalNgn, 0),
    availableStock: demoDb.inventory.filter((i) => i.status === "available").length,
    soldStock: demoDb.inventory.filter((i) => i.status === "sold").length,
    totalProducts: demoDb.products.length,
    activeProducts: demoDb.products.filter((p) => p.active).length,
  };
}

/* ================= Customer accounts: order history ================= */

/**
 * Orders belonging to a customer account, matched by email
 * (case-insensitive, newest first). createOrder lowercases the email,
 * but ilike also catches any legacy mixed-case rows. LIKE wildcards in
 * the email (% _ \) are escaped so they match literally.
 */
export async function listOrdersByEmail(
  email: string, page: { limit?: number; offset?: number } = {}
): Promise<Order[]> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return [];
  const { limit, offset } = clampLimitOffset(page.limit, page.offset, 200, 200);
  if (isSupabaseMode()) {
    await ensureSeeded();
    const pattern = normalized.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const rows = await sbSelect("orders", {
      select: "*,order_items(*)",
      email: `ilike.${pattern}`,
      order: "created_at.desc",
      limit: String(limit), offset: String(offset),
    });
    return rows.map(rowToOrder);
  }
  return [...demoDb.orders.values()]
    .filter((o) => o.email.trim().toLowerCase() === normalized)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(offset, offset + limit)
    .map((o) => structuredClone(o));
}

/**
 * One order, only if it belongs to the given account email
 * (case-insensitive). Returns undefined for both "no such order" and
 * "someone else's order" so existence is never leaked.
 */
export async function getOrderForEmail(id: string, email: string): Promise<Order | undefined> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return undefined;
  const order = await getOrder(id);
  return order && order.email.trim().toLowerCase() === normalized ? order : undefined;
}

/**
 * Order-history ownership for a signed-in account.
 * ------------------------------------------------
 * New orders always record user_id (the Auth uid / demo id), and
 * those are matched by id only — never by email alone, so an order
 * can never leak to a different account that happens to share or
 * reuse an email address. Legacy guest orders (user_id IS NULL,
 * placed before accounts/wallet) are still matched by account email
 * so existing customers keep their history and deliveries.
 *
 * Residual risk (accepted, documented): someone who signs up with an
 * email that was used for a pre-account guest order will see that
 * legacy order, including its delivery. This only affects orders
 * placed before user_id existed; every new order is id-bound. The
 * alternative (hiding legacy orders) would lock real past buyers
 * out of deliveries they paid for.
 */
export interface OrderCustomerRef {
  id?: string | null;
  email: string;
}

const orderBelongsToCustomer = (order: Order, customer: OrderCustomerRef): boolean => {
  if (order.userId)
    return Boolean(customer.id) && order.userId === customer.id;
  // Legacy guest order: email match only.
  return order.email.trim().toLowerCase() === customer.email.trim().toLowerCase();
};

/**
 * Customer order history, newest first. Default page = 200 (as
 * before — the account page's tab counts/total-spent are computed
 * from this list, so it deliberately loads the capped history and
 * paginates rendering client-side). limit/offset are available
 * for callers that want true server pages.
 */
export async function listOrdersForCustomer(
  customer: OrderCustomerRef, page: { limit?: number; offset?: number } = {}
): Promise<Order[]> {
  const email = customer.email.trim().toLowerCase();
  if (!email && !customer.id) return [];
  const { limit, offset } = clampLimitOffset(page.limit, page.offset, 200, 200);
  if (!isSupabaseMode()) {
    return [...demoDb.orders.values()]
      .filter((o) => orderBelongsToCustomer(o, customer))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(offset, offset + limit)
      .map((o) => structuredClone(o));
  }
  await ensureSeeded();
  try {
    const pattern = email.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    // Two sources are merged, so fetch offset+limit from each and
    // slice after merging — a plain offset on each would skip rows.
    const fetchLimit = String(offset + limit);
    const [byId, legacyByEmail] = await Promise.all([
      customer.id && UUID_RE.test(customer.id)
        ? sbSelect("orders", {
            select: "*,order_items(*)", user_id: `eq.${customer.id}`,
            order: "created_at.desc", limit: fetchLimit,
          })
        : Promise.resolve([] as any[]),
      email
        ? sbSelect("orders", {
            select: "*,order_items(*)", email: `ilike.${pattern}`,
            user_id: "is.null", order: "created_at.desc", limit: fetchLimit,
          })
        : Promise.resolve([] as any[]),
    ]);
    const seen = new Set<string>();
    return [...byId, ...legacyByEmail]
      .map(rowToOrder)
      .filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(offset, offset + limit);
  } catch (e) {
    // Pre-migration database (no user_id column): fall back to the
    // legacy email match so order history keeps working until
    // supabase/wallet.sql is run.
    if (isMissingOrderWalletColumns(e)) return listOrdersByEmail(email, { limit, offset });
    throw e;
  }
}

/**
 * One order, only if it belongs to this account (user_id match, or
 * legacy guest order with matching email). Undefined for both "no
 * such order" and "someone else's order".
 */
export async function getOrderForCustomer(
  id: string, customer: OrderCustomerRef
): Promise<Order | undefined> {
  const order = await getOrder(id);
  return order && orderBelongsToCustomer(order, customer) ? order : undefined;
}
