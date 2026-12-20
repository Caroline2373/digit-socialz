/**
 * Digit Socialz logo: the owner's exact supplied artwork
 * (swoosh D + bold orange "Socialz"), cropped tightly with the
 * black background removed to transparency. Do not redraw,
 * recolour or edit the design. The artwork files in /public are
 * SVG wrappers around the transparent WebP extraction so they can
 * be versioned and cached; there is no black box on either theme.
 * Decorative: surrounding link/heading aria-labels carry the full
 * "Digit Socialz" name.
 *
 * Shine (owner request 2026-12-20): a light sweep passes over the
 * artwork only. The overlay is CSS-masked with the same logo file,
 * so light appears inside the mark + "Socialz" letterforms and
 * never on the transparent background. Artwork itself untouched.
 */
export default function LogoMark({
  className = "h-9 w-auto",
}: {
  className?: string;
}) {
  return (
    <span className="logo-shine-wrap">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-mark-exact-v1.svg"
        alt=""
        aria-hidden="true"
        draggable={false}
        width={363}
        height={240}
        className={`logo-mark ${className}`}
      />
      <span aria-hidden="true" className="logo-shine logo-shine-mark" />
    </span>
  );
}

/**
 * Full lockup exactly as supplied. Used in the header (including
 * phones), drawer, footer, auth, admin and support desk.
 * `className` controls the rendered height; width follows the
 * artwork's 1104:240 ratio (h-7 ≈ 129px wide, fits a 320px phone
 * header beside the menu/account/bag buttons).
 */
export function LogoLockup({
  className = "h-7 w-auto",
}: {
  className?: string;
}) {
  return (
    <span className="logo-shine-wrap">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-lockup-exact-small-v1.svg"
        srcSet="/logo-lockup-exact-small-v1.svg 384w, /logo-lockup-exact-v1.svg 1104w"
        sizes="(max-width: 640px) 160px, 480px"
        alt=""
        aria-hidden="true"
        draggable={false}
        width={1104}
        height={240}
        className={`logo-mark max-w-full ${className}`}
      />
      {/* Soft sweep over the whole lockup (a little through
          "Socialz"), plus a brighter pass clipped to the mark. */}
      <span aria-hidden="true" className="logo-shine logo-shine-lockup" />
      <span aria-hidden="true" className="logo-shine logo-shine-lockup-mark" />
    </span>
  );
}
