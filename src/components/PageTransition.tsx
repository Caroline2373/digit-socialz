/**
 * No page transition (round 4).
 *
 * History: View Transitions ghosted on Android Chrome (round 1),
 * an opacity-only whole-page fade still corrupted the wallet while
 * scrolling (round 2), and the desktop-only fade kept a wrapper
 * layer in the tree (round 3). With the glitch persisting on
 * Chrome 158, transitions are now off at every width: children
 * render plain, with no wrapper element, no class, no timer.
 * Reintroduce motion only after Chrome scrolling is proven clean
 * on the user's phone. template.tsx still remounts per navigation,
 * which is harmless without an animation.
 */
export default function PageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
