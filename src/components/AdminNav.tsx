"use client";
import { useEffect, useRef, useState } from "react";

/* Order matches the page top-to-bottom (Wallet = the status box at
   the top), so the highlight moves in the same direction as the
   user's scroll. */
const LINKS: [string, string][] = [
  ["Wallet", "admin-wallet"],
  ["Overview", "admin-overview"],
  ["Products", "admin-products"],
  ["Stock", "admin-stock"],
  ["Orders", "admin-orders"],
  ["Data & airtime", "admin-vtu"],
  ["Boost", "admin-smm"],
  ["Sellers", "admin-sellers"],
  ["Support", "admin-support"],
  ["Telegram", "admin-telegram"],
  ["Settings", "admin-settings"],
  ["Audit", "admin-security"],
];

/* Sticky, horizontally scrollable admin section nav.
 *
 * Scroll rules (fix for the "can't scroll down, it bounces back"
 * glitch on Chrome Android):
 * - The scroll-spy ONLY changes which pill is highlighted. It must
 *   never scroll anything: the old code called
 *   pill.scrollIntoView({ block: "nearest", behavior: "smooth" })
 *   on every section change, and scrollIntoView scrolls every
 *   scrollable ancestor — including the page — so each highlight
 *   change smooth-scrolled the page back towards the sticky nav,
 *   fighting the user's thumb in a loop.
 * - The page scrolls only when a tab is tapped, instantly (no
 *   smooth animation to fight a follow-up swipe), and the hash is
 *   set with replaceState so the browser's anchor/scroll-anchoring
 *   machinery never re-jumps to a :target while panels load.
 * - The pill row centres the tapped pill by setting its own
 *   scrollLeft — container only, the page is untouched. */
export default function AdminNav() {
  const [active, setActive] = useState("admin-wallet");
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    /* Admin is a tool: kill the site-wide smooth scrolling while it
       is open so taps land instantly and nothing animates against
       the user's scroll. Restored on unmount. */
    const root = document.documentElement;
    const prevBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";

    const sections = LINKS.map(([, id]) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el))
      .sort((a, b) => a.offsetTop - b.offsetTop);

    let ticking = false;
    const spy = () => {
      ticking = false;
      /* No forced section at the top: Wallet (the status box) really
         is first on the page, so the highlight moves strictly
         forwards as the user scrolls down — never backwards. */
      let current = sections[0]?.id ?? "admin-wallet";
      for (const el of sections) {
        if (el.getBoundingClientRect().top <= 140) current = el.id;
      }
      setActive((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(spy);
      }
    };
    spy();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      root.style.scrollBehavior = prevBehavior;
    };
  }, []);

  const goTo = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    setActive(id);
    /* Centre the tapped pill inside the pill row only. */
    const nav = navRef.current;
    const pill = e.currentTarget;
    if (nav) {
      nav.scrollLeft =
        pill.offsetLeft - (nav.clientWidth - pill.offsetWidth) / 2;
    }
    const el = document.getElementById(id);
    if (el) {
      /* Instant jump, clear of the sticky header (49px) + nav (~49px). */
      const top = el.getBoundingClientRect().top + window.scrollY - 108;
      window.scrollTo(0, Math.max(0, top));
    }
    history.replaceState(null, "", `#${id}`);
  };

  return (
    <nav aria-label="Admin sections" className="admin-nav" ref={navRef}>
      {LINKS.map(([label, id]) => (
        <a
          key={id}
          href={`#${id}`}
          data-id={id}
          data-active={active === id}
          aria-current={active === id ? "true" : undefined}
          onClick={(e) => goTo(e, id)}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
