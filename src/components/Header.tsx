"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "./CartProvider";
import { SITE_NAME, whatsappLink } from "@/lib/data";
import { CartIcon, UserIcon } from "./icons";

export default function Header() {
  const { count } = useCart();
  const pathname = usePathname();
  const [email, setEmail] = useState<string | null>(null);

  // Account state for the header. The ds_user cookie is only a UI hint;
  // /api/auth/me is the source of truth.
  useEffect(() => {
    let live = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => { if (live) setEmail(j?.user?.email ?? null); })
      .catch(() => { if (live) setEmail(null); });
    return () => { live = false; };
  }, [pathname]);

  const nav = [
    { href: "/shop", label: "Shop" },
    { href: "/track", label: "Track order" },
  ];
  const linkCls = (href: string) =>
    `text-sm font-medium transition hover:text-zinc-950 ${pathname === href ? "text-zinc-950" : "text-zinc-500"}`;

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur">
      <div className="bg-emerald-800 px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-emerald-50 sm:text-xs">
        Instant delivery to your email · Secure checkout with Paystack
      </div>
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex items-center gap-2.5" aria-label={`${SITE_NAME} home`}>
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-zinc-950 text-[13px] font-bold text-white">D</span>
          <span className="text-[17px] font-bold tracking-tight text-zinc-950">{SITE_NAME}</span>
        </Link>
        <nav className="hidden items-center gap-7 md:flex" aria-label="Main">
          {nav.map((n) => <Link key={n.href} href={n.href} className={linkCls(n.href)}>{n.label}</Link>)}
          <a href={whatsappLink("Hi! I need help with an order.")} target="_blank" rel="noreferrer"
             className="text-sm font-medium text-zinc-500 transition hover:text-zinc-950">Support</a>
        </nav>
        <div className="flex items-center gap-2">
          {email ? (
            <Link href="/account" title={email}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-50">
              <UserIcon className="h-4 w-4" />
              <span className="hidden max-w-[140px] truncate sm:inline">{email}</span>
              <span className="sm:hidden">Account</span>
            </Link>
          ) : (
            <Link href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-50">
              <UserIcon className="h-4 w-4" /> Log in
            </Link>
          )}
          <Link href="/cart" aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
            className="relative inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800">
            <CartIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Cart</span>
            {count > 0 && (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-emerald-600 px-1 text-[11px] font-bold text-white">{count}</span>
            )}
          </Link>
        </div>
      </div>
      <nav className="flex items-center gap-6 border-t border-zinc-100 px-4 py-2 md:hidden" aria-label="Mobile">
        {nav.map((n) => <Link key={n.href} href={n.href} className={linkCls(n.href)}>{n.label}</Link>)}
        <a href={whatsappLink("Hi! I need help with an order.")} target="_blank" rel="noreferrer"
           className="text-sm font-medium text-zinc-500">Support</a>
        <Link href="/account" className={linkCls("/account")}>My orders</Link>
      </nav>
    </header>
  );
}
