"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { CheckIcon } from "./icons";

/**
 * Button for async actions: press scale comes from the global
 * button rule; `busy` swaps in a spinner (the one looping
 * animation allowed, also under reduced-motion) and sets
 * aria-busy + disabled; `success` shows a one-shot tick pop.
 * Width stays stable because the label text is kept.
 */
export default function AsyncButton({
  busy = false,
  success = false,
  busyLabel,
  successLabel,
  children,
  disabled,
  className = "btn-primary",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  success?: boolean;
  busyLabel?: string;
  successLabel?: string;
  children: ReactNode;
}) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`async-btn ${className}`}
    >
      {busy ? (
        <>
          <svg
            className="h-5 w-5 shrink-0 animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
            <path d="M22 12a10 10 0 0 0-10-10v3a7 7 0 0 1 7 7h3z" fill="currentColor" />
          </svg>
          {busyLabel ?? children}
        </>
      ) : success ? (
        <>
          <CheckIcon className="tick-pop h-4 w-4 shrink-0 text-success" />
          {successLabel ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}
