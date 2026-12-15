"use client";

import { useEffect, useState } from "react";

/**
 * Page entrance: opacity fade 150ms, DESKTOP ONLY (round 3).
 *
 * History: cross-document View Transitions ghosted/duplicated
 * elements on Android Chrome (round 1 removal). The replacement
 * opacity-only whole-page fade still promoted the page to one huge
 * composited layer and the wallet kept corrupting while scrolling
 * on Chrome Android (round 2). The user asked for a light 150ms
 * opacity fade; it is therefore applied only at >=768px, never on
 * phones (the buggy surface), never on low-end devices
 * (html[data-low-end], set before paint in layout.tsx) and never
 * under prefers-reduced-motion — see .page-fade in globals.css.
 * The class is removed on animationend, with a timeout fallback,
 * so no layer is ever left behind even if the animation fails.
 * template.tsx remounts this per navigation; the wrapper is a plain
 * block div inside <main> (header/tab bar are outside it).
 */
export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const [fading, setFading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setFading(false), 250);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      className={fading ? "page-fade" : undefined}
      onAnimationEnd={() => setFading(false)}
    >
      {children}
    </div>
  );
}
