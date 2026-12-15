import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import {
  confirmWalletDeposit, paymentsNotConfigured, PAYMENTS_NOT_CONFIGURED_MSG,
  WalletDepositMismatchError,
} from "@/lib/payments";
import { walletOwnerId, WalletSetupPendingError } from "@/lib/wallet";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/verify { reference }
 * -> { ok, status: successful|pending|failed, amountNgn, balanceNgn }
 *
 * Called when the customer returns from Paystack (and in demo mode
 * straight after deposit initialize). Verifies server-side with
 * Paystack and credits exactly once; the webhook is the safety net
 * if this never runs. Only the deposit's owner can verify it here.
 */
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Sign in to verify your deposit." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const reference = typeof body?.reference === "string" ? body.reference.trim() : "";
  if (!/^wdep_[A-Za-z0-9_-]+$/.test(reference))
    return NextResponse.json({ error: "Invalid deposit reference." }, { status: 400 });

  // Light rate limit (per-isolate): verify calls Paystack's API.
  // Generous — a customer refreshing while a deposit confirms is
  // legitimate, and crediting is idempotent by reference anyway.
  const blocked = enforceRateLimits([
    { key: `wallet-verify:user:${customer.id ?? customer.email}`, rule: { limit: 60, windowMs: 15 * 60_000 } },
    { key: `wallet-verify:ip:${clientIp(req)}`, rule: { limit: 120, windowMs: 15 * 60_000 } },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many verification attempts. Please wait a few minutes and refresh your wallet."
    );

  const ownerId = walletOwnerId(customer);
  if (!ownerId)
    return NextResponse.json(
      { setupPending: true, error: new WalletSetupPendingError().message },
      { status: 503 }
    );
  if (paymentsNotConfigured())
    return NextResponse.json({ error: PAYMENTS_NOT_CONFIGURED_MSG }, { status: 503 });

  try {
    const result = await confirmWalletDeposit(reference, ownerId);
    return NextResponse.json({
      ok: result.status === "successful",
      status: result.status,
      reference: result.reference,
      amountNgn: result.amountKobo / 100,
      balanceNgn: result.balanceKobo / 100,
      balanceKobo: result.balanceKobo,
      alreadyApplied: result.alreadyApplied,
      ...(result.status === "failed"
        ? { error: "That deposit did not go through, so nothing was added to your wallet. You can try again anytime." }
        : result.status === "pending"
          ? { error: "Your deposit is still being confirmed. Give it a moment, then refresh your wallet." }
          : {}),
    });
  } catch (e) {
    if (e instanceof WalletSetupPendingError)
      return NextResponse.json({ setupPending: true, error: e.message }, { status: 503 });
    if (e instanceof WalletDepositMismatchError)
      return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[wallet] deposit verify failed:",
      e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not verify the deposit right now. Please refresh your wallet in a moment." },
      { status: 502 }
    );
  }
}
