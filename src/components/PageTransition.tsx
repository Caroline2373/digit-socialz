"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Entrance animation wrapper used by app/template.tsx (which remounts
 * on every navigation, replaying the animation).
 *
 * Why opacity-only, with no transform and no View Transitions:
 * - Cross-document @view-transition root snapshots duplicated/ghosted
 *   page elements at scroll offsets on Android Chrome (the snapshot
 *   layer, captured over backdrop-filter chrome, outlived its
 *   transition while scrolling). Removed entirely — see globals.css.
 * - A transform on this whole-page wrapper promotes the entire page
 *   to one huge composited layer and becomes the containing block
 *   for position:fixed descendants; both are repaint/ghosting risks
 *   on low-end phones. A 180ms opacity fade composites cheaply and
 *   traps nothing.
 * - Structure: RootLayout renders <SiteChrome>{children}</SiteChrome>
 *   and the template sits inside SiteChrome's <main>. The sticky
 *   header, bottom tab bar, drawer and WhatsApp float are SiteChrome
 *   siblings OUTSIDE this wrapper.
 * - Auth routes render children plain — no wrapper at all — so the
 *   standalone auth shell is never inside an animated ancestor
 *   (that stacking-context trap collapsed the login screen before).
 * - Cleanup: the class is removed on animationend, with a timer
 *   fallback for when no animation runs (prefers-reduced-motion
 *   disables .page-enter in globals.css, so animationend may never
 *   fire). The timer is cleared on unmount/navigation.
 */
const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/reset-password"];

export default function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => setDone(true), 220);
    return () => clearTimeout(t);
  }, [done]);

  const isAuth = AUTH_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`)
  );
  if (isAuth) return <>{children}</>;

  return (
    <div
      className={done ? undefined : "page-enter"}
      onAnimationEnd={() => setDone(true)}
    >
      {children}
    </div>
  );
}
