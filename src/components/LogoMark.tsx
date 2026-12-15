/**
 * Digit Socialz "D" orb: restrained premium mark — one simple
 * orange gradient, a thin ring, one small shadow, dark letter
 * (see .logo-mark in globals.css). No glow halo, no gloss, no
 * animation. Decorative: the wordmark beside it (and the link's
 * aria-label) carries the name.
 */
export default function LogoMark({
  className = "h-9 w-9 text-[15px]",
}: {
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`logo-mark ${className}`}>
      <span className="logo-mark-letter">D</span>
    </span>
  );
}
