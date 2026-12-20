"use client";

import { formatKobo } from "@/lib/data";

/**
 * Wallet balance figure (account summary + wallet page).
 * Deliberately STATIC: an animated count-up repainting every
 * frame was a proven Chrome Android ghosting culprit, so the
 * balance renders once at its final value. Tabular slashed-zero
 * digits keep ₦0 from reading as the letter O and stop the
 * width jumping between figures.
 */
export default function BalanceCountUp({
  balanceKobo,
}: {
  balanceKobo: number;
}) {
  return (
    <span
      className="money"
      style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
    >
      {formatKobo(balanceKobo)}
    </span>
  );
}
