"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCart } from "./CartProvider";
import { SITE_NAME, whatsappLink } from "@/lib/data";
import {
  BagIcon,
  BoltIcon,
  ChatIcon,
  ChevronRightIcon,
  GridIcon,
  HeadsetIcon,
  HomeIcon,
  MenuIcon,
  PackageIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  UserIcon,
  XIcon,
} from "./icons";

/* Wallet glyph in the same 1.5px square-cap style as ./icons (kept
 local so this slice does not need to touch the shared icon set). */
function WalletIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 7a2 2 0 0 1 2-2h13v3" />
      <path d="M3 7v10a2 2 0 0 0 2 2h16a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-1z" />
      <circle cx="17" cy="14" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      className="flex shrink-0 items-center gap-2"
      aria-label={`${SITE_NAME} home`}
    >
      <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-flame-600 text-[15px] font-black text-white">
        D
      </span>
      <span className="text-[17px] font-extrabold tracking-tight text-white">
        Digit<span className="text-flame-400">Socialz</span>
      </span>
    </Link>
  );
}

export default function Header() {
  const { count } = useCart();
  const pathname = usePathname();
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState("");
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpen = useRef(false);

  /* Re-check on navigation only while signed out: that is how the
 header picks up the session right after the login redirect.
 Once signed in, refetching on every page change is wasted
 network/render work (logout is a full-page reload, so a stale
 signed-in header cannot survive an account switch). */
  const emailRef = useRef<string | null>(null);
  useEffect(() => {
    if (emailRef.current) return;
    let live = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        emailRef.current = j?.user?.email ?? null;
        setEmail(emailRef.current);
      })
      .catch(() => {
        if (live) setEmail(null);
      });
    return () => {
      live = false;
    };
  }, [pathname]);

  useEffect(() => {
    setDrawer(false);
  }, [pathname]);
  useEffect(() => {
    if (!drawer) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [drawer]);

  // Move focus into the drawer on open, back to the menu button on close.
  useEffect(() => {
    if (drawer) {
      wasDrawerOpen.current = true;
      closeBtnRef.current?.focus();
    } else if (wasDrawerOpen.current) {
      wasDrawerOpen.current = false;
      menuBtnRef.current?.focus();
    }
  }, [drawer]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(
      query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : "/shop",
    );
  };

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    /* /account/wallet lives under /account: without this, Purchases and
 Wallet would both light up on the wallet page. Purchases keeps
 covering order detail (/account/orders/…). */
    if (href === "/account")
      return pathname === "/account" || pathname.startsWith("/account/orders");
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  /* Wallet is shown to guests too, like Purchases: hiding it until the
 /api/auth/me check resolves would pop a nav item in and shift the
 header; the wallet page itself handles the signed-out redirect. */
  const drawerLinks = [
    { href: "/", label: "Home", icon: HomeIcon },
    { href: "/shop", label: "Shop products", icon: GridIcon },
    { href: "/account", label: "My purchases", icon: ReceiptIcon },
    { href: "/account/wallet", label: "My wallet", icon: WalletIcon },
    { href: "/cart", label: "My bag", icon: BagIcon },
    { href: "/track", label: "Track an order", icon: PackageIcon },
  ];

  /* Bottom tab bar stays at five tabs: at 360px a sixth (Wallet) would
 squeeze each tab to 60px and crush labels like "Purchases".
 Wallet is one tap away in the drawer above, in the desktop nav,
 and from the account page instead. */
  const tabs = [
    { href: "/", label: "Home", icon: HomeIcon },
    { href: "/shop", label: "Shop", icon: GridIcon },
    { href: "/cart", label: "Bag", icon: BagIcon, badge: count },
    { href: "/account", label: "Purchases", icon: ReceiptIcon },
    {
      href: whatsappLink("Hi Digit Socialz! I need support."),
      label: "Support",
      icon: HeadsetIcon,
      external: true,
    },
  ];

  return (
    <>
      {/* Solid background, no backdrop-filter: blurring everything
 scrolling under sticky/fixed chrome forces a full-width
 repaint per scroll frame on Android and ghosts stale tiles. */}
      <header className="sticky top-0 z-40 border-b border-white/[.06] bg-ink">
        <div className="mx-auto flex h-[60px] max-w-7xl items-center gap-2.5 px-3.5 sm:gap-4 sm:px-6">
          <button
            type="button"
            ref={menuBtnRef}
            className="icon-btn"
            aria-label="Open menu"
            aria-expanded={drawer}
            aria-controls="site-drawer"
            onClick={() => setDrawer(true)}
          >
            <MenuIcon className="h-5 w-5" />
          </button>
          <Logo />

          <form
            onSubmit={submitSearch}
            className="relative mx-2 hidden min-w-0 flex-1 md:block"
            role="search"
          >
            <SearchIcon className="pointer-events-none absolute left-4 top-[13px] h-[18px] w-[18px] text-zinc-500" />
            <input
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search CapCut, ChatGPT, Netflix, Canva…"
              aria-label="Search products"
              className="h-11 w-full rounded-lg border border-white/[.08] bg-white/[.04] pl-11 pr-4 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:border-flame-500/60 focus:bg-white/[.06]"
            />
          </form>

          <nav
            className="ml-auto hidden items-center gap-1 lg:flex"
            aria-label="Main"
          >
            {[
              { href: "/shop", label: "Shop" },
              { href: "/account", label: "Purchases" },
              { href: "/account/wallet", label: "Wallet" },
              { href: "/track", label: "Track order" },
            ].map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={isActive(n.href) ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg px-3.5 py-2 text-sm font-semibold transition duration-300 ${
                  isActive(n.href)
                    ? "bg-white/[.07] text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <a
              href={whatsappLink("Hi Digit Socialz! I need support.")}
              target="_blank"
              rel="noreferrer"
              className="icon-btn hidden sm:grid"
              aria-label="WhatsApp support"
            >
              <ChatIcon className="h-5 w-5" />
            </a>
            {email ? (
              <Link
                href="/account"
                title={email}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/[.08] bg-white/[.04] pl-1.5 pr-3.5 text-sm font-semibold text-white transition duration-300 hover:border-flame-500/50 "
              >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-flame-600 text-[11px] font-black text-white">
                  {email.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[130px] truncate md:inline">
                  {email}
                </span>
                <span className="md:hidden">Account</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-white/[.1] bg-white/[.04] px-4 text-sm font-bold text-white transition duration-300 hover:border-flame-500/60 "
                >
                  <UserIcon className="h-4 w-4" /> Log in
                </Link>
                <Link
                  href="/signup"
                  className="hidden h-11 items-center rounded-lg bg-flame-600 px-4 text-sm font-extrabold text-white transition duration-300 sm:inline-flex"
                >
                  Register
                </Link>
              </>
            )}
            <Link
              href="/cart"
              aria-label={`Bag, ${count} item${count === 1 ? "" : "s"}`}
              className="icon-btn"
            >
              <BagIcon className="h-5 w-5" />
              {count > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-flame-600 px-1 text-[11px] font-black text-white">
                  {count}
                </span>
              )}
            </Link>
          </div>
        </div>

        {/* Mobile search */}
        <div className="px-3.5 pb-3 md:hidden">
          <form onSubmit={submitSearch} className="relative" role="search">
            <SearchIcon className="pointer-events-none absolute left-4 top-[13px] h-[18px] w-[18px] text-zinc-500" />
            <input
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search CapCut, ChatGPT, Netflix…"
              aria-label="Search products"
              className="h-11 w-full rounded-lg border border-white/[.08] bg-white/[.04] pl-11 pr-4 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:border-flame-500/60"
            />
          </form>
        </div>
      </header>

      {/* Slide-in drawer */}
      {drawer && (
        <div
          id="site-drawer"
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <div
            aria-hidden="true"
            onClick={() => setDrawer(false)}
            className="absolute inset-0 animate-fade bg-black/80"
          />
          <aside className="absolute inset-y-0 left-0 flex w-[86vw] max-w-[340px] animate-drawer flex-col overflow-y-auto border-r border-white/[.08] bg-coal p-5">
            <div className="flex items-center justify-between">
              <Logo onClick={() => setDrawer(false)} />
              <button
                type="button"
                ref={closeBtnRef}
                className="icon-btn"
                aria-label="Close menu"
                onClick={() => setDrawer(false)}
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 rounded-3xl bg-flame-700 p-5">
              <p className="relative inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[.16em] text-white/85">
                <BoltIcon className="h-3.5 w-3.5" /> Automatic delivery
              </p>
              <p className="relative mt-2 text-xl font-extrabold leading-tight tracking-tight text-white">
                Naira prices.
                <br />
                Logins without the wait.
              </p>
              <p className="relative mt-1.5 text-[13px] leading-relaxed text-white/85">
                Pay by card or transfer; your details arrive by email and stay
                in your purchases.
              </p>
            </div>

            <nav className="mt-6 space-y-1" aria-label="Drawer">
              {drawerLinks.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setDrawer(false)}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[15px] font-semibold transition duration-300 ${
                    isActive(href)
                      ? "bg-flame-500/12 text-white border border-flame-500/25"
                      : "text-zinc-300 hover:bg-white/[.05] hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${isActive(href) ? "text-flame-400" : "text-zinc-500"}`}
                  />
                  <span className="flex-1">{label}</span>
                  {href === "/cart" && count > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-flame-500 px-1 text-[11px] font-black text-white">
                      {count}
                    </span>
                  )}
                  <ChevronRightIcon className="h-4 w-4 text-zinc-600" />
                </Link>
              ))}
              <a
                href={whatsappLink("Hi Digit Socialz! I need support.")}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[15px] font-semibold text-zinc-300 transition duration-300 hover:bg-white/[.05] hover:text-white"
              >
                <HeadsetIcon className="h-5 w-5 text-zinc-500" />
                <span className="flex-1">Help &amp; support</span>
                <ChevronRightIcon className="h-4 w-4 text-zinc-600" />
              </a>
            </nav>

            <div className="mt-auto pt-8">
              {email ? (
                <Link
                  href="/account"
                  onClick={() => setDrawer(false)}
                  className="flex items-center gap-3 rounded-3xl border border-white/[.08] bg-white/[.04] p-4 transition hover:border-flame-500/40"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-flame-600 text-base font-black text-white">
                    {email.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-white">
                      {email}
                    </span>
                    <span className="block text-xs text-zinc-500">
                      Purchases, deliveries &amp; wallet
                    </span>
                  </span>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-zinc-500" />
                </Link>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/login"
                    onClick={() => setDrawer(false)}
                    className="btn-ghost py-3"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setDrawer(false)}
                    className="btn-primary py-3"
                  >
                    Register
                  </Link>
                </div>
              )}
              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-zinc-500">
                <ShieldIcon className="h-3.5 w-3.5 text-flame-400" />
                Secure Paystack checkout · Replacement warranty
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[.07] bg-coal pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid grid-cols-5">
          {tabs.map(({ href, label, icon: Icon, badge, external }) => {
            const active = !external && isActive(href);
            const cls = `relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-bold transition duration-300 ${
              active ? "text-flame-400" : "text-zinc-400"
            }`;
            const inner = (
              <>
                {active && (
                  <span className="absolute top-0 h-0.5 w-8 rounded-lg bg-flame-500" />
                )}
                <span className="relative">
                  <Icon className="h-[22px] w-[22px]" />
                  {badge ? (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-flame-500 px-0.5 text-[9px] font-black text-white">
                      {badge}
                    </span>
                  ) : null}
                </span>
                {label}
              </>
            );
            return external ? (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noreferrer"
                className={cls}
              >
                {inner}
              </a>
            ) : (
              <Link
                key={label}
                href={href}
                className={cls}
                aria-current={active ? "page" : undefined}
              >
                {inner}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
