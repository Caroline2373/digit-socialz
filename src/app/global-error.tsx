"use client";

import { useEffect } from "react";

/**
 * Root-level error boundary (replaces the root layout when it
 * itself fails), so it must render its own <html>/<body> and use
 * inline styles — globals.css/Tailwind may not have loaded, and
 * the site theme variables cannot be relied on here.
 *
 * Theme comes from the system instead: a small style tag defines
 * the colour variables for light and dark via
 * prefers-color-scheme (the hex values below are those theme
 * definitions only — every element style uses the variables).
 * Layout is fluid: full width, border-box, wrapping text, so it
 * never overflows a narrow phone.
 */
const THEME_CSS = `
:root {
  color-scheme: light dark;
  --ge-bg: #faf6f0;
  --ge-surface: #ffffff;
  --ge-line: #e7ddd3;
  --ge-text: #1c1410;
  --ge-muted: #65564c;
  --ge-accent: #c2410c;
  --ge-accent-text: #9a3412;
  --ge-on-accent: #ffffff;
}
@media (prefers-color-scheme: dark) {
  :root {
    --ge-bg: #050505;
    --ge-surface: #161211;
    --ge-line: #2a2320;
    --ge-text: #f7f2ee;
    --ge-muted: #b8aba3;
    --ge-accent: #f97316;
    --ge-accent-text: #fdba74;
    --ge-on-accent: #1a0e04;
  }
}
`;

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
      <head>
        <style>{THEME_CSS}</style>
      </head>
      <body
        style={{
          margin: 0,
          width: "100%",
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--ge-bg)",
          color: "var(--ge-text)",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: "24px",
          boxSizing: "border-box",
          overflowWrap: "anywhere",
        }}
      >
        <main
          style={{
            width: "100%",
            minWidth: 0,
            maxWidth: 440,
            boxSizing: "border-box",
            textAlign: "center",
          }}
        >
          <div
            aria-hidden
            style={{
              width: 64,
              height: 64,
              maxWidth: "100%",
              margin: "0 auto",
              display: "grid",
              placeItems: "center",
              borderRadius: 16,
              background: "var(--ge-accent)",
              color: "var(--ge-on-accent)",
              fontSize: 28,
              fontWeight: 900,
              boxSizing: "border-box",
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
              color: "var(--ge-accent-text)",
              overflowWrap: "anywhere",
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
              overflowWrap: "anywhere",
            }}
          >
            Something went wrong
          </h1>
          <p
            style={{
              margin: "10px 0 0",
              fontSize: 14,
              lineHeight: 1.6,
              color: "var(--ge-muted)",
              overflowWrap: "anywhere",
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
              width: "100%",
              minWidth: 0,
              boxSizing: "border-box",
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                flex: "1 1 auto",
                minWidth: 0,
                maxWidth: "100%",
                minHeight: 44,
                padding: "12px 24px",
                border: 0,
                borderRadius: 12,
                background: "var(--ge-accent)",
                color: "var(--ge-on-accent)",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
                boxSizing: "border-box",
                overflowWrap: "anywhere",
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                flex: "1 1 auto",
                minWidth: 0,
                maxWidth: "100%",
                minHeight: 44,
                padding: "12px 24px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 12,
                border: "1px solid var(--ge-line)",
                background: "var(--ge-surface)",
                color: "var(--ge-text)",
                fontSize: 14,
                fontWeight: 600,
                textDecoration: "none",
                boxSizing: "border-box",
                overflowWrap: "anywhere",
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
