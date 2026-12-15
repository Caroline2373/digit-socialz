"use client";

import { useEffect } from "react";

/**
 * Root-level error boundary (replaces the root layout when it
 * itself fails), so it must render its own <html>/<body> and use
 * inline styles — globals.css/Tailwind may not have loaded.
 * Branded, with a retry that re-renders the app.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error-boundary]", error);
  }, [error]);

  return (
    <html lang="en-GB">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#080706",
          color: "#fafafa",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: "24px",
          boxSizing: "border-box",
        }}
      >
        <main style={{ maxWidth: 440, textAlign: "center" }}>
          <div
            aria-hidden
            style={{
              width: 64,
              height: 64,
              margin: "0 auto",
              display: "grid",
              placeItems: "center",
              borderRadius: 16,
              background: "#ea430c",
              color: "#fff",
              fontSize: 28,
              fontWeight: 900,
            }}
          >
            !
          </div>
          <p
            style={{
              margin: "24px 0 0",
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#fb923c",
            }}
          >
            Digit Socialz
          </p>
          <h1
            style={{
              margin: "8px 0 0",
              fontSize: 30,
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            Something went wrong
          </h1>
          <p
            style={{
              margin: "10px 0 0",
              fontSize: 14,
              lineHeight: 1.6,
              color: "#a1a1aa",
            }}
          >
            Please try again in a moment. If you just paid, don&apos;t pay again
            — your order and delivery are saved in My purchases and sent to your
            email.
          </p>
          <div
            style={{
              marginTop: 28,
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              justifyContent: "center",
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                minHeight: 44,
                padding: "12px 24px",
                border: 0,
                borderRadius: 12,
                background: "#ea430c",
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                minHeight: 44,
                padding: "12px 24px",
                display: "inline-flex",
                alignItems: "center",
                borderRadius: 12,
                border: "1px solid rgba(255,255,255,0.15)",
                background: "rgba(255,255,255,0.04)",
                color: "#fafafa",
                fontSize: 14,
                fontWeight: 600,
                textDecoration: "none",
                boxSizing: "border-box",
              }}
            >
              Go home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
