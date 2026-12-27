import { NextResponse } from "next/server";
import { getCurrentCustomer, isDemoAuth } from "@/lib/customer-auth";
import { getWalletBalanceKobo, walletOwnerId } from "@/lib/wallet";
import { countUnreadForCustomer } from "@/lib/support";
import { smmStatus } from "@/lib/smm";
import { smsStatus } from "@/lib/sms-verification";
import { getSections, DEFAULT_SECTIONS } from "@/lib/sections";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/bootstrap — the ONE header bootstrap call (Phase 1).
 *
 * Replaces the old pattern where the header fired /api/auth/me,
 * then /api/wallet, then /api/account/support (the full ticket
 * list!) and the support launcher fired /api/account/support
 * again — with the support list re-fetched on every navigation.
 *
 * Returns only what the chrome needs:
 *   { user: { email, name? } | null, demo, balanceNgn,
 *     walletSetupPending, supportUnread }
 * Balance and the count-only unread badge are fetched in parallel
 * server-side; guests get a single cheap { user: null } answer.
 * Private/no-store: it carries account state.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const [user, sections] = await Promise.all([
      getCurrentCustomer({ allowRefresh: true }),
      getSections().catch(() => DEFAULT_SECTIONS),
    ]);
    if (!user)
      return NextResponse.json(
        { user: null, demo: isDemoAuth(), balanceNgn: null, walletSetupPending: false, supportUnread: 0, boostEnabled: false, smsEnabled: false, sections },
        { headers },
      );
    const [balanceKobo, supportUnread, boostEnabled, smsEnabled] = await Promise.all([
      getWalletBalanceKobo(walletOwnerId(user)).catch(() => null),
      countUnreadForCustomer(user).catch(() => 0),
      smmStatus().then((s) => s.enabled).catch(() => false),
      smsStatus().then((s) => s.enabled).catch(() => false),
    ]);
    return NextResponse.json(
      {
        user,
        demo: isDemoAuth(),
        balanceNgn: balanceKobo === null ? null : balanceKobo / 100,
        walletSetupPending: balanceKobo === null,
        supportUnread,
        boostEnabled: boostEnabled && sections.boost,
        smsEnabled: smsEnabled && sections.sms,
        sections,
      },
      { headers },
    );
  } catch (e) {
    console.error("[bootstrap] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { user: null, demo: isDemoAuth(), balanceNgn: null, walletSetupPending: false, supportUnread: 0, boostEnabled: false, smsEnabled: false, sections: DEFAULT_SECTIONS, error: "Could not check your session." },
      { status: 500, headers },
    );
  }
}
