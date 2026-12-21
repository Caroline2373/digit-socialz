import { getOrderByReference, setOrderStatus } from "./store";
import {
  clawbackWallet, formatKobo, getWalletTransactionByReference,
} from "./wallet";
import { parsePaystackMetadata } from "./payments";
import { restoreSellerStock } from "./seller-stores";
import { isSupabaseConfigured, sbSelect, sbUpdate, sbUpsert } from "./supabase";
import { sendAdminAlertEmail } from "./notify";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { logAdminAuditEvent } from "./admin-audit";

/**
 * Paystack reversals (Batch 1): charge disputes / chargebacks and
 * processed refunds. Before this, the webhook ignored them — a
 * customer could deposit, spend, charge back, and keep both.
 *
 * Safe handling per charge kind (all idempotent, alert-first):
 *  - Wallet deposit (wdep_): claw back up to the wallet balance
 *    (freeze), report any shortfall for manual recovery.
 *  - Shop order: mark refunded so it can never re-deliver or be
 *    refunded twice; if it had already been auto-refunded to the
 *    wallet, claw that credit back. Delivered credentials cannot
 *    be un-sent — admin is alerted to revoke/replace manually.
 *  - Seller plan (splan_): mark the plan payment failed and
 *    downgrade the store to Free.
 *  - Seller order (sord_): cancel the order, restore stock, alert
 *    (seller payout must not proceed for a reversed charge).
 *  - Dispute resolved: alert only — re-crediting after a won
 *    dispute is a manual admin decision, never automatic.
 * Every event is recorded in paystack_disputes when
 * supabase/batch1-security.sql has run (best-effort before that).
 */
export const REVERSAL_EVENTS = new Set([
  "charge.dispute.create", "charge.dispute.remind",
  "charge.dispute.resolve", "refund.processed", "refund.failed",
]);

async function recordEvent(eventName: string, reference: string, amountKobo: number, data: any) {
  if (!isSupabaseConfigured() || !reference) return;
  await sbUpsert("paystack_disputes", [{
    reference, event: eventName,
    status: String(data?.status ?? data?.resolution ?? eventName).slice(0, 60),
    amount_kobo: amountKobo || null,
    detail: { dispute_id: data?.id ?? null, reason: data?.reason ?? null,
      resolution: data?.resolution ?? null },
    updated_at: new Date().toISOString(),
  }], "reference,event").catch(() => {});
}

export async function handlePaystackReversal(event: any): Promise<void> {
  const eventName = String(event?.event ?? "");
  const data = event?.data ?? {};
  // Dispute payloads nest the charge: data.transaction.reference.
  const reference = String(
    data.reference ?? data.transaction?.reference ??
    data.transaction_reference ?? "");
  const amountKobo = Number(data.amount ?? data.transaction?.amount ?? 0) || 0;
  const metadata = parsePaystackMetadata(
    data.metadata ?? data.transaction?.metadata);
  const lines: string[] = [
    `Event: ${eventName}`,
    `Reference: ${reference || "(none in payload)"}`,
    ...(amountKobo ? [`Amount: ${formatKobo(amountKobo)}`] : []),
    ...(data.reason ? [`Reason: ${String(data.reason).slice(0, 200)}`] : []),
  ];
  await recordEvent(eventName, reference, amountKobo, data);

  if (eventName === "charge.dispute.resolve" || eventName === "refund.failed") {
    lines.push(eventName === "refund.failed"
      ? "A Paystack refund FAILED — check the Paystack dashboard and refund manually if still owed."
      : "Dispute resolved. Nothing was auto-credited — review in Paystack and re-credit manually only if we won and the customer is owed.");
  } else if (reference.startsWith("wdep_") || metadata.purpose === "wallet_deposit") {
    const deposit = await getWalletTransactionByReference(reference).catch(() => null);
    if (deposit?.userId && deposit.status === "successful") {
      const claw = await clawbackWallet({
        ownerId: deposit.userId, email: "",
        amountKobo: amountKobo || deposit.amountKobo,
        reference: `paystack-reversal:${reference}`,
        description: "Wallet deposit reversed by payment provider",
      }).catch((e) => { lines.push(`Clawback error: ${e instanceof Error ? e.message : e}`); return null; });
      if (claw) lines.push(
        `Wallet clawback: ${formatKobo(claw.clawedKobo)} frozen back` +
        (claw.shortfallKobo > 0
          ? ` · SHORTFALL ${formatKobo(claw.shortfallKobo)} already spent — recover manually / restrict account.`
          : " · fully recovered."));
    } else {
      lines.push("No successful wallet deposit found for this reference — check manually.");
    }
  } else if (reference.startsWith("splan_")) {
    if (isSupabaseConfigured()) {
      const rows = await sbSelect("seller_plan_payments",
        { ref: `eq.${reference}`, limit: "1" }).catch(() => []);
      if (rows[0]) {
        await sbUpdate("seller_plan_payments", { ref: `eq.${reference}` },
          { status: "failed", updated_at: new Date().toISOString() }).catch(() => {});
        await sbUpdate("seller_stores", { id: `eq.${rows[0].store_id}` },
          { plan: "free", plan_expires_at: null, priority_support: false,
            updated_at: new Date().toISOString() }).catch(() => {});
        lines.push("Seller plan payment marked failed and store downgraded to Free.");
      } else lines.push("Seller plan payment not found — check manually.");
    }
  } else if (reference.startsWith("sfee_")) {
    if (isSupabaseConfigured()) {
      const rows = await sbSelect("seller_plan_payments", { ref: `eq.${reference}`, limit: "1" }).catch(() => []);
      if (rows[0]) {
        await sbUpdate("seller_plan_payments", { ref: `eq.${reference}` },
          { status: "failed", updated_at: new Date().toISOString() }).catch(() => {});
        await sbUpdate("seller_stores", { id: `eq.${rows[0].store_id}`, creation_fee_ref: `eq.${reference}` },
          { creation_fee_paid_at: null, creation_fee_ref: "", creation_fee_method: "",
            updated_at: new Date().toISOString() }).catch(() => {});
        lines.push("Store creation fee reversed — fee marked unpaid. Do NOT approve/open until repaid.");
      } else lines.push("Creation fee payment not found — check manually.");
    }
  } else if (reference.startsWith("sord_")) {
    if (isSupabaseConfigured()) {
      const rows = await sbSelect("seller_orders",
        { ref: `eq.${reference}`, limit: "1" }).catch(() => []);
      if (rows[0] && rows[0].status !== "cancelled") {
        await sbUpdate("seller_orders", { ref: `eq.${reference}` },
          { status: "cancelled", updated_at: new Date().toISOString() }).catch(() => {});
        await restoreSellerStock(rows[0].product_id ?? null, Number(rows[0].quantity) || 0);
        await sbUpdate("seller_earnings", { order_ref: `eq.${reference}` },
          { status: "reversed", updated_at: new Date().toISOString() }).catch(() => {});
        lines.push("Seller order cancelled and stock restored. Do NOT pay the seller for this order.");
      } else lines.push("Seller order not found / already cancelled.");
    }
  } else if (reference) {
    const order = await getOrderByReference(reference).catch(() => undefined);
    if (order) {
      const wasDelivered = order.status === "delivered";
      if (order.status !== "refunded" && order.status !== "failed")
        await setOrderStatus(order, "refunded").catch(() => {});
      lines.push(`Order ${order.id} marked refunded (was ${wasDelivered ? "DELIVERED — revoke/replace the delivered access manually" : order.status}).`);
      // Paid-but-unfulfilled orders were auto-refunded to wallet:
      // a chargeback on top would pay the customer twice.
      const priorRefund = await getWalletTransactionByReference(
        `refund_${reference}`).catch(() => null);
      if (priorRefund?.status === "successful" && order.userId) {
        const claw = await clawbackWallet({
          ownerId: order.userId, email: order.email,
          amountKobo: Math.abs(priorRefund.amountKobo),
          reference: `paystack-reversal:${reference}`,
          description: `Reversal adjustment for order ${order.id}`,
        }).catch(() => null);
        if (claw) lines.push(
          `Wallet auto-refund clawback: ${formatKobo(claw.clawedKobo)}` +
          (claw.shortfallKobo > 0 ? ` · SHORTFALL ${formatKobo(claw.shortfallKobo)} — recover manually.` : " · fully recovered."));
      }
    } else {
      lines.push("No matching order/deposit found — check the Paystack dashboard.");
    }
  }

  const title = eventName.startsWith("charge.dispute")
    ? "🚨 Paystack dispute / chargeback" : "↩️ Paystack refund event";
  void notifyAdminTelegramAlert({ title, lines });
  await sendAdminAlertEmail(`${title}: ${reference || eventName}`,
    lines.join("\n") + "\n\nReview in the Paystack dashboard (Disputes / Transactions).").catch(() => {});
  await logAdminAuditEvent("paystack_reversal", `${eventName} ${reference}`).catch(() => {});
}
