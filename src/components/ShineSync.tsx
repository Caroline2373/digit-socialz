"use client";
import { useEffect } from "react";
/** Truly sync every shine sweep (logo + primary buttons) — the
 * owner-loved effect, kept exactly: same 3s cycle, same geometry,
 * logo and buttons crossing together.
 *
 * Batch 4 lag pass (audit 22) — same look, cheaper machinery:
 *  - CSS negative delay alone drifts for later-mounted buttons, so
 *    each shine animation's startTime is still pinned to one
 *    absolute clock phase (Date.now() modulo the 3s cycle).
 *  - No 3s interval forever: once pinned to the same absolute
 *    phase, identical-duration animations stay in sync on their
 *    own. Re-pin only on mount, when a shine element actually
 *    enters the DOM, when one scrolls back into view, and when
 *    the tab becomes visible again.
 *  - MutationObserver ignores mutations that add no shine element
 *    (the common case) instead of rescanning the page on every
 *    DOM change; bursts are coalesced into one animation frame.
 *  - IntersectionObserver pauses shine on off-screen buttons /
 *    logos (data-shine-off -> animation-play-state: paused in
 *    globals.css) and re-pins the phase as they return, so an
 *    off-screen footer logo or below-fold CTA costs nothing while
 *    everything visible still sweeps together. No will-change
 *    layers (removed in CSS; the transform animation composites
 *    on its own). Reduced-motion still disables shine in CSS. */
export const SHINE_CYCLE_MS = 3000;
const SHINE_SELECTOR = ".btn-primary,.btn-accent,.logo-shine";

export default function ShineSync() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const observed = new WeakSet<Element>();

    const pin = (els: Iterable<Element>) => {
      const phase = Date.now() % SHINE_CYCLE_MS;
      const start =
        Number(document.timeline.currentTime ?? performance.now()) - phase;
      for (const el of els) {
        el.getAnimations().forEach((a) => {
          const name = (a as CSSAnimation).animationName;
          if (name === "btn-shine" || name === "logo-shine") {
            try {
              a.startTime = start;
            } catch {
              /* noop */
            }
          }
        });
      }
    };

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const back: Element[] = [];
              for (const e of entries) {
                const el = e.target as HTMLElement;
                if (e.isIntersecting) {
                  if (el.dataset.shineOff) {
                    delete el.dataset.shineOff;
                    back.push(el);
                  }
                } else {
                  el.dataset.shineOff = "1";
                }
              }
              // Resume in phase with everything already on screen.
              if (back.length) pin(back);
            },
            { rootMargin: "80px" },
          )
        : null;

    const syncAll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const els = document.querySelectorAll(SHINE_SELECTOR);
        els.forEach((el) => {
          if (io && !observed.has(el)) {
            observed.add(el);
            io.observe(el);
          }
        });
        pin(els);
      });
    };

    syncAll();
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (
            node instanceof Element &&
            (node.matches(SHINE_SELECTOR) ||
              node.querySelector(SHINE_SELECTOR))
          ) {
            syncAll();
            return;
          }
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    const onVis = () => {
      if (!document.hidden) syncAll();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      mo.disconnect();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
