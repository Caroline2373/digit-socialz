"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level error boundary: branded fallback with retry instead
 * of Next's default error screen. The real error is logged to the
 * console (platform logs); customers only see a friendly message —
 * never stack traces or database details. If money was involved,
 * orders/wallet state is server-side and idempotent, so retrying
 * or re-opening My purchases is safe.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[error-boundary]", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <span
        aria-hidden
        className="mx-auto grid h-16 w-16 place-items-center rounded-lg bg-gradient-to-br from-flame-500 to-amber-400 text-2xl font-black text-white shadow-glow"
      >
        !
      </span>
      <p className="eyebrow mt-6">Something went wrong</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
        That page hit a snag
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">
        Please try again in a moment. If you just paid, don&apos;t pay
        again — your order and delivery are saved in My purchases and
        sent to your email.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2.5">
        <button type="button" onClick={reset} className="btn-primary px-6 py-3">
          Try again
        </button>
        <Link href="/account" className="btn-ghost px-6 py-3">
          My purchases
        </Link>
        <Link href="/" className="btn-ghost px-6 py-3">
          Go home
        </Link>
      </div>
    </div>
  );
}
