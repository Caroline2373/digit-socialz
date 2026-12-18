"use client";

import { usePathname } from "next/navigation";
import Header from "./Header";
import Footer from "./Footer";

/**
 * Site chrome (header, footer, bottom tab bar, WhatsApp float) wraps
 * normal pages only. Auth pages are standalone full-screen experiences:
 * rendering the chrome there caused the sticky header / tab bar / float
 * to overlap the login form on phones.
 *
 * usePathname() is available during SSR, so auth pages never render —
 * and never flash — the chrome, and there is no hydration mismatch.
 */
const AUTH_ROUTES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

// Admin is a completely separate page: no customer header, bottom nav,
// drawer, search, cart, avatar or balance — even when the same phone is
// also signed in as a customer. It renders its own minimal admin header.
const ADMIN_ROUTES = ["/ds-control"];

// Support desk is standalone too: agents get their own page with no
// customer header/nav/cart/account, like the admin dashboard.
const SUPPORT_ROUTES = ["/ds-support"];
// Seller storefronts are standalone: customers see only that store.
const STOREFRONT_ROUTES = ["/storefront", "/storefront-domain", "/store-preview"];

export default function SiteChrome({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAuth = AUTH_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );

  const isAdmin = ADMIN_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );

  const isSupport = SUPPORT_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );

  const isStorefront = STOREFRONT_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );
  if (isAuth || isStorefront) {
    return (
      <main id="main" className="w-full min-w-0 max-w-full flex-1 text-cream">
        {children}
      </main>
    );
  }

  if (isAdmin || isSupport) {
    return (
      <main
        id="main"
        data-admin-shell={isAdmin ? "standalone" : undefined}
        data-support-shell={isSupport ? "standalone" : undefined}
        className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 pb-16 text-cream sm:px-6"
      >
        {children}
      </main>
    );
  }

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-on-accent">Skip to content</a>
      <Header />
      <main
        id="main"
        className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 pb-12 text-cream sm:px-6"
      >
        {children}
      </main>
      <Footer />
    </>
  );
}
