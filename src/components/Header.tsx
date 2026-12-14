"use client";
import Link from "next/link";
import { useCart } from "./CartProvider";
import { SITE_NAME, whatsappLink } from "@/lib/data";

export default function Header() {
  const { count } = useCart();
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070812]/85 backdrop-blur">
      <div className="bg-gradient-to-r from-violet-700 to-fuchsia-700 px-4 py-1.5 text-center text-xs font-semibold sm:text-sm">
        ⚡ Delivered to your email instantly — pay and receive in under a minute
      </div>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600">⚡</span>
          {SITE_NAME}
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-white/70 sm:flex">
          <Link href="/shop" className="hover:text-white">Shop</Link>
          <Link href="/track" className="hover:text-white">Track Order</Link>
          <a href={whatsappLink("Hi! I need help with an order.")} target="_blank" className="hover:text-white">Support</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/track" className="rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold sm:hidden">Track</Link>
          <Link href="/cart" className="relative rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold">
            🛒 Cart
            {count > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-fuchsia-600 text-[11px] font-bold">{count}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}
