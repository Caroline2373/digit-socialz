"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { motionAllowed } from "./motion";

/**
 * Page entrance: 220ms fade + 12px rise of the main content only.
 * The wrapper renders inside <main> (template.tsx), so the fixed
 * solid header, bottom nav and WhatsApp float are never part of
 * it and never move.
 *
 * Safety rails (Chrome Android ghosting history):
 * - Skipped on /account/wallet and auth routes: those render
 *   instantly with no entrance layer and no wrapper transform.
 * - Skipped entirely for reduced-motion / low-end devices.
 * - Class removed on animationend, with a timeout fallback that
 *   is always cleaned up, so no transform layer is left behind
 *   to trap fixed descendants or repaint while scrolling.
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
    if (!el || skip || !motionAllowed()) return;
    el.classList.add("page-fade");
    const clean = () => el.classList.remove("page-fade");
    el.addEventListener("animationend", clean, { once: true });
    const timer = window.setTimeout(clean, 340);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("animationend", clean);
      clean();
    };
  }, [pathname, skip]);

  if (skip) return <>{children}</>;
  return <div ref={ref}>{children}</div>;
}
