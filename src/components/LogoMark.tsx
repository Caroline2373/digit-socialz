/**
 * Digit Socialz "D" brand tile: glowing, bevelled, 3D.
 * All depth is painted with layered gradients + shadows on this
 * one small element (see .logo-mark in globals.css) — no blur
 * filters, no backdrop layers, no infinite animation, so it is
 * safe on Chrome Android. Decorative: the wordmark beside it
 * (and the link's aria-label) carries the name.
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
