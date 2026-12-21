import { NextResponse } from "next/server";
import { getOrderByReference } from "@/lib/store";
import {
  confirmWalletDeposit, parsePaystackMetadata, verifyAndFulfill,
  verifyWebhookSignature, WalletDepositMismatchError,
} from "@/lib/payments";
import { markWalletTransactionFailed } from "@/lib/wallet";
import { applyCreationFee, applyPlanPayment, confirmSellerPayment, CREATION_FEE_KOBO, getStoreById, PLAN_PRICES_KOBO } from "@/lib/seller-stores";
import { paystackDomainOk } from "@/lib/payments";
import { handlePaystackReversal, REVERSAL_EVENTS } from "@/lib/paystack-reversals";

export const dynamic = "force-dynamic";

/**
 * POST /api/paystack/webhook
 * Set this URL in Paystack Dashboard -> Settings -> API Keys & Webhooks.
 * This is the safety net: even if the buyer closes the tab after paying,
 * Paystack tells us and delivery still happens automatically.
 *
 * Two kinds of charge:
 *  - Orders (metadata.purpose "order" / legacy): verify + fulfil,
 *    exactly as before.
 *  - Wallet deposits (metadata.purpose "wallet_deposit", reference
 *    wdep_…): re-verify with Paystack and credit the wallet exactly
 *    once (idempotent by reference — racing /api/wallet/verify is
 *    fine). A transient failure (e.g. wallet schema not installed
 *    yet) returns 500 so Paystack retries instead of the deposit
 *    being lost; a permanent mismatch is logged and acknowledged.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!(await verifyWebhookSignature(raw, req.headers.get("x-paystack-signature"))))
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ received: true });
  }

  const reference = typeof event.data?.reference === "string" ? event.data.reference : "";
  const metadata = parsePaystackMetadata(event.data?.metadata);
  const isWalletDeposit =
    metadata.purpose === "wallet_deposit" || reference.startsWith("wdep_");

  try {
    if (REVERSAL_EVENTS.has(String(event.event ?? ""))) {
      // Disputes/chargebacks + processed refunds: alert + freeze/
      // clawback (idempotent). Never acknowledged-and-ignored.
      await handlePaystackReversal(event);
    } else if (isWalletDeposit && reference) {
      if (event.event === "charge.success") {
        await confirmWalletDeposit(reference); // idempotent credit
      } else if (event.event === "charge.failed") {
        await markWalletTransactionFailed(reference).catch(() => null);
      }
    } else if (event.event === "charge.success" && reference.startsWith("splan_")) {
      // Seller plan safety net (idempotent): activate even if the
      // seller never returns from Paystack. Metadata must name the
      // store + plan; amount/domain must match exactly.
      const plan = metadata.plan === "premium" ? "premium" : metadata.plan === "pro" ? "pro" : null;
      const storeId = typeof metadata.store_id === "string" ? metadata.store_id : "";
      if (plan && storeId && metadata.purpose === "seller_plan"
          && Number(event.data?.amount) === PLAN_PRICES_KOBO[plan]
          && String(event.data?.currency ?? "").toUpperCase() === "NGN"
          && paystackDomainOk(event.data)) {
        const store = await getStoreById(storeId).catch(() => null);
        if (store) await applyPlanPayment(store, plan, "paystack", reference);
      }
    } else if (event.event === "charge.success" && reference.startsWith("sfee_")) {
      const storeId = typeof metadata.store_id === "string" ? metadata.store_id : "";
      if (storeId && metadata.purpose === "seller_creation"
          && Number(event.data?.amount) === CREATION_FEE_KOBO
          && String(event.data?.currency ?? "").toUpperCase() === "NGN"
          && paystackDomainOk(event.data)) {
        const store = await getStoreById(storeId).catch(() => null);
        if (store) await applyCreationFee(store, "paystack", reference);
      }
    } else if (event.event === "charge.success" && reference.startsWith("sord_")) {
      await confirmSellerPayment(reference); // idempotent
    } else if (event.event === "charge.success") {
      const order = await getOrderByReference(reference);
      // Wallet orders never enter the Paystack flow (verifyAndFulfill
      // also guards this); only Paystack orders are fulfilled here.
      if (order && order.paymentMethod !== "wallet")
        await verifyAndFulfill(order); // idempotent
    }
  } catch (e) {
    console.error("[webhook]", e);
    if (event.event === "charge.success" &&
        !(e instanceof WalletDepositMismatchError)) {
      // Ask Paystack to retry: the customer paid, and the credit /
      // delivery must land once the transient problem (DB blip,
      // wallet setup pending, stock being restocked) is resolved.
      // Previously only wallet deposits retried; a transient order
      // fulfilment failure was acknowledged and delivery depended
      // on the buyer returning to verify. Fulfilment and wallet
      // credit are both idempotent, so retries are safe. A
      // permanent mismatch is logged above and acknowledged —
      // retrying it would never succeed.
      return NextResponse.json(
        { error: isWalletDeposit ? "Wallet credit pending — please retry" : "Order fulfilment pending — please retry" },
        { status: 500 }
      );
    }
  }
  return NextResponse.json({ received: true });
}
