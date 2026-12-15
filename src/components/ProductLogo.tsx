"use client";
import { useState } from "react";

/**
 * Product logo: admin-uploaded image when present, otherwise a
 * round orange first-letter badge. Fixed square dimensions +
 * object-cover + lazy loading, so cards/rows never shift (no CLS)
 * while the logo loads or if it fails (broken URL falls back to
 * the letter badge). Decorative: the product name sits beside it.
 */
const SIZES = {
  sm: { px: 40, cls: "h-10 w-10 text-sm" },
  md: { px: 56, cls: "h-14 w-14 text-lg" },
  lg: { px: 96, cls: "h-24 w-24 text-4xl" },
  xl: { px: 112, cls: "h-28 w-28 text-5xl" },
} as const;

export function firstLetter(name: string): string {
  const m = name.match(/[a-zA-Z0-9]/);
  return (m ? m[0] : "D").toUpperCase();
}

export default function ProductLogo({
  name,
  logoUrl,
  size = "md",
  className = "",
}: {
  name: string;
  logoUrl?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const { px, cls } = SIZES[size];
  // srcSet only for real URLs/paths: data/blob URLs contain
  // commas or are single-use, so descriptor parsing would break.
  const srcSet =
    logoUrl && /^(https?:\/\/|\/)/.test(logoUrl) && !/[\s,]/.test(logoUrl)
      ? `${logoUrl} 1x, ${logoUrl} 2x`
      : undefined;
  if (logoUrl && failedSrc !== logoUrl) {
    return (
      // Plain <img>: logos are already compressed (<=~200KB) and
      // square-cropped by the admin uploader; next/image would add
      // an optimizer round-trip for a fixed-size thumb.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        srcSet={srcSet}
        sizes={`${px}px`}
        alt=""
        aria-hidden="true"
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(logoUrl)}
        className={`max-w-full shrink-0 rounded-full border border-line bg-raised object-cover ${cls} ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`grid max-w-full shrink-0 place-items-center overflow-hidden rounded-full bg-accent font-display font-extrabold tracking-tight text-on-accent ${cls} ${className}`}
    >
      {firstLetter(name)}
    </span>
  );
}
