"use client";

import { useEffect, useRef, useState } from "react";

/**
 * One-shot balance count-up for the ACCOUNT SUMMARY only (the wallet
 * page balance is always static). Runs once on mount for at most
 * 600ms, and never for reduced-motion or low-end devices
 * (html[data-low-end], set pre-paint in layout) — those, plus SSR /
 * no-JS, simply see the final balance, which is also the initial
 * state so the real figure is never hidden behind the animation.
 */
const formatKobo = (kobo: number) => {
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(Math.round(kobo));
  const rem = abs % 100;
  return `${sign}₦${Math.floor(abs / 100).toLocaleString("en-NG")}${
    rem ? `.${String(rem).padStart(2, "0")}` : ""
  }`;
};

export default function BalanceCountUp({
  balanceKobo,
}: {
  balanceKobo: number;
}) {
  const [shown, setShown] = useState(balanceKobo);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (balanceKobo <= 0) return;
    if (document.documentElement.hasAttribute("data-low-end")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const duration = 600;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(balanceKobo * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    setShown(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // Mount-only by design: later balance changes render statically.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <span className="money">{formatKobo(shown)}</span>;
}
