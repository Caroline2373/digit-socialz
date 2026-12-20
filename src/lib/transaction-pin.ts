import { pbkdf2Hex, randomHex, timingSafeEqualStr } from "./crypto-util";
import { isSupabaseConfigured, sbRpc, sbSelect, sbUpdate, sbUpsert } from "./supabase";

/**
 * 4-digit transaction PIN — required for EVERY payment (products
 * wallet + Paystack, VTU, Boost, seller plans, wallet top-up).
 * Set at signup; existing users set it before their first payment.
 * Stored only as salted PBKDF2 hash (admin/support can never see
 * it). 5 wrong tries locks PIN payments for 15 minutes. Forgot
 * PIN = reset with account password (profile page).
 * SQL: supabase/transaction-pin.sql. Until it is run, payments
 * fail closed with PIN_SETUP_PENDING (never silently unguarded).
 */
export const PIN_VERSION = 2; // 2 = atomic failed-attempt counting (batch1-security.sql RPC, safe fallback before it runs)
export class PinError extends Error {
  status: number; code: string;
  constructor(message: string, code: string, status = 403) {
    super(message); this.code = code; this.status = status;
  }
}
export const isValidPinFormat = (pin: unknown): pin is string =>
  typeof pin === "string" && /^\d{4}$/.test(pin);
export function pinStrengthError(pin: unknown): string | null {
  if (!isValidPinFormat(pin)) return "PIN must be exactly 4 digits.";
  const d = pin.split("").map(Number);
  if (d.every((x) => x === d[0])) return "Choose a less obvious PIN — not the same digit four times.";
  const seq = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const rev = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
  if (seq || rev) return "Choose a less obvious PIN — not 1234-style sequences.";
  if (["0000", "1111", "1212", "1122", "2580"].includes(pin)) return "That PIN is too easy to guess. Choose another.";
  return null;
}
interface PinRow {
  user_id: string; email: string; pin_hash: string; salt: string;
  iterations: number; failed_attempts: number; locked_until: string | null;
}
const ITER = 100_000, MAX_FAILS = 5, LOCK_MS = 15 * 60_000;
const g = globalThis as any;
const demoPins: Map<string, PinRow> = (g.__pinDb ??= new Map());
const isSetupErr = (e: any) =>
  /transaction_pins|relation .* does not exist|could not find|PGRST205|42703|42501/i.test(
    String(e?.message ?? e) + String(e?.code ?? ""));
const setupError = () => new PinError(
  "Transaction PIN is being set up. Please try again shortly — nothing was charged.",
  "PIN_SETUP_PENDING", 503);

async function getRow(userId: string): Promise<PinRow | null> {
  if (!isSupabaseConfigured()) return demoPins.get(userId) ?? null;
  try {
    const rows = await sbSelect("transaction_pins", { select: "*", user_id: `eq.${userId}`, limit: "1" });
    return rows[0] ?? null;
  } catch (e) { if (isSetupErr(e)) throw setupError(); throw e; }
}
async function saveRow(row: PinRow): Promise<void> {
  if (!isSupabaseConfigured()) { demoPins.set(row.user_id, row); return; }
  try {
    await sbUpsert("transaction_pins",
      [{ ...row, updated_at: new Date().toISOString() }], "user_id");
  } catch (e) { if (isSetupErr(e)) throw setupError(); throw e; }
}
async function patchRow(userId: string, patch: Partial<PinRow>): Promise<void> {
  if (!isSupabaseConfigured()) {
    const r = demoPins.get(userId); if (r) Object.assign(r, patch); return;
  }
  try {
    await sbUpdate("transaction_pins", { user_id: `eq.${userId}` },
      { ...patch, updated_at: new Date().toISOString() });
  } catch (e) { if (isSetupErr(e)) throw setupError(); throw e; }
}
const hashPin = (userId: string, pin: string, salt: string, iter = ITER) =>
  pbkdf2Hex(`pin:${userId}:${pin}`, salt, iter, 32);

export async function pinStatus(userId: string): Promise<{ set: boolean; locked: boolean; setupPending: boolean }> {
  try {
    const row = await getRow(userId);
    return { set: Boolean(row), locked: Boolean(row?.locked_until && Date.parse(row.locked_until) > Date.now()), setupPending: false };
  } catch (e) {
    if (e instanceof PinError && e.code === "PIN_SETUP_PENDING")
      return { set: false, locked: false, setupPending: true };
    throw e;
  }
}
export async function pinReady(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  try { await sbSelect("transaction_pins", { select: "user_id", limit: "1" }); return true; }
  catch { return false; }
}
/** First-time set (signup / existing user before first payment). */
export async function setTransactionPin(userId: string, email: string, pin: unknown): Promise<void> {
  const err = pinStrengthError(pin);
  if (err) throw new PinError(err, "PIN_WEAK", 400);
  if (await getRow(userId))
    throw new PinError("You already have a transaction PIN. Use Change PIN in your profile.", "PIN_ALREADY_SET", 409);
  const salt = randomHex(16);
  await saveRow({
    user_id: userId, email, salt, iterations: ITER,
    pin_hash: await hashPin(userId, pin as string, salt),
    failed_attempts: 0, locked_until: null,
  });
}
/** Replace PIN after current-PIN or account-password proof. */
export async function replaceTransactionPin(userId: string, email: string, pin: unknown): Promise<void> {
  const err = pinStrengthError(pin);
  if (err) throw new PinError(err, "PIN_WEAK", 400);
  const salt = randomHex(16);
  await saveRow({
    user_id: userId, email, salt, iterations: ITER,
    pin_hash: await hashPin(userId, pin as string, salt),
    failed_attempts: 0, locked_until: null,
  });
}
/**
 * Gate every payment. Throws PinError (nothing charged) when PIN
 * is not set / missing / wrong / locked. Wrong tries count toward
 * lockout even across payment types.
 */
export async function verifyTransactionPin(userId: string, pin: unknown): Promise<void> {
  const row = await getRow(userId);
  if (!row)
    throw new PinError("Set your 4-digit transaction PIN first, then pay. Nothing was charged.", "PIN_NOT_SET", 403);
  if (row.locked_until && Date.parse(row.locked_until) > Date.now()) {
    const mins = Math.max(1, Math.ceil((Date.parse(row.locked_until) - Date.now()) / 60_000));
    throw new PinError(`Too many wrong PIN tries. Payments are locked for about ${mins} minute${mins === 1 ? "" : "s"}. Nothing was charged.`, "PIN_LOCKED", 429);
  }
  if (!isValidPinFormat(pin))
    throw new PinError("Enter your 4-digit transaction PIN to confirm this payment. Nothing was charged.", "PIN_REQUIRED", 403);
  const candidate = await hashPin(userId, pin, row.salt, row.iterations || ITER);
  if (timingSafeEqualStr(candidate, row.pin_hash)) {
    if (row.failed_attempts || row.locked_until)
      await patchRow(userId, { failed_attempts: 0, locked_until: null }).catch(() => {});
    return;
  }
  // Atomic increment (Batch 1): parallel wrong guesses each count,
  // so the 5-try lock cannot be raced. Uses the pin_record_failure
  // RPC from supabase/batch1-security.sql; before that SQL runs it
  // falls back to the previous read-modify-write (still locked,
  // just raceable) instead of breaking payments.
  let fails = (row.failed_attempts || 0) + 1;
  let locked = fails >= MAX_FAILS;
  let recorded = false;
  if (isSupabaseConfigured()) {
    try {
      const r: any = await sbRpc("pin_record_failure", {
        p_user_id: userId, p_max_fails: MAX_FAILS,
        p_lock_seconds: Math.round(LOCK_MS / 1000),
      });
      const out = Array.isArray(r) ? r[0] : r;
      if (out && typeof out === "object") {
        locked = Boolean(out.locked);
        fails = locked ? MAX_FAILS : Number(out.failed_attempts ?? fails);
        recorded = true;
      }
    } catch { /* RPC not installed yet: fallback below */ }
  }
  if (!recorded) {
    await patchRow(userId, {
      failed_attempts: locked ? 0 : fails,
      locked_until: locked ? new Date(Date.now() + LOCK_MS).toISOString() : null,
    }).catch(() => {});
  }
  throw new PinError(
    locked
      ? "Too many wrong PIN tries. Payments are locked for 15 minutes. Nothing was charged."
      : `Wrong transaction PIN. ${MAX_FAILS - fails} tr${MAX_FAILS - fails === 1 ? "y" : "ies"} left before lock. Nothing was charged.`,
    locked ? "PIN_LOCKED" : "PIN_INCORRECT", locked ? 429 : 403);
}
export const pinErrorResponse = (e: unknown) =>
  e instanceof PinError ? { error: e.message, code: e.code, status: e.status } : null;
