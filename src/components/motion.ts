/** Shared motion gate: reduced-motion and low-end devices
 * (html[data-low-end], set pre-paint in layout) get no entrance,
 * drawer/sheet slide, stagger, toast slide or count-up. CSS in
 * globals.css enforces the same for declarative animations; this
 * helper covers JS-driven motion (timers, rAF, drag). */
export function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.hasAttribute("data-low-end")) return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
