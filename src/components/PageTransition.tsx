"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Page entrance: 150ms opacity-only fade of the main content.
 * The wrapper renders inside <main> (template.tsx), so header,
 * bottom nav and WhatsApp float are never part of it, and there
 * is no transform — a transformed ancestor is what trapped fixed
 * chrome and ghosted on Chrome Android.
 *
 * Safety rails:
 * - Skipped on /account/wallet (the formerly corrupted page) and
 *   on auth routes: those render instantly, no entrance layer.
 * - Skipped entirely for reduced-motion / low-end devices.
 * - Class removed on animationend, with a timeout fallback that
 *   is always cleaned up, so no layer is ever left behind.
 */
const SKIP_ROUTES = [
  "/account/wallet",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const skip = SKIP_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || skip) return;
    if (
      document.documentElement.dataset.lowEnd ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    el.classList.add("page-fade");
    const clean = () => el.classList.remove("page-fade");
    el.addEventListener("animationend", clean, { once: true });
    const timer = window.setTimeout(clean, 250);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("animationend", clean);
      clean();
    };
  }, [pathname, skip]);

  if (skip) return <>{children}</>;
  return <div ref={ref}>{children}</div>;
}
