"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Cloudflare Turnstile widget (explicit render). Token state lives
 * in the parent; remount via `key` to reset after a failed submit —
 * tokens are single-use. `action` must match the server's
 * expectedAction for the endpoint being protected.
 */
interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
  reset: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("turnstile script failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export default function TurnstileWidget({
  siteKey,
  action,
  onToken,
}: {
  siteKey: string;
  action: string;
  onToken: (token: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let widgetId: string | undefined;
    setStatus("loading");
    setMessage("");
    loadScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        containerRef.current.innerHTML = "";
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "auto",
          action,
          size: "flexible",
          callback: (token: string) => {
            setMessage("");
            onTokenRef.current(token);
          },
          "expired-callback": () => {
            onTokenRef.current(null);
            setMessage("Verification expired — please complete the check again.");
          },
          "timeout-callback": () => {
            onTokenRef.current(null);
            setMessage("Verification timed out — please complete the check again.");
          },
          "error-callback": () => {
            onTokenRef.current(null);
            setMessage("Verification could not be completed. Please try the check again.");
          },
        });
        if (!cancelled) setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        onTokenRef.current(null);
        setStatus("error");
        setMessage(
          "The verification check could not load. Check your connection, then retry."
        );
      });
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          /* already gone */
        }
      }
      if (containerRef.current) containerRef.current.innerHTML = "";
    };
  }, [siteKey, action, retryCount]);

  return (
    <div>
      <p className="mb-1.5 text-sm font-bold text-cream" id={`turnstile-${action}-label`}>
        Security check
      </p>
      <div className="relative flex min-h-[65px] w-full min-w-0 max-w-full items-center justify-center overflow-x-auto rounded-lg border border-line bg-tile px-2 py-2">
        <div
          ref={containerRef}
          className="w-full"
          aria-labelledby={`turnstile-${action}-label`}
        />
        {status === "loading" && (
          <p
            className="absolute inset-0 grid place-items-center text-sm font-semibold text-muted"
            role="status"
          >
            Loading verification…
          </p>
        )}
      </div>
      {message && (
        <p className="field-error mt-1.5" role="alert">
          {message}{" "}
          {status === "error" && (
            <button
              type="button"
              className="font-bold underline"
              onClick={() => setRetryCount((n) => n + 1)}
            >
              Retry
            </button>
          )}
        </p>
      )}
    </div>
  );
}
