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
  "/plain-test", // diagnostic: no chrome at all, see plain-test/page.tsx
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
      <main id="main" className="w-full flex-1">
        {children}
      </main>
    );
  }

  return (
    <>
      <Header />
      <main
        id="main"
        className="mx-auto w-full max-w-7xl flex-1 px-3.5 pb-24 sm:px-6 md:pb-10"
      >
        {children}
      </main>
      <Footer />
    </>
  );
}
