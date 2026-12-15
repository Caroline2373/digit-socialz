"use client";

import { useEffect, useRef } from "react";
import { formatKobo } from "@/lib/data";
import { motionAllowed } from "./motion";

/**
 * One-shot wallet balance count-up (account summary + wallet page).
 * Render-once discipline: the final balance is the SSR/initial
 * text; when motion is allowed the number counts up over ~700ms
 * by writing textContent directly (no React re-render per frame,
 * tabular slashed-zero digits so width never jumps), then stops
 * forever. Reduced-motion / low-end / zero balance: static.
 * Screen readers always get the final figure.
 */
export default function BalanceCountUp({
  balanceKobo,
}: {
  balanceKobo: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const el = ref.current;
    if (!el || balanceKobo <= 0 || !motionAllowed()) return;
    const duration = 700;
    let raf = 0;
    let last = -1;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = Math.round(balanceKobo * eased);
      if (value !== last) {
        last = value;
        el.textContent = formatKobo(value);
      }
      if (t < 1) raf = requestAnimationFrame(tick);
      else el.textContent = formatKobo(balanceKobo);
    };
    el.textContent = formatKobo(0);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.textContent = formatKobo(balanceKobo);
    };
    // Mount-only: later balance changes render statically via props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <span
        ref={ref}
        className="money"
        style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
        aria-hidden="true"
      >
        {formatKobo(balanceKobo)}
      </span>
      <span className="sr-only">{formatKobo(balanceKobo)}</span>
    </>
  );
}
