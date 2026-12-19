import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { randomHex } from "@/lib/crypto-util";
import {
  initializeWalletDeposit, isDemoPayments,
  paymentsNotConfigured, PAYMENTS_NOT_CONFIGURED_MSG,
} from "@/lib/payments";
import {
  createPendingDeposit, markWalletTransactionFailed, walletOwnerId,
  WALLET_MAX_DEPOSIT_NGN, WALLET_MIN_DEPOSIT_NGN, WalletSetupPendingError,
} from "@/lib/wallet";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/deposit { amountNgn }
 * -> { demo, reference, authorizationUrl, amountNgn }
 *
 * Order of operations: validate -> create the PENDING ledger row ->
 * initialize Paystack. If the wallet schema is not installed yet we
 * stop before Paystack, so we never take money we cannot credit.
 * If initialize fails, the pending row is marked failed.
 * The credit itself happens in /api/wallet/verify and/or the
 * Paystack webhook, idempotently by reference.
 */
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Sign in to top up your wallet." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const amountNgn = typeof body?.amountNgn === "string"
    ? Number(body.amountNgn)
    : body?.amountNgn;
  if (!Number.isInteger(amountNgn) ||
      amountNgn < WALLET_MIN_DEPOSIT_NGN || amountNgn > WALLET_MAX_DEPOSIT_NGN) {
    return NextResponse.json(
      {
        error: `Enter a whole amount between ₦${WALLET_MIN_DEPOSIT_NGN.toLocaleString("en-GB")} ` +
          `and ₦${WALLET_MAX_DEPOSIT_NGN.toLocaleString("en-GB")}.`,
      },
      { status: 400 }
    );
  }

  // Rate limit (per-isolate): each deposit creates a pending ledger
  // row + a Paystack transaction. Recorded only after auth +
  // amount validation, so typos don't burn quota.
  const blocked = enforceRateLimits([
    { key: `deposit:user:${customer.id ?? customer.email}`, rule: { limit: 15, windowMs: 60 * 60_000 } },
    { key: `deposit:ip:${clientIp(req)}`, rule: { limit: 45, windowMs: 60 * 60_000 } },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many top-up attempts. Please wait a while and try again."
    );

  try { await verifyTransactionPin(customer.id, body?.pin); }
  catch (e) {
    if (e instanceof PinError)
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
  const ownerId = walletOwnerId(customer);
  if (!ownerId) {
    return NextResponse.json(
      { setupPending: true, error: new WalletSetupPendingError().message },
      { status: 503 }
    );
  }
  if (paymentsNotConfigured())
    return NextResponse.json({ error: PAYMENTS_NOT_CONFIGURED_MSG }, { status: 503 });

  const reference = `wdep_${randomHex(16)}`;
  try {
    await createPendingDeposit({
      ownerId, email: customer.email, amountKobo: amountNgn * 100, reference,
      description: "Wallet deposit",
    });
  } catch (e) {
    if (e instanceof WalletSetupPendingError)
      return NextResponse.json({ setupPending: true, error: e.message }, { status: 503 });
    console.error("[wallet] createPendingDeposit failed:",
      e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not start the deposit. Please try again in a moment." },
      { status: 500 }
    );
  }

  try {
    const origin = new URL(req.url).origin;
    // Preserve a safe internal return path (e.g. /checkout) so the
    // customer can head straight back after topping up.
    const returnTo = typeof body?.returnTo === "string" &&
      /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(body.returnTo)
      ? body.returnTo : "";
    const callbackUrl = `${origin}/account/wallet?reference=${encodeURIComponent(reference)}` +
      (returnTo ? `&return=${encodeURIComponent(returnTo)}` : "");
    const result = await initializeWalletDeposit({
      email: customer.email, amountNgn, reference,
      userId: ownerId, callbackUrl,
    });
    return NextResponse.json({ ...result, amountNgn, demo: isDemoPayments() });
  } catch (e) {
    // No payment page was opened: close the pending row so history
    // does not show a deposit that never started.
    await markWalletTransactionFailed(reference, ownerId).catch(() => null);
    console.error("[wallet] deposit initialize failed:",
      e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not start the payment. Please try again in a moment." },
      { status: 502 }
    );
  }
}
