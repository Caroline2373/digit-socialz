import { NextResponse } from "next/server";
import { getOrderByReference } from "@/lib/store";
import {
  confirmWalletDeposit, parsePaystackMetadata, verifyAndFulfill,
  verifyWebhookSignature, WalletDepositMismatchError,
} from "@/lib/payments";
import { markWalletTransactionFailed } from "@/lib/wallet";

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
    if (isWalletDeposit && reference) {
      if (event.event === "charge.success") {
        await confirmWalletDeposit(reference); // idempotent credit
      } else if (event.event === "charge.failed") {
        await markWalletTransactionFailed(reference).catch(() => null);
      }
    } else if (event.event === "charge.success") {
      const order = await getOrderByReference(reference);
      // Wallet orders never enter the Paystack flow (verifyAndFulfill
      // also guards this); only Paystack orders are fulfilled here.
      if (order && order.paymentMethod !== "wallet")
        await verifyAndFulfill(order); // idempotent
    }
  } catch (e) {
    console.error("[webhook]", e);
    if (isWalletDeposit && !(e instanceof WalletDepositMismatchError)) {
      // Ask Paystack to retry: the customer paid, and the credit
      // must land once the transient problem (or wallet setup) is
      // resolved. Setup-pending is the common case pre-migration.
      return NextResponse.json({ error: "Wallet credit pending — please retry" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
