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

export default function SiteChrome({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAuth = AUTH_ROUTES.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );

  if (isAuth) {
    return (
      <main id="main" className="w-full min-w-0 max-w-full flex-1 bg-base text-cream">
        {children}
      </main>
    );
  }

  return (
    <>
      <Header />
      <main
        id="main"
        className="mx-auto w-full min-w-0 max-w-7xl flex-1 bg-base px-4 pb-24 text-cream sm:px-6 md:pb-12"
      >
        {children}
      </main>
      <Footer />
    </>
  );
}
