"use client";
import { useEffect } from "react";
/** Truly sync every shine sweep (logo + primary buttons).
 * CSS negative delay alone cannot do this: it is relative to when
 * each element is inserted, so a button mounted later drifts from
 * the header logo. Instead pin every shine animation's startTime
 * to the same absolute clock phase (Date.now() modulo the 3s
 * cycle), on mount, on DOM changes (new buttons/pages), and on
 * visibility return. All sweeps then cross at the same moment. */
export const SHINE_CYCLE_MS = 3000;
export default function ShineSync() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const phase = Date.now() % SHINE_CYCLE_MS;
        const start = Number(document.timeline.currentTime ?? performance.now()) - phase;
        document
          .querySelectorAll<HTMLElement>(".btn-primary,.btn-accent,.logo-shine")
          .forEach((el) => {
            el.getAnimations().forEach((a) => {
              const name = (a as CSSAnimation).animationName;
              if (name === "btn-shine" || name === "logo-shine") {
                try { a.startTime = start; } catch { /* noop */ }
              }
            });
          });
      });
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true, subtree: true });
    const onVis = () => { if (!document.hidden) sync(); };
    document.addEventListener("visibilitychange", onVis);
    const iv = setInterval(sync, SHINE_CYCLE_MS);
    return () => { mo.disconnect(); document.removeEventListener("visibilitychange", onVis); clearInterval(iv); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
