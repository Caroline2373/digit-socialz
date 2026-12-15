"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Entrance animation wrapper used by app/template.tsx (which remounts
 * on every navigation, replaying the animation).
 *
 * Structure check (why this cannot trap fixed UI):
 * - RootLayout renders <SiteChrome>{children}</SiteChrome>, and the
 *   template sits inside SiteChrome's <main>. The sticky header, bottom
 *   tab bar, drawer and WhatsApp float are SiteChrome siblings OUTSIDE
 *   this wrapper, so its transform is never their containing block.
 * - Auth routes are the exception that bit us before: their full-screen
 *   fixed shell renders INSIDE the template. A transformed (or
 *   opacity<1) ancestor becomes the containing block for fixed
 *   descendants and collapsed the login screen. So auth routes render
 *   children plain — no wrapper element at all.
 * - For normal pages the animation also cleans up after itself: the
 *   keyframes end at transform:none with fill-mode backwards only
 *   (globals.css .page-enter), and the class is removed on
 *   animationend, so no transform is ever retained after ~260ms.
 *   Any fixed element inside a page is only ever offset by the same
 *   8px slide as the content around it, during the entrance.
 * - prefers-reduced-motion disables .page-enter in globals.css; the
 *   class removal then simply never fires, which is harmless because
 *   no animation/transform is applied.
 */
const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/reset-password"];

export default function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [done, setDone] = useState(false);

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
