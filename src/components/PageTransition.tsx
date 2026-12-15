"use client";

/**
 * Pages render instantly — no entrance animation, no wrapper element.
 *
 * History: cross-document View Transitions ghosted/duplicated elements
 * on Android Chrome (round 1 removal). The replacement opacity-only
 * .page-enter fade still promoted the entire page to one huge
 * composited layer and the wallet kept corrupting while scrolling on
 * a low-end Android (round 2, 2026-12-15). Safest is no animation
 * layer at all: template.tsx remounts per navigation and children
 * paint as plain document flow. Auth routes are unaffected either way.
 */
export default function PageTransition({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
