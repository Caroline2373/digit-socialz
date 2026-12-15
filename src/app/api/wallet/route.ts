import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getWallet, walletOwnerId } from "@/lib/wallet";

export const dynamic = "force-dynamic";

/**
 * GET /api/wallet[?limit=&offset=] -> { balanceNgn, balanceKobo,
 * transactions, hasMore, nextOffset, setupPending, demo }
 * Signed-in customers only; the wallet is keyed by the account id
 * (customer.id), never by anything the client sends. History is
 * newest-first, 50 per page by default (clamped 1–100); older
 * pages via offset = previous nextOffset ("load more").
 * Private/no-store: balances must never be cached or shared.
 */
export async function GET(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json(
      { error: "Sign in to view your wallet." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  const params = new URL(req.url).searchParams;
  const limit = params.has("limit") ? Number(params.get("limit")) || undefined : undefined;
  const offset = params.has("offset") ? Number(params.get("offset")) || 0 : undefined;
  try {
    const wallet = await getWallet(walletOwnerId(customer), customer.email, { limit, offset });
    return NextResponse.json(
      {
        setupPending: wallet.setupPending,
        demo: wallet.demo,
        balanceKobo: wallet.balanceKobo,
        balanceNgn: wallet.balanceNgn,
        hasMore: wallet.hasMore ?? false,
        nextOffset: wallet.nextOffset ?? wallet.transactions.length,
        ...(wallet.message ? { message: wallet.message } : {}),
        transactions: wallet.transactions.map((t) => ({
          id: t.id,
          type: t.type,
          amountKobo: t.amountKobo,
          amountNgn: t.amountKobo / 100,
          balanceAfterKobo: t.balanceAfterKobo,
          status: t.status,
          reference: t.reference,
          orderCode: t.orderCode ?? null,
          description: t.description ?? null,
          createdAt: t.createdAt,
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    console.error("[wallet] GET failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not load your wallet right now. Please refresh in a moment." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
