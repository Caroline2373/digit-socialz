import { hmacHex, timingSafeEqualStr } from "./crypto-util";
import type { Delivery, Order } from "./types";
import { fulfillOrder, setOrderStatus, stockByVariant } from "./store";
import { sendAdminAlertEmail, sendDeliveryEmail, sendPlainEmail } from "./notify";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { allowDemoMode } from "./demo-guard";
import { cleanEnv } from "./supabase";
import {
  creditWallet, debitWallet, formatKobo, getWalletBalanceKobo, getWalletTransactionByReference,
  InsufficientBalanceError, markWalletTransactionFailed,
  WalletSetupPendingError,
} from "./wallet";

/**
 * Paystack integration + wallet checkout.
 * - With PAYSTACK_SECRET_KEY set: real initialize/verify/webhook flow.
 * - Without it, local dev: DEMO MODE — initialize returns a demo flag
 *   and the verify step "succeeds" so the full automated delivery can
 *   be tested with no real money.
 * - Without it, PRODUCTION: demo auto-approve is OFF unless
 *   ALLOW_DEMO_MODE=true is set explicitly. Otherwise initialize/
 *   verify fail with "payments not configured yet" instead of
 *   delivering stock for free on the public site.
 *
 * Wallet deposits ride the same Paystack flow with
 * metadata.purpose = "wallet_deposit"; the pending ledger row is
 * created BEFORE initialize (see /api/wallet/deposit) and credited
 * exactly once by verify and/or webhook, whichever lands first.
 * Wallet order payments never touch Paystack: debit -> fulfil, with
 * an automatic refund credit if fulfilment fails after the debit.
 */

export { allowDemoMode };
export const isDemoPayments = () => !process.env.PAYSTACK_SECRET_KEY && allowDemoMode();
export const paymentsNotConfigured = () => !process.env.PAYSTACK_SECRET_KEY && !allowDemoMode();
export const PAYMENTS_NOT_CONFIGURED_MSG =
  "Payments are not configured yet — checkout is not open. Please try again later or contact support on WhatsApp.";
const PAYSTACK_API = "https://api.paystack.co";
/* ---- Paystack test/live mode guard (Batch 1, 2026-12-20) ----
 * Expected mode: PAYSTACK_EXPECTED_MODE (or PAYSTACK_MODE) env when
 * set to "test"/"live", otherwise the mode of the configured secret
 * key. Today the store runs test keys with no expected-mode env, so
 * testing keeps working. At launch, set live keys AND
 * PAYSTACK_EXPECTED_MODE=live together: from then on a test key left
 * in place, a mismatched public key, or a verified transaction whose
 * Paystack `domain` is "test" can never deliver stock, credit a
 * wallet, activate a seller plan or pay a seller order. */
export type PaystackMode = "test" | "live";
export function paystackKeyMode(): PaystackMode | null {
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (key.startsWith("sk_live_")) return "live";
  if (key.startsWith("sk_test_")) return "test";
  return null;
}
export function paystackExpectedMode(): PaystackMode | null {
  const raw = cleanEnv(process.env.PAYSTACK_EXPECTED_MODE || process.env.PAYSTACK_MODE).toLowerCase();
  if (raw === "live" || raw === "test") return raw;
  return paystackKeyMode();
}
/** Non-null = misconfiguration that must block charging/delivering. */
export function paystackModeMismatch(): string | null {
  const keyMode = paystackKeyMode();
  if (!keyMode) return null; // demo / not-configured handled elsewhere
  const expected = paystackExpectedMode();
  if (expected && expected !== keyMode)
    return `Paystack secret key is ${keyMode} mode but ${expected} mode is expected`;
  const pub = cleanEnv(process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY);
  if (pub.startsWith("pk_live_") && keyMode !== "live")
    return "Paystack public key is live but secret key is test";
  if (pub.startsWith("pk_test_") && keyMode !== "test")
    return "Paystack public key is test but secret key is live";
  return null;
}
export class PaystackModeError extends Error {}
/** Fail closed before initialize/verify when keys disagree with the
 * expected mode. Customer sees a plain retry message; the detail is
 * logged + alerted for admin (never shown to customers). */
export function assertPaystackMode(): void {
  const mismatch = paystackModeMismatch();
  if (!mismatch) return;
  console.error(`[paystack] MODE GUARD BLOCKED: ${mismatch}`);
  void notifyAdminTelegramAlert({ title: "🚨 Paystack test/live mismatch — payments blocked",
    lines: [mismatch, "Fix the Paystack keys / PAYSTACK_EXPECTED_MODE in Cloudflare. Nothing was charged or delivered."] });
  throw new PaystackModeError("Card payment is temporarily unavailable. Please try again shortly or pay from your wallet — nothing was charged.");
}
/** A verified transaction must belong to the expected domain. Older
 * verify replies without `domain` pass (key mode already checked). */
export function paystackDomainOk(data: any): boolean {
  const domain = String(data?.domain ?? "").toLowerCase();
  if (domain !== "test" && domain !== "live") return true;
  const expected = paystackExpectedMode();
  return !expected || domain === expected;
}


const paystackHeaders = () => ({
  Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
  "Content-Type": "application/json",
});

/** Paystack metadata sometimes round-trips as a JSON string. */
export function parsePaystackMetadata(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw))
    return raw as Record<string, unknown>;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch { /* not JSON: no metadata */ }
  }
  return {};
}

export async function initializePayment(order: Order, callbackUrl: string) {
  if (order.paymentMethod === "wallet")
    throw new Error("This order is paid from the wallet — no Paystack payment is needed.");
  if (paymentsNotConfigured()) throw new Error(PAYMENTS_NOT_CONFIGURED_MSG);
  if (isDemoPayments()) {
    return { demo: true as const, reference: order.reference, authorizationUrl: null };
  }
  assertPaystackMode();
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: paystackHeaders(),
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      email: order.email,
      amount: order.totalNgn * 100, // Paystack amount is in kobo
      currency: "NGN",
      reference: order.reference,
      callback_url: callbackUrl,
      metadata: {
        purpose: "order",
        orderId: order.id,
        ...(order.userId ? { user_id: order.userId } : {}),
        customerName: order.customerName, whatsapp: order.whatsapp,
      },
    }),
  });
  const json = await res.json();
  if (!json.status) throw new Error(json.message || "Paystack initialize failed");
  return { demo: false as const, reference: order.reference, authorizationUrl: json.data.authorization_url as string };
}

/**
 * Paid but could not be fulfilled (out of stock at allocation, or
 * a fulfilment error after Paystack took the money): automatically
 * credit the full order total back to the customer's wallet and
 * alert admin + customer (Phase 2). The credit reference is
 * refund_<order reference>, so verify/webhook races and retries
 * can never credit twice; verifyAndFulfill also checks for that
 * credit before fulfilling, so a refunded order can never later
 * deliver as well (no double value). If the credit itself fails,
 * this throws so the webhook retries and admin is alerted — the
 * customer is never silently left paid-and-empty-handed.
 */
async function refundPaidUnfulfilled(order: Order, cause: unknown) {
  const reason = cause instanceof Error ? cause.message : String(cause);
  console.error(
    `[payments] PAID BUT UNFULFILLED order ${order.id} (${formatKobo(order.totalNgn * 100)}): ${reason}`
  );
  let credited: Awaited<ReturnType<typeof creditWallet>>;
  try {
    credited = await creditWallet({
      ownerId: order.userId ?? null,
      email: order.email,
      amountKobo: order.totalNgn * 100,
      reference: `refund_${order.reference}`,
      type: "refund",
      orderCode: order.id,
      description: `Refund for order ${order.id} (paid, delivery could not be completed)`,
      metadata: { reason: "paid_unfulfilled" },
    });
  } catch (creditError) {
    await sendAdminAlertEmail(
      `URGENT: paid order ${order.id} unfulfilled AND auto-refund failed`,
      [
        `Order ${order.id} (${formatKobo(order.totalNgn * 100)}) was paid via Paystack but could not be fulfilled: ${reason}`,
        `The automatic wallet refund also failed: ${creditError instanceof Error ? creditError.message : String(creditError)}`,
        `Customer: ${order.customerName} <${order.email}> · reference ${order.reference}`,
        "Please refund manually (wallet credit or Paystack refund) and contact the customer.",
      ].join("\n")
    ).catch(() => null);
    throw new Error(
      "Payment received but delivery could not be completed. Our team has been alerted and will refund you — please contact support on WhatsApp with your order ID."
    );
  }
  await setOrderStatus(order, "refunded");
  if (!credited.alreadyApplied) {
    void notifyAdminTelegramAlert({ title: `⚠️ Paid order ${order.id} auto-refunded to wallet`,
      lines: [`Amount: ${formatKobo(order.totalNgn * 100)}`, `Customer: ${order.customerName}`, "Delivery could not be completed. Check stock on the website."] });
    await Promise.allSettled([
      sendAdminAlertEmail(
        `Paid order ${order.id} auto-refunded to wallet`,
        [
          `Order ${order.id} (${formatKobo(order.totalNgn * 100)}) was paid via Paystack but could not be fulfilled: ${reason}`,
          `The full amount was credited back to the customer's wallet automatically (reference refund_${order.reference}).`,
          `Customer: ${order.customerName} <${order.email}>`,
          "Check stock for the ordered plan(s) so this does not repeat.",
        ].join("\n")
      ),
      sendPlainEmail({
        to: order.email,
        name: order.customerName,
        subject: `Your Digit Socialz order ${order.id} was refunded to your wallet`,
        body: [
          `Hi ${order.customerName},`,
          "",
          `We received your payment for order ${order.id}, but we could not complete delivery, so ${formatKobo(order.totalNgn * 100)} has been credited back to your Digit Socialz wallet automatically.`,
          "You can use it for another purchase or data/airtime right away, or message support on WhatsApp if you would prefer help with a refund to your bank.",
          "",
          "Sorry for the inconvenience.",
        ].join("\n"),
      }),
    ]);
  }
  return { alreadyDelivered: false, refunded: true as const, deliveries: [] as Delivery[] };
}

/** Verify with Paystack (or auto-approve in demo), then auto-deliver. */
export async function verifyAndFulfill(order: Order) {
  if (order.status === "delivered") return { alreadyDelivered: true };
  if (order.status === "refunded")
    return { alreadyDelivered: false, refunded: true as const, deliveries: [] as Delivery[] };
  // A wallet order must only ever be fulfilled by checkoutWithWallet
  // after a real debit. Without this guard, demo auto-approve (or a
  // stray Paystack verify call) could deliver a wallet order whose
  // debit failed — stock for free.
  if (order.paymentMethod === "wallet")
    throw new Error("This order is paid from the wallet — it cannot be verified with Paystack.");
  if (paymentsNotConfigured()) throw new Error(PAYMENTS_NOT_CONFIGURED_MSG);
  if (!isDemoPayments()) {
    assertPaystackMode();
    const res = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(order.reference)}`, {
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const json = await res.json().catch(() => null);
    // Same strictness as wallet-deposit confirmation: the verified
    // transaction must be THIS order's reference, in NGN, for at
    // least the order total (amount >=, not ==, so a customer who
    // somehow overpaid is still delivered; underpayment never is).
    const ok = json?.status && json.data?.status === "success" &&
      json.data.reference === order.reference &&
      String(json.data.currency ?? "").toUpperCase() === "NGN" &&
      paystackDomainOk(json.data) &&
      Number(json.data.amount) >= order.totalNgn * 100;
    if (!ok) {
      // Inconclusive (Paystack unreachable / unknown reference):
      // do NOT mark failed — the webhook retry or a later verify
      // must still be able to deliver a genuinely paid order.
      if (!json?.status || !json.data)
        throw new Error("Could not confirm payment with Paystack yet. Please try again in a moment.");
      if (!paystackDomainOk(json.data)) {
        console.error(`[paystack] MODE GUARD: order ${order.id} verified in ${json.data.domain} domain, expected ${paystackExpectedMode()} — not delivering.`);
        void notifyAdminTelegramAlert({ title: "🚨 Paystack mode guard stopped a delivery",
          lines: [`Order: ${order.id}`, `Transaction domain: ${json.data.domain}`, `Expected: ${paystackExpectedMode()}`, "No stock was delivered. Check Paystack keys/mode."] });
        throw new PaystackModeError("This payment could not be confirmed for delivery. Please contact support with your order ID — do not pay again.");
      }
      await setOrderStatus(order, "failed");
      throw new Error("Payment not successful");
    }
  }
  // A previous attempt may have credited the wallet refund but
  // failed before marking the order refunded. Never fulfil on top
  // of that credit — finish the refund bookkeeping instead.
  const priorRefund = await getWalletTransactionByReference(
    `refund_${order.reference}`
  ).catch(() => null);
  if (priorRefund?.status === "successful") {
    await setOrderStatus(order, "refunded").catch(() => {});
    return { alreadyDelivered: false, refunded: true as const, deliveries: [] as Delivery[] };
  }
  await setOrderStatus(order, "paid");
  let deliveries: Delivery[];
  try {
    deliveries = await fulfillOrder(order); // atomic stock allocation
  } catch (e) {
    // Money taken, nothing delivered: wallet credit + alerts.
    return refundPaidUnfulfilled(order, e);
  }
  // Delivery = email + order page only (WhatsApp is support-only).
  void notifyAdminTelegramAlert({ title: `💰 New paid order ${order.id}`,
    lines: [`Amount: ${formatKobo(order.totalNgn * 100)} via Paystack`, `Customer: ${order.customerName}`,
      order.items.map((i) => `${i.productName} ${i.variantLabel} ×${i.qty}`).join(", "), "Delivered automatically."],
    buttons: [[{ text: "Orders", callback_data: "view:orders" }, { text: "Dashboard", callback_data: "view:dashboard" }]] });
  await Promise.allSettled([sendDeliveryEmail(order, deliveries)]);
  return { alreadyDelivered: false, deliveries };
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body. */
export async function verifyWebhookSignature(
  rawBody: string,
  signature: string | null
): Promise<boolean> {
  if (!process.env.PAYSTACK_SECRET_KEY || !signature) return false;
  const expected = await hmacHex("SHA-512", process.env.PAYSTACK_SECRET_KEY, rawBody);
  return timingSafeEqualStr(expected, signature);
}

/* ============================================================
 * Wallet deposits via Paystack
 * ============================================================ */

export async function initializeWalletDeposit(input: {
  email: string; amountNgn: number; reference: string;
  userId: string; callbackUrl: string;
}) {
  if (paymentsNotConfigured()) throw new Error(PAYMENTS_NOT_CONFIGURED_MSG);
  if (isDemoPayments()) {
    return { demo: true as const, reference: input.reference, authorizationUrl: null };
  }
  assertPaystackMode();
  const amountKobo = input.amountNgn * 100;
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: paystackHeaders(),
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      email: input.email,
      amount: amountKobo,
      currency: "NGN",
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: {
        purpose: "wallet_deposit",
        user_id: input.userId,
        email: input.email,
        amount: amountKobo,
        amount_kobo: amountKobo,
        amount_ngn: input.amountNgn,
      },
    }),
  });
  const json = await res.json();
  if (!json.status) throw new Error(json.message || "Paystack initialize failed");
  return {
    demo: false as const, reference: input.reference,
    authorizationUrl: json.data.authorization_url as string,
  };
}

export interface WalletDepositConfirmation {
  status: "successful" | "pending" | "failed";
  reference: string;
  amountKobo: number;
  balanceKobo: number;
  alreadyApplied: boolean;
}

/** Permanent mismatch (paid, but not creditable as-is): log + support. */
export class WalletDepositMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WalletDepositMismatchError";
  }
}

/**
 * Confirm a wallet deposit with Paystack (server-side) and credit
 * the wallet exactly once. Shared by POST /api/wallet/verify (the
 * customer's return from Paystack) and the webhook safety net.
 *
 * Validation before any credit: transaction status success, currency
 * NGN, amount EXACTLY the pending deposit amount, customer email and
 * metadata purpose/user_id matching the pending ledger row. A
 * failed/abandoned transaction marks the pending row failed; any
 * other state (ongoing/pending/processing/unknown) stays pending.
 * In demo payments mode the pending deposit is credited directly —
 * mirroring demo order auto-approve, and only in demo mode.
 *
 * `expectedOwnerId` is set when a signed-in customer asks to verify
 * their own deposit; the webhook passes none and trusts the signed
 * event + pending row + re-verification instead.
 */
export async function confirmWalletDeposit(
  reference: string, expectedOwnerId?: string | null
): Promise<WalletDepositConfirmation> {
  const pending = await getWalletTransactionByReference(reference);
  if (pending && pending.type !== "deposit")
    throw new WalletDepositMismatchError("That reference is not a wallet deposit.");
  if (pending && expectedOwnerId && pending.userId !== expectedOwnerId)
    throw new WalletDepositMismatchError("That deposit does not belong to this account.");
  if (pending?.status === "successful") {
    const balanceKobo = await getWalletBalanceKobo(pending.userId).catch(() => null);
    return {
      status: "successful", reference, amountKobo: pending.amountKobo,
      balanceKobo: balanceKobo ?? pending.balanceAfterKobo ?? 0,
      alreadyApplied: true,
    };
  }

  if (paymentsNotConfigured()) throw new Error(PAYMENTS_NOT_CONFIGURED_MSG);

  if (isDemoPayments()) {
    if (!pending)
      throw new WalletDepositMismatchError("Deposit not found. Start the deposit again from your wallet.");
    const credited = await creditWallet({
      ownerId: pending.userId, email: "", amountKobo: pending.amountKobo,
      reference, type: "deposit", description: pending.description ?? "Wallet deposit",
      metadata: { demo: true },
    });
    return {
      status: "successful", reference, amountKobo: pending.amountKobo,
      balanceKobo: credited.balanceKobo, alreadyApplied: credited.alreadyApplied,
    };
  }

  assertPaystackMode();
  const res = await fetch(
    `${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`,
    {
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
      cache: "no-store", signal: AbortSignal.timeout(15_000),
    }
  );
  const json = await res.json().catch(() => null);
  const data = json?.status ? json.data : null;
  if (!data) {
    // Paystack does not know / cannot confirm this reference yet.
    // Never mark failed on an inconclusive answer.
    const balanceKobo = pending
      ? await getWalletBalanceKobo(pending.userId).catch(() => null) : null;
    return {
      status: "pending", reference, amountKobo: pending?.amountKobo ?? 0,
      balanceKobo: balanceKobo ?? 0, alreadyApplied: false,
    };
  }

  const metadata = parsePaystackMetadata(data.metadata);
  const metaUserId = typeof metadata.user_id === "string" ? metadata.user_id : "";
  const metaEmail = typeof metadata.email === "string" ? metadata.email.toLowerCase() : "";
  const customerEmail = String(data.customer?.email ?? "").toLowerCase();
  const amountKobo = Number(data.amount);

  // Whose wallet, and how much? The pending ledger row (created by
  // us before initialize) is authoritative; metadata is the fallback
  // if that row is somehow missing but Paystack took the money.
  const ownerId = pending?.userId || metaUserId || expectedOwnerId || "";
  const expectedAmountKobo = pending?.amountKobo ??
    (Number(metadata.amount_kobo) || Number(metadata.amount) || 0);
  const expectedEmail = metaEmail || customerEmail;

  if (data.status === "failed" || data.status === "abandoned" || data.status === "reversed") {
    if (pending?.status === "pending")
      await markWalletTransactionFailed(reference, pending.userId).catch(() => null);
    const balanceKobo = ownerId
      ? await getWalletBalanceKobo(ownerId).catch(() => null) : null;
    return {
      status: "failed", reference, amountKobo: expectedAmountKobo,
      balanceKobo: balanceKobo ?? 0, alreadyApplied: false,
    };
  }
  if (data.status !== "success") {
    const balanceKobo = ownerId
      ? await getWalletBalanceKobo(ownerId).catch(() => null) : null;
    return {
      status: "pending", reference, amountKobo: expectedAmountKobo,
      balanceKobo: balanceKobo ?? 0, alreadyApplied: false,
    };
  }

  // status === success: validate everything before crediting.
  const problems: string[] = [];
  if (data.reference !== reference) problems.push("reference mismatch");
  if (!paystackDomainOk(data)) problems.push(`transaction domain is ${data.domain}, expected ${paystackExpectedMode()}`);
  if (String(data.currency ?? "").toUpperCase() !== "NGN") problems.push("currency is not NGN");
  if (!Number.isInteger(amountKobo) || amountKobo <= 0 || amountKobo !== expectedAmountKobo)
    problems.push(`amount mismatch (paid ${amountKobo}, expected ${expectedAmountKobo})`);
  if (metadata.purpose !== undefined && metadata.purpose !== "wallet_deposit")
    problems.push("metadata purpose is not wallet_deposit");
  if (pending && metaUserId && metaUserId !== pending.userId)
    problems.push("metadata user mismatch");
  if (expectedOwnerId && ownerId && ownerId !== expectedOwnerId)
    problems.push("deposit belongs to another account");
  if (!ownerId) problems.push("no wallet owner identified");
  if (expectedEmail && customerEmail && customerEmail !== expectedEmail)
    problems.push("customer email mismatch");
  if (problems.length > 0) {
    // Money was taken but cannot be safely credited automatically.
    // Do NOT mark failed (that would hide it) — log loudly for
    // manual reconciliation and tell the customer to contact support.
    console.error(
      `[wallet] deposit ${reference} paid but NOT credited: ${problems.join("; ")}`
    );
    throw new WalletDepositMismatchError(
      "Your payment was received but could not be credited automatically. " +
      "Please contact support on WhatsApp with your payment reference and we will fix it right away."
    );
  }

  const credited = await creditWallet({
    ownerId, email: customerEmail || expectedEmail, amountKobo,
    reference, type: "deposit", description: "Wallet deposit",
    metadata: { paystack_status: data.status, channel: data.channel ?? null },
  });
  if (!credited.alreadyApplied)
    void notifyAdminTelegramAlert({ title: "💰 Wallet deposit received",
      lines: [`Amount: ${formatKobo(amountKobo)}`, `Customer: ${customerEmail || expectedEmail}`] });
  return {
    status: "successful", reference, amountKobo,
    balanceKobo: credited.balanceKobo, alreadyApplied: credited.alreadyApplied,
  };
}

/* ============================================================
 * Wallet checkout: debit -> fulfil, refund on fulfilment failure
 * ============================================================ */

export class WalletCheckoutError extends Error {
  refunded: boolean;
  constructor(message: string, refunded: boolean) {
    super(message);
    this.name = "WalletCheckoutError";
    this.refunded = refunded;
  }
}

/**
 * Pay for an already-created order from the customer's wallet.
 *
 * Order of operations (money safety):
 *  1. Re-check stock (aggregated per plan) BEFORE debiting.
 *  2. Debit the wallet, reference = order reference (unique), so a
 *     retry of this exact debit is idempotent and can never charge
 *     twice. Insufficient balance -> order marked failed, no debit.
 *  3. Mark paid, then fulfil (atomic stock allocation).
 *  4. If fulfilment fails after a successful debit, automatically
 *     credit a refund (reference refund_<order reference>), mark
 *     the order failed, and surface a support message. The customer
 *     is never left debited without delivery, and never delivered
 *     without a debit.
 *
 * If the HTTP response is lost after step 3, the order is delivered
 * and visible in My purchases / email; the cart may still show the
 * items, so the customer should check My purchases before re-ordering
 * (a fresh checkout creates a new order/reference and would debit
 * again — same caveat as any non-idempotent checkout POST).
 */
export async function checkoutWithWallet(
  order: Order, ownerId: string | null
): Promise<{ deliveries: Delivery[]; balanceKobo: number }> {
  if (order.status === "delivered")
    return { deliveries: [], balanceKobo: 0 };
  // A failed/refunded wallet order must never be checked out again
  // under the same reference: the debit is idempotent by reference,
  // so re-running could fulfil without a fresh debit. The customer
  // starts a new checkout (new order + reference) instead.
  if (order.status === "failed" || order.status === "refunded")
    throw new WalletCheckoutError(
      "This checkout did not complete. Please start checkout again — nothing extra was charged.",
      order.status === "refunded"
    );

  // 1. Stock re-check, aggregated (duplicate cart lines included).
  const stock = await stockByVariant({ fresh: true });
  const wanted = new Map<string, number>();
  for (const item of order.items)
    wanted.set(item.variantId, (wanted.get(item.variantId) ?? 0) + item.qty);
  for (const item of order.items) {
    if ((stock[item.variantId] ?? 0) < (wanted.get(item.variantId) ?? 0)) {
      await setOrderStatus(order, "failed").catch(() => {});
      throw new WalletCheckoutError(
        `Out of stock: ${item.productName} ${item.variantLabel}. Nothing was charged.`,
        false
      );
    }
  }

  const totalKobo = order.totalNgn * 100;
  let balanceKobo = 0;
  let debited = false;

  // 2. Debit (skipped for a ₦0 order — nothing to charge).
  if (totalKobo > 0) {
    try {
      const debit = await debitWallet({
        ownerId, email: order.email, amountKobo: totalKobo,
        reference: order.reference, type: "payment", orderCode: order.id,
        description: `Payment for order ${order.id}`,
      });
      balanceKobo = debit.balanceKobo;
      debited = true;
    } catch (e) {
      await setOrderStatus(order, "failed").catch(() => {});
      if (e instanceof InsufficientBalanceError || e instanceof WalletSetupPendingError)
        throw e;
      throw new WalletCheckoutError(
        "Wallet payment could not be completed. Nothing was charged — please try again or pay with Paystack.",
        false
      );
    }
  }

  // 3+4. Fulfil; refund automatically if that fails after debiting.
  try {
    await setOrderStatus(order, "paid");
    const deliveries = await fulfillOrder(order);
    void notifyAdminTelegramAlert({ title: `💰 New paid order ${order.id}`,
      lines: [`Amount: ${formatKobo(totalKobo)} from wallet`, `Customer: ${order.customerName}`,
        order.items.map((i) => `${i.productName} ${i.variantLabel} ×${i.qty}`).join(", "), "Delivered automatically."],
      buttons: [[{ text: "Orders", callback_data: "view:orders" }, { text: "Dashboard", callback_data: "view:dashboard" }]] });
    await Promise.allSettled([sendDeliveryEmail(order, deliveries)]);
    return { deliveries, balanceKobo };
  } catch (e) {
    console.error(`[wallet] fulfilment failed for order ${order.id} after debit:`,
      e instanceof Error ? e.message : e);
    let refunded = !debited;
    if (debited) {
      try {
        const refund = await creditWallet({
          ownerId, email: order.email, amountKobo: totalKobo,
          reference: `refund_${order.reference}`, type: "refund",
          orderCode: order.id,
          description: `Refund for order ${order.id} (delivery could not be completed)`,
        });
        balanceKobo = refund.balanceKobo;
        refunded = true;
      } catch (refundError) {
        console.error(
          `[wallet] REFUND FAILED for order ${order.id} (${formatKobo(totalKobo)}):`,
          refundError instanceof Error ? refundError.message : refundError
        );
      }
    }
    await setOrderStatus(order, "failed").catch(() => {});
    throw new WalletCheckoutError(
      refunded
        ? `We could not complete delivery for order ${order.id}, so ${formatKobo(totalKobo)} ` +
          `has been refunded to your wallet automatically. Please try again or contact support on WhatsApp.`
        : `We could not complete delivery for order ${order.id} and the automatic refund needs help. ` +
          `Please contact support on WhatsApp with your order ID and we will refund you right away.`,
      refunded
    );
  }
}
