/**
 * Digit Socialz logo: owner's exact supplied artwork (2026-12-26,
 * orbit symbol + "Digit Socialz / Connected to Everything."),
 * used whole and unedited — only scaled by CSS height. No crop,
 * recolour, shine overlay or redraw. White background is part of
 * the supplied image. Decorative: surrounding aria-labels carry
 * the full "Digit Socialz" name.
 */
const LOGO_SRC = "/logo-digit-socialz-v2.svg";

export default function LogoMark({
  className = "h-12 w-auto",
}: {
  className?: string;
}) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={LOGO_SRC}
      alt=""
      aria-hidden="true"
      draggable={false}
      width={1600}
      height={600}
      className={`logo-mark max-w-full ${className}`}
    />
  );
}

/**
 * Full lockup exactly as supplied (1600×600). `className` controls
 * rendered height; width follows the 8:3 ratio (h-12 ≈ 128px wide,
 * like the reference header logo size).
 */
export function LogoLockup({
  className = "h-12 w-auto",
}: {
  className?: string;
}) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={LOGO_SRC}
      alt=""
      aria-hidden="true"
      draggable={false}
      width={1600}
      height={600}
      className={`logo-mark max-w-full ${className}`}
    />
  );
}
