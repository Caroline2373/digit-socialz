"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Page entrance (lively restore): 180ms opacity-only fade of the
 * main content. The wrapper renders inside <main> (template.tsx),
 * so header, bottom nav and WhatsApp float are never part of it,
 * and there is no transform — a transformed ancestor is what
 * trapped fixed chrome and ghosted on Chrome Android.
 *
 * Safety rails:
 * - Skipped on /account/wallet: the wallet was the corrupted page,
 *   so it renders instantly with no entrance layer at all.
 * - Class removed on animationend, with a 300ms timeout fallback,
 *   so no layer is ever left behind even if the animation fails.
 * - Reduced-motion / low-end devices: globals.css kills the
 *   animation, and the timeout still cleans the class up.
 */
export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const skip = pathname === "/account/wallet";

  useEffect(() => {
    const el = ref.current;
    if (!el || skip) return;
    el.classList.add("page-fade");
    const clean = () => el.classList.remove("page-fade");
    el.addEventListener("animationend", clean, { once: true });
    const timer = window.setTimeout(clean, 300);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("animationend", clean);
      clean();
    };
  }, [pathname, skip]);

  if (skip) return <>{children}</>;
  return <div ref={ref}>{children}</div>;
}
