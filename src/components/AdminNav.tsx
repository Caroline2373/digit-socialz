"use client";
import { useCallback, useEffect, useRef, useState } from "react";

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

/* Sticky, horizontally scrollable admin section nav with a live
 * scroll-spy highlight.
 *
 * The exact loop behind the "can't scroll down, it bounces back"
 * glitch: the spy used to centre the active pill with
 * pill.scrollIntoView({ block: "nearest", inline: "center",
 * behavior: "smooth" }). scrollIntoView scrolls EVERY scrollable
 * ancestor — the pill row AND the page. The nav is sticky, so the
 * pill's layout position sits far above the current viewport once
 * you have scrolled down; each highlight change therefore started
 * a smooth page-scroll back up towards the nav, the spy fired
 * again on the way, the active section flipped back, and another
 * smooth scroll started — the page fought the user's thumb and
 * never got past Products (Wallet stayed highlighted in the
 * screenshot for exactly this reason).
 *
 * The fix keeps every behaviour — smooth page scroll, sticky tabs,
 * highlight following the scroll, active pill kept in view — but
 * breaks the loop by construction:
 * - The spy only sets state. It never scrolls the page.
 * - The active pill is centred with nav.scrollTo({ left }) which
 *   scrolls ONLY the pill-row container; it cannot move the page,
 *   and its scroll event does not reach the window spy listener.
 * - A tap smooth-scrolls the page to the section (clear of the
 *   sticky header + nav). The hash is set with replaceState, not
 *   a real anchor jump, so :target / scroll-anchoring never
 *   re-jumps while async panels change height (the shell also
 *   sets overflow-anchor: none). */
export default function AdminNav() {
  const [active, setActive] = useState("admin-wallet");
  const navRef = useRef<HTMLElement>(null);

  /* Centre a pill inside the pill row only — never the page.
     No-op when the pill is already fully visible in the row, so
     ordinary scrolling doesn't keep the row animating. */
  const centrePill = useCallback((id: string) => {
    const nav = navRef.current;
    const pill = nav?.querySelector<HTMLElement>(`a[data-id="${id}"]`);
    if (!nav || !pill) return;
    const viewLeft = pill.offsetLeft - nav.scrollLeft;
    const viewRight = viewLeft + pill.offsetWidth;
    if (viewLeft >= 8 && viewRight <= nav.clientWidth - 8) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    nav.scrollTo({
      left: pill.offsetLeft - (nav.clientWidth - pill.offsetWidth) / 2,
      behavior: reduced ? "auto" : "smooth",
    });
  }, []);

  /* Scroll-spy: highlight follows the section under the sticky
     header+nav. rAF-throttled, passive, state only. */
  useEffect(() => {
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
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /* Keep the active pill visible in the row as the highlight moves.
     Container-only scroll — this is what replaces scrollIntoView. */
  useEffect(() => {
    centrePill(active);
  }, [active, centrePill]);

  const goTo = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    setActive(id);
    centrePill(id);
    const el = document.getElementById(id);
    if (el) {
      /* Smooth page scroll, landing clear of the sticky header
         (49px) + nav (~49px). A user swipe interrupts it natively;
         the spy just follows wherever they end up. */
      const top = el.getBoundingClientRect().top + window.scrollY - 108;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      window.scrollTo({
        top: Math.max(0, top),
        behavior: reduced ? "auto" : "smooth",
      });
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
