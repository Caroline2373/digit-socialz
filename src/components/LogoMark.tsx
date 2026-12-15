"use client";

import { useId } from "react";

/**
 * Digit Socialz swoosh "D" mark: two swept orange/red blades split
 * by a dark slash gap (owner-chosen design, recreated as vector).
 * Gradient reads on dark and light themes; decorative — the
 * "Socialz" wordmark beside it (and the link's aria-label) carries
 * the name. Owner-chosen lockup: swoosh D + bold orange "Socialz"
 * exactly as supplied — do not adjust or edit the mark design.
 */
export default function LogoMark({
  className = "h-9 w-12",
}: {
  className?: string;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 48"
      className={`logo-mark ${className}`}
      focusable="false"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="64" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FF8A00" />
          <stop offset="0.55" stopColor="#F97316" />
          <stop offset="1" stopColor="#E11D12" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gid})`}
        d="M8 5h24c14 0 25 8 26.5 17C44 15 28 21 17 31c3-10-2-20-9-26Z"
      />
      <path
        fill={`url(#${gid})`}
        d="M58.5 26C57 37 45 44 32 44H16c5-4-3-6-13.5-.5C20 31 40 24 58.5 26Z"
      />
    </svg>
  );
}

/**
 * The full logo lockup, exactly as the owner supplied it: swoosh D
 * mark + bold orange "Socialz" beside it. Used everywhere the logo
 * appears (header, drawer, footer, auth, admin). Brand name in
 * copy/titles/metadata stays "Digit Socialz"; only the lockup text
 * is "Socialz". Decorative: surrounding link/heading aria-labels
 * carry the full name.
 */
export function LogoLockup({
  markClassName = "h-7 w-[37px]",
  textClassName = "text-[20px]",
  className = "",
}: {
  markClassName?: string;
  textClassName?: string;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      <LogoMark className={markClassName} />
      <span
        className={`logo-wordmark truncate font-display font-extrabold leading-none tracking-tight ${textClassName}`}
      >
        Socialz
      </span>
    </span>
  );
}
