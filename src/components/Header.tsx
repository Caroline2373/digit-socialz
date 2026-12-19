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
  WalletIcon,
  XIcon,
} from "./icons";
import { LogoLockup } from "./LogoMark";
import ThemeToggle from "./ThemeToggle";
import dynamic from "next/dynamic";

// Lazy sheet: only downloaded when first opened.
const BottomSheet = dynamic(() => import("./BottomSheet"), { ssr: false });
import { BellIcon, LogoutIcon, MoreIcon, SlidersIcon } from "./icons";
import { motionAllowed } from "./motion";
import { useHeaderState } from "./HeaderBootstrap";
import { fetchWithTimeout } from "./fetchWithTimeout";
import Avatar from "./Avatar";

function Logo({ onClick, compact = false }: { onClick?: () => void; compact?: boolean }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      className="flex min-w-0 shrink-0 items-center gap-2"
      aria-label={`${SITE_NAME} home`}
    >
      {/* Exact supplied lockup always visible, even below 400px:
          h-7 at the artwork's 1104:240 ratio ≈ 129px wide, so
          padding 24 + menu 44 + gaps 16 + lockup ≈129 +
          account/bag 44×2 + gap 8 ≈ 309px at 320px (support icon
          returns at ≥400px, where total ≈359px; support stays
          reachable via drawer, quick actions and the chat float). */}
      <LogoLockup className={compact ? "h-6 w-auto sm:h-7" : "h-7 w-auto"} />
    </Link>
  );
}

export default function Header() {
  const { count } = useCart();
  const pathname = usePathname();
  const router = useRouter();
  // Auth/wallet/support-unread come from the ONE shared bootstrap
  // fetch (HeaderBootstrap) — no per-component or per-navigation
  // auth/wallet/support requests from the header any more.
  const { loaded, email, name, avatarUrl, balanceNgn: balance, supportUnread, boostEnabled, authHint } =
    useHeaderState();
  /* Guest first page = portfolio landing, not the app: no bottom
     nav, search, bag, avatar or More. authHint (server cookie
     presence) keeps signed-in SSR in app chrome; once bootstrap
     lands, a signed-out visitor on "/" is always portfolio. */
  const guestLanding = pathname === "/" && !email && (loaded || !authHint);
  const [drawer, setDrawer] = useState(false);
  const [drawerEntered, setDrawerEntered] = useState(false);
  const [drawerDragX, setDrawerDragX] = useState(0);
  const drawerDrag = useRef<{ x: number; y: number; id: number } | null>(null);
  const drawerCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [query, setQuery] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  /* Hash tracked for guest landing section links (/#categories
     etc. must not light Home) and the legacy /account#purchases
     redirect to the standalone Purchases page. */
  const [hash, setHash] = useState("");
  /* Tab tapped but navigation not landed yet: light it orange
     immediately so every tab gives the same instant feedback. */
  const [pendingTab, setPendingTab] = useState<string | null>(null);

  useEffect(() => {
    const syncHash = () => {
      setHash(window.location.hash);
      /* Legacy Purchases link: it used to be a section of the
         account dashboard; it is standalone now. */
      if (pathname === "/account" && window.location.hash === "#purchases")
        router.replace("/account/purchases");
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
    // router is stable; pathname drives re-checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasDrawerOpen = useRef(false);

  /* Guests go straight to login (with next) for members-only
     Shop/Services instead of loading the page only to bounce off
     its sign-in redirect. Until bootstrap lands we keep the plain
     href so signed-in customers never flash a login link. */
  const gate = (path: string) =>
    loaded && !email && (path === "/shop" || path === "/services" || path === "/boost" || path.startsWith("/shop?"))
      ? `/login?next=${encodeURIComponent(path)}&reason=signin`
      : path;

  useEffect(() => {
    setQuery("");
    setPendingTab(null);
    setDrawer(false);
    setDrawerEntered(false);
    setDrawerDragX(0);
  }, [pathname]);

  /* Drawer close: slide out over 280ms, then unmount. Reduced-
     motion / low-end closes instantly. Timer always cleaned up. */
  const closeDrawer = () => {
    if (!motionAllowed()) {
      setDrawer(false);
      return;
    }
    setDrawerEntered(false);
    setDrawerDragX(0);
    if (drawerCloseTimer.current) clearTimeout(drawerCloseTimer.current);
    drawerCloseTimer.current = setTimeout(() => setDrawer(false), 280);
  };
  useEffect(
    () => () => {
      if (drawerCloseTimer.current) clearTimeout(drawerCloseTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!drawer) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setDrawerEntered(true));
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
      // Focus trap: Tab cycles inside the drawer while it is open.
      if (e.key === "Tab") {
        const drawerEl = document.getElementById("site-drawer");
        if (!drawerEl) return;
        const focusables = drawerEl.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
    // closeDrawer is stable enough for this listener's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      gate(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : "/shop"),
    );
  };

  const isActive = (rawHref: string) => {
    const [href, rawHash] = rawHref.split("#");
    if (href === "/") return pathname === "/" && !rawHash && !hash;
    /* Everything standalone: Purchases lights orange on its own
 page (/account/purchases) and on order detail only. The account
 dashboard, profile, store and support light no bottom tab.
 Wallet lights only on the wallet page (generic rule below). */
    if (href === "/account/purchases")
      return pathname === href || pathname.startsWith("/account/orders");
    if (href === "/account") return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  /* Bottom-tab active: pending tap wins until navigation lands,
     then the real route decides. Pending also expires on a timer
     so a blocked/same-page tap cannot stick a tab lit. */
  useEffect(() => {
    if (!pendingTab) return;
    const t = setTimeout(() => setPendingTab(null), 1500);
    return () => clearTimeout(t);
  }, [pendingTab]);

  const isTabActive = (tab: { href: string; label: string; more?: boolean }) =>
    pendingTab ? pendingTab === tab.label
    : tab.more ? pathname === "/boost" || pathname === "/account/wallet" || pathname === "/services"
    : isActive(tab.href);

  /* Any nav link (tab, drawer, More, desktop): reflect its hash
     immediately so section links never light the wrong tab. */
  const noteNavClick = (href: string) => {
    const linkHash = href.split("#")[1];
    if (linkHash) setHash(`#${linkHash}`);
    else if (href.split("#")[0] === "/account") setHash("");
  };

  /* Wallet is shown to guests too, like Purchases: hiding it until the
 bootstrap check resolves would pop a nav item in and shift the
 header; the wallet page itself handles the signed-out redirect. */
  const drawerGroups = guestLanding
    ? [
        { label: "Explore", links: [
          { href: "/", label: "Home", icon: HomeIcon },
          { href: "/#categories", label: "Categories", icon: GridIcon },
          { href: "/#how-it-works", label: "How it works", icon: BoltIcon },
          { href: "/#faq", label: "Questions & answers", icon: ShieldIcon },
        ]},
        { label: "Shop", links: [
          { href: "/shop", label: "Shop products", icon: GridIcon },
          { href: "/services", label: "Data & airtime", icon: BoltIcon },
        ]},
        { label: "Help", links: [
          { href: "/track", label: "Track an order", icon: PackageIcon },
          { href: "/about", label: "About us", icon: UserIcon },
        ]},
      ]
    : [
    { label: "Shop", links: [
      { href: "/", label: "Home", icon: HomeIcon },
      { href: "/shop", label: "Shop products", icon: GridIcon },
      { href: "/services", label: "Data & airtime", icon: BoltIcon },
      ...(email && boostEnabled ? [{ href: "/boost", label: "Boost — followers, likes & views", icon: BoltIcon }] : []),
    ]},
    { label: "My account", links: [
      { href: "/account/profile", label: "My profile", icon: UserIcon },
      { href: "/account/store", label: "Become a seller / My store", icon: BagIcon },
      { href: "/account/purchases", label: "My purchases", icon: ReceiptIcon },
      { href: "/account/wallet", label: "My wallet", icon: WalletIcon },
      { href: "/cart", label: "My bag", icon: BagIcon },
    ]},
    { label: "Help", links: [
      { href: "/track", label: "Track an order", icon: PackageIcon },
    ]},
  ];

  /* Bottom tab bar stays at five tabs: at 360px a sixth (Wallet) would
 squeeze each tab to 60px and crush labels like "Purchases".
 Wallet is one tap away in the drawer above, in the desktop nav,
 and from the account page instead. */
  /* When Boost is on, the last bottom tab becomes More (Boost is
     first in that sheet, Wallet stays inside it too) so phone
     customers can actually find Boost; off = classic Wallet tab. */
  const tabs: { href: string; label: string; icon: typeof HomeIcon; badge?: number; external?: boolean; more?: boolean }[] = [
    { href: "/", label: "Home", icon: HomeIcon },
    { href: "/shop", label: "Shop", icon: GridIcon },
    { href: "/cart", label: "Bag", icon: BagIcon, badge: count },
    { href: "/account/purchases", label: "Purchases", icon: ReceiptIcon, badge: supportUnread },
    email && boostEnabled
      ? { href: "/boost", label: "More", icon: MoreIcon, more: true }
      : { href: "/account/wallet", label: "Wallet", icon: WalletIcon },
  ];

  return (
    <>
      {/* Sticky at every width with a SOLID background. Never add
 backdrop blur here: blurring content scrolling under sticky
 chrome was a proven Chrome Android ghosting culprit. */}
      <header className="sticky top-0 z-40 w-full max-w-full min-w-0 border-b border-line chrome-surface shadow-card">
        <div className={`mx-auto flex h-[60px] w-full min-w-0 max-w-7xl items-center sm:gap-4 sm:px-6 ${guestLanding ? "gap-1 px-2" : "gap-2 px-3"}`}>
          <button
            type="button"
            ref={menuBtnRef}
            className={`icon-btn ${guestLanding ? "!w-10 sm:!w-11" : ""}`}
            aria-label="Open menu"
            aria-expanded={drawer}
            aria-controls="site-drawer"
            onClick={() => setDrawer(true)}
          >
            <MenuIcon className="h-5 w-5" />
          </button>
          <Logo compact={guestLanding} />

          {!guestLanding && (
          <form
            onSubmit={submitSearch}
            className="relative mx-2 hidden min-w-0 flex-1 md:block"
            role="search"
          >
            <SearchIcon className="pointer-events-none absolute left-4 top-[15px] h-[18px] w-[18px] text-faint" />
            <input
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="h-12 w-full min-w-0 rounded-lg border border-line bg-raised pl-11 pr-11 text-base text-cream outline-none transition duration-150 placeholder:text-faint focus:border-accent focus:shadow-ring"
            />
            {query && (<button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:bg-raised hover:text-cream"><XIcon className="h-4 w-4" /></button>)}
          </form>
          )}

          <nav
            className="ml-auto hidden min-w-0 items-center gap-1 lg:flex"
            aria-label="Main"
          >
            {(guestLanding
              ? [
                  { href: "/shop", label: "Products" },
                  { href: "/services", label: "Data & airtime" },
                  { href: "/#how-it-works", label: "How it works" },
                  { href: "/#faq", label: "FAQ" },
                  { href: "/contact", label: "Support" },
                ]
              : [
                  { href: "/shop", label: "Shop" },
                  { href: "/services", label: "Services" },
                  ...(email && boostEnabled ? [{ href: "/boost", label: "Boost" }] : []),
                  { href: "/account/purchases", label: "Purchases" },
                  { href: "/account/wallet", label: "Wallet" },
                  { href: "/track", label: "Track order" },
                ]
            ).map((n) => (
              <Link
                key={n.href}
                href={gate(n.href)}
                onClick={() => noteNavClick(n.href)}
                aria-current={isActive(n.href) ? "page" : undefined}
                className={`relative inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition duration-150 ${
                  isActive(n.href)
                    ? "bg-raised text-cream"
                    : "text-muted hover:bg-raised hover:text-cream"
                }`}
              >
                {isActive(n.href) && (
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
                )}
                {n.label}
              </Link>
            ))}
          </nav>

          <div className={`ml-auto flex min-w-0 items-center lg:ml-0 ${guestLanding ? "gap-1 sm:gap-2" : "gap-2"}`}>
            {guestLanding ? (
              <>
                <Link href="/login" className="inline-flex h-11 shrink-0 items-center rounded-lg px-2 text-sm font-bold text-cream transition duration-150 hover:text-accent sm:px-3">
                  Log in
                </Link>
                <Link href="/signup?next=/shop" className="btn-primary !min-h-11 shrink-0 !px-3.5 !py-2.5 sm:!px-5">
                  Get started
                </Link>
              </>
            ) : (
              <>
            <Link
              href="/contact"
              className="icon-btn hidden min-[400px]:grid"
              aria-label="Support — raise a ticket"
            >
              <HeadsetIcon className="h-5 w-5" />
            </Link>
            {email ? (
              <Link
                href="/account/profile"
                title={email}
                aria-label={`My profile, ${email}`}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line bg-raised text-sm font-semibold text-cream transition duration-150 hover:border-accent/60 md:inline-flex md:w-auto md:gap-2 md:pl-1.5 md:pr-3.5"
              >
                <Avatar name={name} email={email} avatarUrl={avatarUrl} className="h-7 w-7 text-[11px]" />
                <span className="hidden max-w-[130px] truncate md:inline">
                  {name || email}
                </span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  aria-label="Log in"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-line bg-raised text-sm font-semibold text-cream transition duration-150 hover:border-accent/60 sm:inline-flex sm:w-auto sm:gap-1.5 sm:px-4"
                >
                  <UserIcon className="h-5 w-5 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Log in</span>
                </Link>
                <Link
                  href="/signup"
                  className="hidden h-11 items-center rounded-lg bg-accent px-4 text-sm font-bold text-on-accent transition duration-150 hover:bg-accent-strong active:scale-[.98] md:inline-flex"
                >
                  Register
                </Link>
              </>
            )}
            <Link href="/account/support" className="icon-btn hidden md:grid" aria-label={supportUnread > 0 ? `Support replies, ${supportUnread} unread` : "Support replies"}>
              <BellIcon className="h-5 w-5" />
              {supportUnread > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">{supportUnread}</span>
              )}
            </Link>
            <button type="button" className="icon-btn hidden sm:grid" aria-label="More options" onClick={() => setMoreOpen(true)}>
              <MoreIcon className="h-5 w-5" />
            </button>
            <Link
              href="/cart"
              aria-label={`Bag, ${count} item${count === 1 ? "" : "s"}`}
              className="icon-btn"
            >
              <BagIcon className="h-5 w-5" />
              {count > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">
                  {count}
                </span>
              )}
            </Link>
              </>
            )}
          </div>
        </div>

        {/* Mobile search — app chrome, never on the guest landing */}
        {!guestLanding && (
        <div className="flex min-w-0 gap-2 px-3 pb-3 md:hidden">
          <form onSubmit={submitSearch} className="relative min-w-0 flex-1" role="search">
            <SearchIcon className="pointer-events-none absolute left-4 top-[15px] h-[18px] w-[18px] text-faint" />
            <input
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products"
              aria-label="Search products"
              className="h-12 w-full min-w-0 rounded-full border border-line bg-raised pl-11 pr-11 text-base text-cream outline-none transition duration-150 placeholder:text-faint focus:border-accent focus:shadow-ring"
            />
            {query && (<button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:bg-raised hover:text-cream"><XIcon className="h-4 w-4" /></button>)}
          </form>
          <Link href={gate("/shop?filters=1")} className="icon-btn !h-12 !w-12 shrink-0 !rounded-full" aria-label="Filter products">
            <SlidersIcon className="h-5 w-5" />
          </Link>
        </div>
        )}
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
            onClick={closeDrawer}
            className={`absolute inset-0 bg-overlay/70 transition-opacity duration-200 ${
              drawerEntered ? "opacity-100" : "opacity-0"
            }`}
          />
          <aside
            className="absolute inset-y-0 left-0 flex w-[min(86vw,340px)] max-w-full min-w-0 touch-pan-y flex-col overflow-y-auto border-r border-line chrome-surface p-5 shadow-pop"
            style={{
              transform: drawerEntered
                ? `translateX(${drawerDragX}px)`
                : "translateX(-100%)",
              transition: drawerDrag.current
                ? "none"
                : "transform 280ms ease-out",
            }}
            onPointerDown={(e) => {
              drawerDrag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            }}
            onPointerMove={(e) => {
              const start = drawerDrag.current;
              if (!start || e.pointerId !== start.id) return;
              const dx = e.clientX - start.x;
              const dy = e.clientY - start.y;
              // Horizontal-dominant drags only; vertical scroll wins.
              if (dx < 0 && Math.abs(dx) > Math.abs(dy)) setDrawerDragX(dx);
            }}
            onPointerUp={(e) => {
              const start = drawerDrag.current;
              drawerDrag.current = null;
              if (!start || e.pointerId !== start.id) return;
              if (e.clientX - start.x < -70) closeDrawer();
              else setDrawerDragX(0);
            }}
            onPointerCancel={() => {
              drawerDrag.current = null;
              setDrawerDragX(0);
            }}
          >
            <div className="flex min-w-0 items-center justify-between gap-2">
              <Logo onClick={closeDrawer} />
              <button
                type="button"
                ref={closeBtnRef}
                className="icon-btn"
                aria-label="Close menu"
                onClick={closeDrawer}
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 rounded-xl border border-line bg-surface p-5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.16em] text-accent">
                <BoltIcon className="h-3.5 w-3.5" /> Automatic delivery
              </p>
              <p className="mt-2 font-display text-xl font-bold leading-tight tracking-tight text-cream">
                Naira prices.
                <br />
                Logins without the wait.
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Pay by card or transfer; your details arrive by email and stay
                in your purchases.
              </p>
            </div>

            {!guestLanding && (
            <form onSubmit={(e) => { submitSearch(e); closeDrawer(); }} className="relative mt-5" role="search">
              <SearchIcon className="pointer-events-none absolute left-4 top-[15px] h-[18px] w-[18px] text-faint" />
              <input type="search" autoComplete="off" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products" aria-label="Search products"
                className="h-12 w-full min-w-0 rounded-full border border-line bg-surface pl-11 pr-11 text-base text-cream outline-none placeholder:text-faint focus:border-accent focus:shadow-ring" />
            {query && (<button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted transition hover:bg-raised hover:text-cream"><XIcon className="h-4 w-4" /></button>)}
            </form>
            )}
            <div className="mt-4"><ThemeToggle /></div>
            <nav className="mt-6" aria-label="Drawer">
              {drawerGroups.map((group) => (
                <div key={group.label} className="mt-5 first:mt-0">
                  <p className="nav-group-label">{group.label}</p>
                  <div className="mt-1.5 space-y-1">
              {group.links.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={gate(href)}
                  onClick={() => { noteNavClick(href); closeDrawer(); }}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={`relative flex items-center gap-3 rounded-lg px-3.5 py-3 text-[15px] font-semibold transition duration-150 ${
                    isActive(href)
                      ? "border border-line bg-surface text-cream"
                      : "border border-transparent text-muted hover:bg-surface hover:text-cream"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${isActive(href) ? "text-accent" : "text-faint"}`}
                  />
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  {href === "/cart" && count > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">
                      {count}
                    </span>
                  )}
                  <ChevronRightIcon className="h-4 w-4 text-faint" />
                </Link>
              ))}
                  </div>
                </div>
              ))}
              <div className="mt-5">
                <p className="nav-group-label">Support</p>
                <div className="mt-1.5 space-y-1">
              {!guestLanding && (
              <Link
                href="/account/support"
                onClick={closeDrawer}
                className="flex items-center gap-3 rounded-lg border border-transparent px-3.5 py-3 text-[15px] font-semibold text-muted transition duration-150 hover:bg-surface hover:text-cream"
              >
                <HeadsetIcon className="h-5 w-5 text-faint" />
                <span className="min-w-0 flex-1 truncate">My support tickets</span>
                {supportUnread > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">{supportUnread}</span>
                )}
                <ChevronRightIcon className="h-4 w-4 text-faint" />
              </Link>
              )}
              <Link
                href="/contact"
                onClick={closeDrawer}
                className="flex items-center gap-3 rounded-lg border border-transparent px-3.5 py-3 text-[15px] font-semibold text-muted transition duration-150 hover:bg-surface hover:text-cream"
              >
                <HeadsetIcon className="h-5 w-5 text-faint" />
                <span className="min-w-0 flex-1 truncate">Support — raise a ticket</span>
                <ChevronRightIcon className="h-4 w-4 text-faint" />
              </Link>
              <a
                href={whatsappLink("Hi Digit Socialz! I need support.")}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-lg border border-transparent px-3.5 py-3 text-[15px] font-semibold text-muted transition duration-150 hover:bg-surface hover:text-cream"
              >
                <ChatIcon className="h-5 w-5 text-faint" />
                <span className="min-w-0 flex-1 truncate">Chat on WhatsApp</span>
                <ChevronRightIcon className="h-4 w-4 text-faint" />
              </a>
                </div>
              </div>
            </nav>

            <div className="mt-auto pt-8">
              {email ? (
                <Link
                  href="/account/profile"
                  onClick={closeDrawer}
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition duration-150 hover:border-accent/60"
                >
                  <Avatar name={name} email={email} avatarUrl={avatarUrl} className="h-11 w-11 text-base" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-cream">
                      {name || email}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {name ? `${email} · ` : ""}{balance !== null ? `Wallet ₦${balance.toLocaleString("en-GB")}` : "Purchases, deliveries & wallet"}
                    </span>
                  </span>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-faint" />
                </Link>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/login"
                    onClick={closeDrawer}
                    className="btn-secondary"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={closeDrawer}
                    className="btn-primary"
                  >
                    Register
                  </Link>
                </div>
              )}
              {email && (
                <button type="button" onClick={async () => { await fetchWithTimeout("/api/auth/logout", { method: "POST" }, 10_000).catch(() => {}); window.location.href = "/"; }}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-sm font-semibold text-cream transition duration-150 hover:border-error/60 hover:text-error">
                  <LogoutIcon className="h-4 w-4" /> Log out
                </button>
              )}
              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-muted">
                <ShieldIcon className="h-3.5 w-3.5 text-accent" />
                Secure Paystack checkout · Replacement warranty
              </p>
            </div>
          </aside>
        </div>
      )}

      <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <p className="section-label">Your store</p>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {[
            ...(email && boostEnabled ? [{ href: "/boost", label: "Boost", icon: BoltIcon }] : []),
            { href: "/services", label: "Data & airtime", icon: BoltIcon },
            { href: "/track", label: "Track an order", icon: PackageIcon },
            { href: "/account/profile", label: "My profile", icon: UserIcon },
            { href: "/account/store", label: "Become a seller / My store", icon: BagIcon },
            { href: "/account/purchases", label: "Purchases", icon: ReceiptIcon, badge: supportUnread },
            { href: "/account/wallet", label: "Wallet", icon: WalletIcon },
            { href: "/cart", label: "My bag", icon: BagIcon },
          ].map(({ href, label, icon: Icon }) => (
            <Link key={href} href={gate(href)} onClick={() => { noteNavClick(href); setMoreOpen(false); }} aria-current={isActive(href) ? "page" : undefined} className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-4 py-3.5 text-sm font-semibold transition duration-150 active:scale-[.99] ${isActive(href) ? "border-accent/60 bg-accent/10 text-cream" : "border-line bg-surface text-cream"}`}>
              <Icon className="h-5 w-5 text-accent" /> {label}
            </Link>
          ))}
        </div>
        <p className="section-label mt-6">Help &amp; settings</p>
        <div className="mt-3 space-y-2.5">
          <Link href="/account/support" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-sm font-semibold text-cream">
            <HeadsetIcon className="h-5 w-5 text-accent" />
            <span className="min-w-0 flex-1">My support tickets</span>
            {supportUnread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">{supportUnread}</span>}
          </Link>
          <Link href="/contact" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-sm font-semibold text-cream">
            <HeadsetIcon className="h-5 w-5 text-accent" /> Support — raise a ticket
          </Link>
          <a href={whatsappLink("Hi Digit Socialz! I need support.")} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-sm font-semibold text-cream">
            <ChatIcon className="h-5 w-5 text-accent" /> Chat on WhatsApp
          </a>
          <ThemeToggle />
        </div>
      </BottomSheet>

      {/* Mobile bottom tab bar — signed-in app shell only; the
          guest first page is a portfolio landing without it. */}
      {!guestLanding && (
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line chrome-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="relative grid w-full min-w-0 grid-cols-5">
          {/* Sliding active indicator: transform only, 260ms.
              Hidden (opacity 0) on routes with no active tab. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 flex w-1/5 justify-center transition-[transform,opacity] duration-[260ms] ease-out"
            style={{
              transform: `translateX(${Math.max(0, tabs.findIndex((t) => !t.external && isTabActive(t))) * 100}%)`,
              opacity: tabs.some((t) => !t.external && isTabActive(t)) ? 1 : 0,
            }}
          >
            <span className="h-[3px] w-9 rounded-full bg-accent" />
          </span>
          {tabs.map(({ href, label, icon: Icon, badge, external, more }) => {
            const active = !external && isTabActive({ href, label });
            const cls = `relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2.5 text-[10px] font-bold transition-colors duration-150 ${
              active ? "text-accent" : "text-muted"
            }`;
            const inner = (
              <>
                <span className={`relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-150 ${active ? "bg-accent/15" : ""}`}>
                  <Icon className="h-6 w-6" />
                  {badge ? (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-0.5 text-[9px] font-bold text-on-accent">
                      {badge}
                    </span>
                  ) : null}
                </span>
                <span className="block max-w-full truncate">{label}</span>
              </>
            );
            return more ? (
              <button key={label} type="button" onClick={() => setMoreOpen(true)} className={cls} aria-haspopup="dialog" aria-label="More — Boost, wallet and more">
                {inner}
              </button>
            ) : external ? (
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
                href={gate(href)}
                prefetch={true}
                onClick={() => { setPendingTab(label); noteNavClick(href); }}
                className={cls}
                aria-current={active ? "page" : undefined}
              >
                {inner}
              </Link>
            );
          })}
        </div>
      </nav>
      )}
    </>
  );
}
