import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getWallet, walletOwnerId } from "@/lib/wallet";

export const dynamic = "force-dynamic";

/**
 * GET /api/wallet -> { balanceNgn, balanceKobo, transactions,
 * setupPending, demo }
 * Signed-in customers only; the wallet is keyed by the account id
 * (customer.id), never by anything the client sends.
 */
export async function GET() {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Sign in to view your wallet." }, { status: 401 });
  try {
    const wallet = await getWallet(walletOwnerId(customer), customer.email);
    return NextResponse.json({
      setupPending: wallet.setupPending,
      demo: wallet.demo,
      balanceKobo: wallet.balanceKobo,
      balanceNgn: wallet.balanceNgn,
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
    });
  } catch (e) {
    console.error("[wallet] GET failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Could not load your wallet right now. Please refresh in a moment." },
      { status: 500 }
    );
  }
}
