import { cleanEnv, sbDelete, sbInsert, sbSelect, sbUpdate } from "./supabase";

/** Seller stock vault: login/link/details units, write-only for the
 * seller (masked counts only, contents never returned to seller,
 * admin lists, support or public pages). AES-GCM encrypted at rest.
 * Key: SELLER_VAULT_KEY if set before first use, otherwise derived
 * from the existing server-only Supabase secret — no new secret is
 * required and nothing is exposed to the browser. Do not rotate the
 * underlying secret without a re-encryption migration. */
const enc = new TextEncoder(); const dec = new TextDecoder();
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));
async function vaultKey(): Promise<CryptoKey> {
  const material = cleanEnv(process.env.SELLER_VAULT_KEY) ||
    `digit-socialz-seller-vault-v1:${cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY)}`;
  if (material.endsWith(":")) throw new Error("Stock vault is not configured yet.");
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(material));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function encryptUnit(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await vaultKey(), enc.encode(plain));
  return `v1.${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
export async function decryptUnit(stored: string): Promise<string> {
  const [, iv, ct] = stored.split(".");
  if (!iv || !ct) throw new Error("Stored stock could not be read.");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await vaultKey(), unb64(ct));
  return dec.decode(pt);
}
export async function unitFingerprint(plain: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(plain.trim().toLowerCase()));
  return Buffer.from(d).toString("hex");
}
export class VaultSetupError extends Error {}
const setup = (e: unknown) => /seller_stock_units|delivery_type/.test(e instanceof Error ? e.message : String(e));
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (setup(e)) throw new VaultSetupError("Stock vault setup is pending. Ask admin to run seller-vault.sql, then try again — nothing was saved.");
    throw e;
  }
}
export async function sellerVaultReady(): Promise<boolean> {
  try { await sbSelect("seller_stock_units", { select: "id", limit: "1" }); return true; }
  catch { return false; }
}
export async function vaultCounts(storeId: string): Promise<Record<string, { available: number; delivered: number }>> {
  const out: Record<string, { available: number; delivered: number }> = {};
  try {
    const rows = await sbSelect("seller_stock_units", { select: "product_id,status", store_id: `eq.${storeId}`, limit: "5000" });
    for (const r of rows) {
      out[r.product_id] ??= { available: 0, delivered: 0 };
      if (r.status === "available") out[r.product_id].available++;
      if (r.status === "delivered") out[r.product_id].delivered++;
    }
  } catch { /* pre-SQL: counts empty, dashboard shows setup note */ }
  return out;
}
async function syncProductStock(productId: string) {
  const rows = await sbSelect("seller_stock_units", { select: "id", product_id: `eq.${productId}`, status: "eq.available", limit: "5000" });
  await sbUpdate("seller_products", { id: `eq.${productId}` },
    { stock: rows.length, updated_at: new Date().toISOString() }).catch(() => []);
  return rows.length;
}
/** Bulk paste: one unit per line, or blocks separated by a line of
 * --- for multi-line logins. Duplicates (same fingerprint) skipped. */
export function parseStockUnits(raw: string): string[] {
  const text = String(raw ?? "").slice(0, 200_000);
  const blocks = text.includes("\n---") ? text.split(/\n-{3,}\n?/) : text.split(/\r?\n/);
  return [...new Set(blocks.map((b) => b.trim()).filter((b) => b.length >= 3 && b.length <= 2000))].slice(0, 500);
}
export async function addVaultStock(storeId: string, productId: string, raw: string) {
  const units = parseStockUnits(raw);
  if (!units.length) throw new Error("Paste at least one login, link or code — one per line.");
  const rows: any[] = [];
  for (const u of units) rows.push({ store_id: storeId, product_id: productId,
    ciphertext: await encryptUnit(u), fingerprint: await unitFingerprint(u), status: "available" });
  let inserted = 0;
  await guard(async () => {
    // Insert in chunks; unique(product,fingerprint) rejects dupes.
    for (const row of rows) {
      try { await sbInsert("seller_stock_units", [row]); inserted++; }
      catch (e) { if (!/duplicate|unique|23505/i.test(e instanceof Error ? e.message : String(e))) throw e; }
    }
  });
  const available = await syncProductStock(productId);
  return { added: inserted, duplicatesSkipped: units.length - inserted, available };
}
export async function removeVaultStock(storeId: string, productId: string, count: number) {
  const rows = await guard(() => sbSelect("seller_stock_units",
    { select: "id", store_id: `eq.${storeId}`, product_id: `eq.${productId}`,
      status: "eq.available", order: "created_at.desc", limit: String(Math.min(500, Math.max(1, count))) }));
  for (const r of rows) await sbDelete("seller_stock_units", { id: `eq.${r.id}`, status: "eq.available" });
  return { removed: rows.length, available: await syncProductStock(productId) };
}
/** Claim exactly `quantity` units for a paid order, exactly once:
 * units already delivered to this order are returned on replay. */
export async function claimVaultUnits(orderId: string, productId: string, quantity: number): Promise<string[]> {
  const existing = await guard(() => sbSelect("seller_stock_units",
    { order_id: `eq.${orderId}`, status: "eq.delivered", order: "delivered_at.asc", limit: "99" }));
  if (existing.length) return Promise.all(existing.map((r: any) => decryptUnit(r.ciphertext)));
  const claimed: any[] = [];
  for (let i = 0; i < quantity; i++) {
    const avail = await sbSelect("seller_stock_units",
      { product_id: `eq.${productId}`, status: "eq.available", order: "created_at.asc", limit: "1" });
    if (!avail[0]) break;
    const won = await sbUpdate("seller_stock_units",
      { id: `eq.${avail[0].id}`, status: "eq.available" },
      { status: "delivered", order_id: orderId, delivered_at: new Date().toISOString() });
    if (won[0]) claimed.push(won[0]); else i--; // lost race: retry next unit
  }
  await syncProductStock(productId).catch(() => 0);
  return Promise.all(claimed.map((r) => decryptUnit(r.ciphertext)));
}
export async function deliveredUnitsForOrder(orderId: string): Promise<string[]> {
  const rows = await guard(() => sbSelect("seller_stock_units",
    { order_id: `eq.${orderId}`, status: "eq.delivered", order: "delivered_at.asc", limit: "99" }));
  return Promise.all(rows.map((r: any) => decryptUnit(r.ciphertext)));
}
/** Refund/cancel after delivery: units are burned, never resold. */
export async function burnOrderUnits(orderId: string) {
  await sbUpdate("seller_stock_units", { order_id: `eq.${orderId}`, status: "eq.delivered" },
    { status: "burned" }).catch(() => []);
}
