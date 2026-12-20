import { randomHex } from "./crypto-util";
import { formatKobo } from "./data";

export { formatKobo };
import { isSupabaseConfigured, sbRpc, sbSelect, SupabaseError } from "./supabase";
import type {
  WalletSummary, WalletTransaction, WalletTransactionStatus, WalletTransactionType,
} from "./types";

/**
 * CUSTOMER WALLET — server-only.
 * ------------------------------
 * Production (Supabase configured): balances + ledger live in
 * Postgres (supabase/wallet.sql). Every money movement goes through
 * the wallet_credit / wallet_debit RPCs, which lock the wallet row
 * and are idempotent by `reference` (unique), so retries, double
 * clicks, verify+webhook races can never move money twice, and a
 * balance can never go negative. Owner key = the Supabase Auth uid
 * (customer.id from getCurrentCustomer).
 *
 * Demo mode (Supabase env absent): an in-memory ledger on globalThis
 * keyed by the demo account id, with the same semantics (signed
 * amounts, idempotency by reference, insufficient-balance guard).
 * Resets on restart, like the rest of demo mode.
 *
 * Graceful degradation: if the wallet tables/RPCs are not in the
 * database yet (wallet.sql not run), reads return setupPending and
 * money movements throw WalletSetupPendingError. Callers turn that
 * into a friendly "wallet is being set up" state; Paystack checkout
 * never touches this module and keeps working.
 */

export const WALLET_SETUP_PENDING_MSG =
  "Wallet is being set up right now — please pay with Paystack for now, or try again shortly.";
export const WALLET_MIN_DEPOSIT_NGN = 100;
export const WALLET_MAX_DEPOSIT_NGN = 500_000;

export class WalletSetupPendingError extends Error {
  constructor(message = WALLET_SETUP_PENDING_MSG) {
    super(message);
    this.name = "WalletSetupPendingError";
  }
}

export class InsufficientBalanceError extends Error {
  balanceKobo: number;
  requiredKobo: number;
  constructor(balanceKobo: number, requiredKobo: number) {
    super(
      `Insufficient wallet balance: you have ${formatKobo(balanceKobo)} ` +
      `but this order is ${formatKobo(requiredKobo)}. Top up your wallet or pay with Paystack.`
    );
    this.name = "InsufficientBalanceError";
    this.balanceKobo = balanceKobo;
    this.requiredKobo = requiredKobo;
  }
}

export class WalletConflictError extends Error {
  constructor(reference: string) {
    super(`Wallet reference conflict (${reference}). Please contact support on WhatsApp.`);
    this.name = "WalletConflictError";
  }
}


export const isWalletDemoMode = () => !isSupabaseConfigured();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && UUID_RE.test(v.trim());

/**
 * The wallet owner key for a signed-in customer: customer.id
 * (Supabase Auth uid in production, demo account id in demo mode).
 * Returns null in production if the id is missing/not a uid — the
 * wallet then reports setup-pending instead of guessing a key that
 * would orphan the balance later. In demo mode only, fall back to a
 * namespaced email key so local testing works even before the demo
 * id is present.
 */
export function walletOwnerId(
  customer: { id?: string | null; email: string } | null | undefined
): string | null {
  if (!customer) return null;
  const id = typeof customer.id === "string" ? customer.id.trim() : "";
  if (id) {
    if (isSupabaseConfigured() && !isUuid(id)) return null;
    return id;
  }
  if (!isSupabaseConfigured() && customer.email)
    return `demo:${customer.email.trim().toLowerCase()}`;
  return null;
}

/**
 * True when an error means "wallet schema not installed yet":
 * missing table (42P01 / PGRST205), missing RPC (42883 / PGRST202),
 * missing column (42703 / PGRST204), or PostgREST 404s naming the
 * wallet objects / schema cache.
 */
export function isWalletSetupError(e: unknown): boolean {
  if (e instanceof WalletSetupPendingError) return true;
  const code = e instanceof SupabaseError ? e.code : undefined;
  if (code && ["42P01", "42883", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(code))
    return true;
  const msg = e instanceof Error ? e.message : String(e ?? "");
  if (/INSUFFICIENT_BALANCE|WALLET_REFERENCE_CONFLICT/.test(msg)) return false;
  if (/relation .* does not exist|function .* does not exist|column .* does not exist/i.test(msg))
    return true;
  if (/could not find (the )?(table|function|column)/i.test(msg)) return true;
  if (/schema cache/i.test(msg) && /wallet/i.test(msg)) return true;
  if (e instanceof SupabaseError && e.status === 404 && /wallet/i.test(msg)) return true;
  return false;
}

/** Translate a Supabase/RPC error into a typed wallet error. */
function mapWalletError(e: unknown, reference: string, requiredKobo = 0): Error {
  if (e instanceof WalletSetupPendingError || e instanceof InsufficientBalanceError ||
      e instanceof WalletConflictError)
    return e;
  const msg = e instanceof Error ? e.message : String(e ?? "");
  const insuff = msg.match(/INSUFFICIENT_BALANCE(?:\s+balance_kobo=(\d+))?/);
  if (insuff)
    return new InsufficientBalanceError(Number(insuff[1] ?? 0), requiredKobo);
  if (/WALLET_REFERENCE_CONFLICT/.test(msg)) return new WalletConflictError(reference);
  if (isWalletSetupError(e)) return new WalletSetupPendingError();
  return e instanceof Error ? e : new Error(msg || "Wallet operation failed.");
}

export interface WalletMovementResult {
  transaction: WalletTransaction;
  balanceKobo: number;
  /** True when this reference had already been applied (retry/race). */
  alreadyApplied: boolean;
}

const rowToTransaction = (r: any): WalletTransaction => ({
  id: String(r.id),
  userId: String(r.user_id),
  type: r.type as WalletTransactionType,
  amountKobo: Number(r.amount_kobo),
  balanceAfterKobo: r.balance_after_kobo == null ? null : Number(r.balance_after_kobo),
  status: r.status as WalletTransactionStatus,
  reference: String(r.reference),
  orderCode: r.order_code ?? null,
  description: r.description ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at ?? r.created_at,
});

const movementFromRpc = (r: any): WalletMovementResult => ({
  transaction: rowToTransaction(r),
  balanceKobo: Number(r.balance_kobo ?? r.balance_after_kobo ?? 0),
  alreadyApplied: r.already_applied === true,
});

/* ============================================================
 * DEMO MODE — in-memory ledger (same semantics as the RPCs).
 * Mutations are synchronous between check and apply, so concurrent
 * requests in one process cannot interleave mid-movement.
 * ============================================================ */

interface DemoWallet {
  email: string;
  balanceKobo: number;
  transactions: WalletTransaction[];
}

interface DemoWalletDB {
  wallets: Map<string, DemoWallet>;
  byReference: Map<string, WalletTransaction>;
}

const g = globalThis as unknown as { __walletDb?: DemoWalletDB };
const demoDb: DemoWalletDB = (g.__walletDb ??= { wallets: new Map(), byReference: new Map() });

function demoWallet(ownerId: string, email: string): DemoWallet {
  let w = demoDb.wallets.get(ownerId);
  if (!w) {
    w = { email, balanceKobo: 0, transactions: [] };
    demoDb.wallets.set(ownerId, w);
  } else if (email) {
    w.email = email;
  }
  return w;
}

const nowIso = () => new Date().toISOString();
const cloneTxn = (t: WalletTransaction): WalletTransaction => ({ ...t });

function demoCheckExisting(
  reference: string, ownerId: string, type: WalletTransactionType,
  signedAmountKobo: number, orderCode?: string | null
): WalletTransaction | null {
  const existing = demoDb.byReference.get(reference);
  if (!existing) return null;
  if (existing.userId !== ownerId || existing.type !== type ||
      existing.amountKobo !== signedAmountKobo ||
      (existing.orderCode && orderCode && existing.orderCode !== orderCode))
    throw new WalletConflictError(reference);
  return existing;
}

function demoApply(
  ownerId: string, email: string, type: WalletTransactionType,
  amountKobo: number, reference: string,
  orderCode: string | null | undefined, description: string | null | undefined,
  direction: "credit" | "debit"
): WalletMovementResult {
  if (!Number.isInteger(amountKobo) || amountKobo <= 0)
    throw new Error("Wallet amount must be a positive whole number of kobo.");
  const signed = direction === "credit" ? amountKobo : -amountKobo;
  const wallet = demoWallet(ownerId, email);
  const existing = demoCheckExisting(reference, ownerId, type, signed, orderCode);
  if (existing?.status === "successful")
    return { transaction: cloneTxn(existing), balanceKobo: wallet.balanceKobo, alreadyApplied: true };
  if (direction === "debit" && wallet.balanceKobo < amountKobo)
    throw new InsufficientBalanceError(wallet.balanceKobo, amountKobo);
  wallet.balanceKobo += signed;
  if (existing) {
    existing.status = "successful";
    existing.balanceAfterKobo = wallet.balanceKobo;
    existing.orderCode = orderCode ?? existing.orderCode;
    existing.description = description ?? existing.description;
    existing.updatedAt = nowIso();
    return { transaction: cloneTxn(existing), balanceKobo: wallet.balanceKobo, alreadyApplied: false };
  }
  const txn: WalletTransaction = {
    id: `wtxn-${randomHex(8)}`,
    userId: ownerId, type, amountKobo: signed,
    balanceAfterKobo: wallet.balanceKobo, status: "successful",
    reference, orderCode: orderCode ?? null,
    description: description ?? null, createdAt: nowIso(), updatedAt: nowIso(),
  };
  wallet.transactions.push(txn);
  demoDb.byReference.set(reference, txn);
  return { transaction: cloneTxn(txn), balanceKobo: wallet.balanceKobo, alreadyApplied: false };
}

/* ============================================================
 * Public API
 * ============================================================ */

function requireOwner(ownerId: string | null): string {
  if (!ownerId) throw new WalletSetupPendingError();
  if (isSupabaseConfigured() && !isUuid(ownerId)) throw new WalletSetupPendingError();
  return ownerId;
}

/** Default wallet-history page size (newest first). */
export const WALLET_TXN_PAGE_SIZE = 50;
const clampPage = (limit?: number, offset?: number) => ({
  limit: Math.min(100, Math.max(1, Math.round(limit ?? WALLET_TXN_PAGE_SIZE) || WALLET_TXN_PAGE_SIZE)),
  offset: Math.max(0, Math.round(offset ?? 0) || 0),
});

/**
 * Wallet balance + one page of history (newest first).
 * Backward compatible: no page args = first 50 transactions, as
 * before, plus hasMore/nextOffset for "load more". One extra row
 * is fetched to know whether an older page exists without a
 * separate count query. Offset paging can repeat a row if a new
 * transaction lands between pages; clients dedupe by id.
 */
export async function getWallet(
  ownerId: string | null, email = "",
  page: { limit?: number; offset?: number } = {}
): Promise<WalletSummary> {
  const demo = isWalletDemoMode();
  const { limit, offset } = clampPage(page.limit, page.offset);
  if (!ownerId || (!demo && !isUuid(ownerId))) {
    return {
      setupPending: true, demo, balanceKobo: 0, balanceNgn: 0, transactions: [],
      hasMore: false, nextOffset: offset,
      message: WALLET_SETUP_PENDING_MSG,
    };
  }
  if (demo) {
    const w = demoWallet(ownerId, email);
    const sorted = [...w.transactions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const rows = sorted.slice(offset, offset + limit);
    return {
      setupPending: false, demo, balanceKobo: w.balanceKobo,
      balanceNgn: w.balanceKobo / 100,
      transactions: rows.map(cloneTxn),
      hasMore: sorted.length > offset + rows.length,
      nextOffset: offset + rows.length,
    };
  }
  try {
    const [walletRows, txnRows] = await Promise.all([
      sbSelect("wallets", {
        select: "user_id,email,balance_kobo,created_at,updated_at",
        user_id: `eq.${ownerId}`, limit: "1",
      }),
      sbSelect("wallet_transactions", {
        select: "*", user_id: `eq.${ownerId}`,
        order: "created_at.desc",
        limit: String(limit + 1), offset: String(offset),
      }),
    ]);
    const balanceKobo = Number(walletRows[0]?.balance_kobo ?? 0);
    const hasMore = txnRows.length > limit;
    const rows = hasMore ? txnRows.slice(0, limit) : txnRows;
    return {
      setupPending: false, demo, balanceKobo, balanceNgn: balanceKobo / 100,
      transactions: rows.map(rowToTransaction),
      hasMore, nextOffset: offset + rows.length,
    };
  } catch (e) {
    if (isWalletSetupError(e)) {
      return {
        setupPending: true, demo, balanceKobo: 0, balanceNgn: 0, transactions: [],
        hasMore: false, nextOffset: offset,
        message: WALLET_SETUP_PENDING_MSG,
      };
    }
    throw e;
  }
}

/**
 * Balance only (one indexed PK lookup, no history page). Used by
 * deposit confirmation, which previously loaded 50 transactions
 * just to report the balance. Null when the wallet does not exist
 * yet / schema is not installed; throws on real DB errors.
 */
export async function getWalletBalanceKobo(
  ownerId: string | null
): Promise<number | null> {
  if (!ownerId) return null;
  if (isWalletDemoMode())
    return demoDb.wallets.get(ownerId)?.balanceKobo ?? 0;
  if (!isUuid(ownerId)) return null;
  try {
    const rows = await sbSelect("wallets", {
      select: "balance_kobo", user_id: `eq.${ownerId}`, limit: "1",
    });
    return rows[0] ? Number(rows[0].balance_kobo ?? 0) : 0;
  } catch (e) {
    if (isWalletSetupError(e)) return null;
    throw e;
  }
}

/** One ledger row by its idempotency reference (null when absent). */
export async function getWalletTransactionByReference(
  reference: string
): Promise<WalletTransaction | null> {
  if (isWalletDemoMode()) {
    const txn = demoDb.byReference.get(reference);
    return txn ? cloneTxn(txn) : null;
  }
  try {
    const rows = await sbSelect("wallet_transactions", {
      select: "*", reference: `eq.${reference}`, limit: "1",
    });
    return rows[0] ? rowToTransaction(rows[0]) : null;
  } catch (e) {
    throw mapWalletError(e, reference);
  }
}

/**
 * Recent wallet ledger rows for support, matched by account id
 * and/or wallet email. Transactions only — callers must not expose
 * balanceAfterKobo (that reveals the customer's balance).
 */
export async function listWalletTransactionsForSupport(input: {
  userId?: string | null;
  email?: string;
  limit?: number;
}): Promise<WalletTransaction[]> {
  const limit = Math.min(25, Math.max(1, input.limit ?? 8));
  const email = (input.email ?? "").trim().toLowerCase();
  if (isWalletDemoMode()) {
    const rows: WalletTransaction[] = [];
    for (const [ownerId, wallet] of demoDb.wallets) {
      if (ownerId === input.userId || (email && wallet.email.trim().toLowerCase() === email))
        rows.push(...wallet.transactions);
    }
    const seen = new Set<string>();
    return rows
      .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(cloneTxn);
  }
  try {
    const ownerIds = new Set<string>();
    if (input.userId && isUuid(input.userId)) ownerIds.add(input.userId);
    if (email) {
      const pattern = email.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      const wallets = await sbSelect("wallets", {
        select: "user_id", email: `ilike.${pattern}`, limit: "5",
      }).catch(() => []);
      for (const w of wallets) if (w.user_id) ownerIds.add(String(w.user_id));
    }
    if (!ownerIds.size) return [];
    const batches = await Promise.all(
      [...ownerIds].map((ownerId) =>
        sbSelect("wallet_transactions", {
          select: "*", user_id: `eq.${ownerId}`,
          order: "created_at.desc", limit: String(limit),
        }).catch(() => [])
      )
    );
    const seen = new Set<string>();
    return batches.flat().map(rowToTransaction)
      .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  } catch (e) {
    if (isWalletSetupError(e)) return [];
    throw e;
  }
}

export async function createPendingDeposit(input: {
  ownerId: string | null; email: string; amountKobo: number;
  reference: string; description?: string;
}): Promise<WalletMovementResult> {
  const ownerId = requireOwner(input.ownerId);
  if (!Number.isInteger(input.amountKobo) || input.amountKobo <= 0)
    throw new Error("Deposit amount must be a positive whole number of kobo.");
  const description = input.description ?? "Wallet deposit";
  if (isWalletDemoMode()) {
    const wallet = demoWallet(ownerId, input.email);
    const existing = demoCheckExisting(
      input.reference, ownerId, "deposit", input.amountKobo, null);
    if (existing) {
      return {
        transaction: cloneTxn(existing), balanceKobo: wallet.balanceKobo,
        alreadyApplied: existing.status === "successful",
      };
    }
    const txn: WalletTransaction = {
      id: `wtxn-${randomHex(8)}`, userId: ownerId, type: "deposit",
      amountKobo: input.amountKobo, balanceAfterKobo: null, status: "pending",
      reference: input.reference, orderCode: null, description,
      createdAt: nowIso(), updatedAt: nowIso(),
    };
    wallet.transactions.push(txn);
    demoDb.byReference.set(input.reference, txn);
    return { transaction: cloneTxn(txn), balanceKobo: wallet.balanceKobo, alreadyApplied: false };
  }
  try {
    const r = await sbRpc("wallet_create_pending_deposit", {
      p_user_id: ownerId, p_email: input.email, p_amount_kobo: input.amountKobo,
      p_reference: input.reference, p_description: description, p_metadata: {},
    });
    return movementFromRpc(r);
  } catch (e) {
    throw mapWalletError(e, input.reference);
  }
}

export async function creditWallet(input: {
  ownerId: string | null; email: string; amountKobo: number; reference: string;
  type?: Extract<WalletTransactionType, "deposit" | "refund" | "adjustment">;
  orderCode?: string | null; description?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<WalletMovementResult> {
  const ownerId = requireOwner(input.ownerId);
  const type = input.type ?? "deposit";
  if (isWalletDemoMode())
    return demoApply(ownerId, input.email, type, input.amountKobo, input.reference,
      input.orderCode, input.description, "credit");
  try {
    const r = await sbRpc("wallet_credit", {
      p_user_id: ownerId, p_email: input.email, p_amount_kobo: input.amountKobo,
      p_reference: input.reference, p_type: type,
      p_order_code: input.orderCode ?? null,
      p_description: input.description ?? null,
      p_metadata: input.metadata ?? {},
    });
    return movementFromRpc(r);
  } catch (e) {
    throw mapWalletError(e, input.reference);
  }
}

export async function debitWallet(input: {
  ownerId: string | null; email: string; amountKobo: number; reference: string;
  type?: Extract<WalletTransactionType, "payment" | "adjustment">;
  orderCode?: string | null; description?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<WalletMovementResult> {
  const ownerId = requireOwner(input.ownerId);
  const type = input.type ?? "payment";
  if (isWalletDemoMode())
    return demoApply(ownerId, input.email, type, input.amountKobo, input.reference,
      input.orderCode, input.description, "debit");
  try {
    const r = await sbRpc("wallet_debit", {
      p_user_id: ownerId, p_email: input.email, p_amount_kobo: input.amountKobo,
      p_reference: input.reference, p_type: type,
      p_order_code: input.orderCode ?? null,
      p_description: input.description ?? null,
      p_metadata: input.metadata ?? {},
    });
    return movementFromRpc(r);
  } catch (e) {
    throw mapWalletError(e, input.reference, input.amountKobo);
  }
}


/**
 * Dispute/reversal clawback (Batch 1): freeze value back out of a
 * wallet after a Paystack chargeback/refund of a deposit (or of an
 * order that was auto-refunded to wallet). Debits only what is
 * actually there — never drives the balance negative — and is
 * idempotent by reference, so dispute + refund webhooks for the same
 * charge can never claw back twice. Returns the shortfall admin
 * still needs to recover manually. A zero balance writes no ledger
 * row, so a later dispute reminder can still claw back if funds
 * land in the meantime.
 */
export async function clawbackWallet(input: {
  ownerId: string | null; email: string; amountKobo: number;
  reference: string; description?: string;
}): Promise<{ clawedKobo: number; shortfallKobo: number; alreadyApplied: boolean }> {
  const ownerId = requireOwner(input.ownerId);
  const existing = await getWalletTransactionByReference(input.reference).catch(() => null);
  if (existing?.status === "successful")
    return { clawedKobo: Math.abs(existing.amountKobo),
      shortfallKobo: Math.max(0, input.amountKobo - Math.abs(existing.amountKobo)),
      alreadyApplied: true };
  for (let attempt = 0; attempt < 3; attempt++) {
    const balance = (await getWalletBalanceKobo(ownerId).catch(() => null)) ?? 0;
    const claw = Math.min(balance, input.amountKobo);
    if (claw <= 0) return { clawedKobo: 0, shortfallKobo: input.amountKobo, alreadyApplied: false };
    try {
      const r = await debitWallet({ ownerId, email: input.email, amountKobo: claw,
        reference: input.reference, type: "adjustment",
        description: input.description ?? "Payment reversal adjustment",
        metadata: { reason: "paystack_reversal" } });
      return { clawedKobo: claw, shortfallKobo: input.amountKobo - claw,
        alreadyApplied: r.alreadyApplied };
    } catch (e) {
      if (e instanceof WalletConflictError)
        return { clawedKobo: claw, shortfallKobo: input.amountKobo - claw, alreadyApplied: true };
      if (e instanceof InsufficientBalanceError) continue; // balance moved; retry smaller
      throw e;
    }
  }
  const balance = (await getWalletBalanceKobo(ownerId).catch(() => null)) ?? 0;
  return { clawedKobo: 0, shortfallKobo: input.amountKobo, alreadyApplied: false };
}

/** Pending -> failed only; successful rows are returned unchanged. */
export async function markWalletTransactionFailed(
  reference: string, ownerId?: string | null
): Promise<WalletMovementResult | null> {
  if (isWalletDemoMode()) {
    const txn = demoDb.byReference.get(reference);
    if (!txn) return null;
    if (ownerId && txn.userId !== ownerId) throw new WalletConflictError(reference);
    if (txn.status === "pending") {
      txn.status = "failed";
      txn.updatedAt = nowIso();
    }
    const wallet = demoDb.wallets.get(txn.userId);
    return {
      transaction: cloneTxn(txn), balanceKobo: wallet?.balanceKobo ?? 0,
      alreadyApplied: txn.status === "successful",
    };
  }
  try {
    const r = await sbRpc("wallet_mark_failed", {
      p_reference: reference,
      p_user_id: ownerId && isUuid(ownerId) ? ownerId : null,
    });
    if (!r || r.found === false) return null;
    return movementFromRpc(r);
  } catch (e) {
    throw mapWalletError(e, reference);
  }
}

/** Admin visibility: total customer balance held (a liability). */
export async function getAdminWalletTotals(): Promise<{
  setupPending: boolean; totalBalanceKobo: number; walletCount: number;
}> {
  if (isWalletDemoMode()) {
    let total = 0;
    for (const w of demoDb.wallets.values()) total += w.balanceKobo;
    return { setupPending: false, totalBalanceKobo: total, walletCount: demoDb.wallets.size };
  }
  try {
    // Page through balances in bounded chunks (previously one
    // 10,000-row fetch that silently undercounted beyond that).
    // PostgREST aggregates are disabled by default on Supabase, so
    // summing client-side in chunks is the no-new-SQL option; the
    // wallet count here is customers, not transactions.
    const CHUNK = 1000;
    let totalBalanceKobo = 0;
    let walletCount = 0;
    for (let offset = 0; ; offset += CHUNK) {
      const rows = await sbSelect("wallets", {
        select: "balance_kobo", order: "user_id.asc",
        limit: String(CHUNK), offset: String(offset),
      });
      totalBalanceKobo += rows.reduce(
        (s: number, r: any) => s + Number(r.balance_kobo ?? 0), 0);
      walletCount += rows.length;
      if (rows.length < CHUNK) break;
    }
    return { setupPending: false, totalBalanceKobo, walletCount };
  } catch (e) {
    if (isWalletSetupError(e))
      return { setupPending: true, totalBalanceKobo: 0, walletCount: 0 };
    throw e;
  }
}
