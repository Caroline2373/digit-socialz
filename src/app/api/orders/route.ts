import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { createOrder, IdempotencyConflictError } from "@/lib/store";
import { getCurrentCustomer, normalizeEmail } from "@/lib/customer-auth";
import { checkoutWithWallet, PAYMENTS_NOT_CONFIGURED_MSG, paymentsNotConfigured, WalletCheckoutError } from "@/lib/payments";
import {
  InsufficientBalanceError, walletOwnerId, WalletSetupPendingError,
} from "@/lib/wallet";
import type { PaymentMethod } from "@/lib/types";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";

export const dynamic = "force-dynamic";

/**
 * POST /api/orders — create an order from cart lines.
 * Sign-in required, and the order email must match the account email
 * so delivery + history always land in the right account. The order
 * records user_id (account id) + payment_method.
 *
 * paymentMethod "paystack" (default): creates a pending order; the
 * client then calls /api/paystack/initialize as before.
 * paymentMethod "wallet": creates the order, debits the wallet
 * (reference = order reference), then fulfils immediately — see
 * checkoutWithWallet for the money-safety order of operations.
 * Insufficient balance -> 402 with balance/total, order marked
 * failed, nothing charged.
 */
export async function POST(req: Request) {
  const sectionGate = await sectionApiGate("products"); if (sectionGate) return sectionGate;
  try {
    const customer = await getCurrentCustomer({ allowRefresh: true });
    if (!customer)
      return NextResponse.json(
        { error: "Sign in to place an order." },
        { status: 401 }
      );
    const body = await req.json();
    const { name, email, whatsapp, items, paymentMethod: rawMethod } = body;
    // Idempotency key (header preferred, body accepted): a retried
    // or double-submitted checkout returns the same order instead
    // of creating/charging a second one. See createOrder.
    const rawKey = req.headers.get("idempotency-key") || body.idempotencyKey;
    const idempotencyKey =
      typeof rawKey === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(rawKey)
        ? rawKey
        : null;
    let paymentMethod: PaymentMethod;
    if (rawMethod === undefined || rawMethod === "paystack") paymentMethod = "paystack";
    else if (rawMethod === "wallet") paymentMethod = "wallet";
    else
      return NextResponse.json(
        { error: "Choose a payment method: Paystack or wallet." },
        { status: 400 }
      );
    if (!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") || !whatsapp?.trim())
      return NextResponse.json({ error: "Please fill in your name, a valid email and WhatsApp number." }, { status: 400 });
    if (normalizeEmail(email) !== customer.email)
      return NextResponse.json(
        { error: `Please use your account email (${customer.email}) so your delivery and order history stay in your account.` },
        { status: 400 }
      );
    if (!Array.isArray(items) || items.length === 0)
      return NextResponse.json({ error: "Your bag is empty." }, { status: 400 });

    // Rate limit (per-isolate): order creation writes rows and, for
    // wallet payment, debits money. Generous for real shoppers
    // (incl. shared CGNAT IPs), tight enough to stop scripted abuse.
    const blocked = enforceRateLimits([
      { key: `order:user:${customer.id ?? customer.email}`, rule: { limit: 30, windowMs: 60 * 60_000 } },
      { key: `order:ip:${clientIp(req)}`, rule: { limit: 90, windowMs: 60 * 60_000 } },
    ]);
    if (blocked)
      return rateLimitedResponse(
        blocked,
        "Too many orders in a short time. Please wait a few minutes and try again, or message support on WhatsApp."
      );

    // Fail closed before creating a pending order we cannot take
    // payment for (production without Paystack, demo not allowed).
    if (paymentMethod === "paystack" && paymentsNotConfigured())
      return NextResponse.json(
        { error: PAYMENTS_NOT_CONFIGURED_MSG },
        { status: 503 }
      );

    const ownerId = walletOwnerId(customer);
    if (paymentMethod === "wallet" && !ownerId) {
      return NextResponse.json(
        { setupPending: true, error: new WalletSetupPendingError().message },
        { status: 503 }
      );
    }

    // Transaction PIN confirms EVERY payment (wallet + Paystack
    // redirect) before an order exists or money moves.
    try { await verifyTransactionPin(customer.id, body.pin); }
    catch (e) {
      if (e instanceof PinError)
        return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      throw e;
    }
    const { order, replayed } = await createOrder({
      customerName: name, email: customer.email, whatsapp, items,
      userId: ownerId, paymentMethod, idempotencyKey,
      expectedTotalNgn: typeof body.expectedTotalNgn === "number" ? body.expectedTotalNgn : null,
    });

    // Idempotent replay of a finished wallet checkout: report the
    // original outcome, never debit/fulfil a second time. A failed
    // or refunded replay asks for a fresh checkout (new key).
    if (replayed && paymentMethod === "wallet" && order.status !== "pending_payment" && order.status !== "paid") {
      if (order.status === "delivered")
        return NextResponse.json({
          id: order.id, reference: order.reference, totalNgn: order.totalNgn,
          status: order.status, paymentMethod, replayed: true,
        });
      return NextResponse.json(
        {
          error: "This checkout did not complete and nothing extra was charged. Please try checkout again.",
          id: order.id, status: order.status, paymentMethod, replayed: true,
        },
        { status: 409 }
      );
    }

    if (paymentMethod === "paystack") {
      return NextResponse.json({
        id: order.id, reference: order.reference, totalNgn: order.totalNgn,
        status: order.status, paymentMethod, replayed,
      });
    }

    try {
      const { balanceKobo } = await checkoutWithWallet(order, ownerId);
      return NextResponse.json({
        id: order.id, reference: order.reference, totalNgn: order.totalNgn,
        status: order.status, paymentMethod,
        balanceKobo, balanceNgn: balanceKobo / 100,
      });
    } catch (e) {
      if (e instanceof InsufficientBalanceError) {
        return NextResponse.json(
          {
            error: e.message, code: "INSUFFICIENT_BALANCE",
            id: order.id, status: order.status, paymentMethod,
            totalNgn: order.totalNgn,
            balanceKobo: e.balanceKobo, balanceNgn: e.balanceKobo / 100,
          },
          { status: 402 }
        );
      }
      if (e instanceof WalletSetupPendingError) {
        return NextResponse.json(
          {
            setupPending: true, error: e.message,
            id: order.id, status: order.status, paymentMethod,
            totalNgn: order.totalNgn,
          },
          { status: 503 }
        );
      }
      if (e instanceof WalletCheckoutError) {
        return NextResponse.json(
          {
            error: e.message, refunded: e.refunded,
            id: order.id, status: order.status, paymentMethod,
            totalNgn: order.totalNgn,
          },
          { status: e.refunded ? 409 : 500 }
        );
      }
      throw e;
    }
  } catch (e) {
    if (e instanceof IdempotencyConflictError)
      return NextResponse.json({ error: e.message }, { status: 409 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}
