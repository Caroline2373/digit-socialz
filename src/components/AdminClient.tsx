"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { LogoLockup } from "./LogoMark";

/* Turnstile widget for admin login (action "admin-login").
   Same explicit-render lifecycle as the sign-up widget: parent
   remounts via key to reset after a failed attempt. */
function AdminTurnstile({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  useEffect(() => {
    let cancelled = false;
    let widgetId: string | undefined;
    const render = () => {
      if (cancelled || !ref.current || !window.turnstile) return;
      ref.current.innerHTML = "";
      widgetId = window.turnstile.render(ref.current, {
        sitekey: siteKey,
        theme: "auto",
        action: "admin-login",
        size: "flexible",
        callback: (t: string) => onTokenRef.current(t),
        "expired-callback": () => onTokenRef.current(null),
        "timeout-callback": () => onTokenRef.current(null),
        "error-callback": () => onTokenRef.current(null),
      });
    };
    if (window.turnstile) render();
    else {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = render;
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) {
        try { window.turnstile.remove(widgetId); } catch { /* gone */ }
      }
      if (ref.current) ref.current.innerHTML = "";
    };
  }, [siteKey]);
  return (
    <div>
      <p className="label mb-2">Security check</p>
      <div className="flex min-h-[65px] w-full min-w-0 max-w-full items-center justify-center overflow-x-auto rounded-lg border border-line bg-tile px-2 py-2">
        <div ref={ref} className="w-full" />
      </div>
    </div>
  );
}

export function AdminLogin({
  totpEnabled = false,
  turnstileSiteKey = "",
}: {
  totpEnabled?: boolean;
  turnstileSiteKey?: string;
}) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  return (
    <div className="mx-auto w-full min-w-0 max-w-md py-10 sm:py-16">
      <div className="mb-6 flex items-center justify-center gap-3">
        <LogoLockup className="h-8 w-auto" />
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">
          Admin
        </span>
      </div>
      <form
        className="card space-y-4 p-6 sm:p-8"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          if (turnstileSiteKey && !token) {
            setError("Please complete the security check first.");
            return;
          }
          setBusy(true);
          setError("");
          try {
            const res = await fetch("/api/admin/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password, code, turnstileToken: token }),
            });
            if (res.ok) {
              router.refresh();
              return;
            }
            const json = await res.json().catch(() => ({}));
            setError(json.error || "Login failed. Please try again.");
          } catch {
            setError("Network error. Please try again.");
          } finally {
            setBusy(false);
            setToken(null);
            setWidgetKey((k) => k + 1); // tokens are single-use
          }
        }}
      >
        <p className="eyebrow">Admin</p>
        <h1 className="text-2xl font-extrabold tracking-tight text-cream">Admin login</h1>
        <p className="text-sm text-muted">
          Enter the admin password
          {totpEnabled ? " and the 6-digit code from your authenticator app" : ""}.
          On the live site, admin stays disabled until{" "}
          <code>ADMIN_PASSWORD</code> is set in the host environment variables.
        </p>
        <div>
          <label htmlFor="admin-password" className="label mb-2 block">
            Password
          </label>
          <input
            id="admin-password"
            type="password"
            required
            autoComplete="current-password"
            aria-label="Admin password"
            className="input"
            placeholder="Admin password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {totpEnabled && (
          <div>
            <label htmlFor="admin-code" className="label mb-2 block">
              Authenticator code
            </label>
            <input
              id="admin-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="Authenticator code"
              className="input"
              placeholder="6-digit code (or recovery code)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
        )}
        {turnstileSiteKey && (
          <AdminTurnstile key={widgetKey} siteKey={turnstileSiteKey} onToken={setToken} />
        )}
        {error && (
          <p role="alert" className="text-sm font-semibold text-error">
            {error}
          </p>
        )}
        <button className="btn-primary w-full py-3" disabled={busy}>
          {busy ? "Checking…" : "Log in"}
        </button>
      </form>
    </div>
  );
}

export function AdminLogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost px-4 py-2 text-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
        router.refresh();
      }}
    >
      Log out
    </button>
  );
}

/**
 * One-time two-factor setup, shown in the dashboard until
 * ADMIN_TOTP_SECRET is set. Generates a secret server-side, the
 * owner adds it to an authenticator app (tap the link on the
 * phone, or type the secret), proves it with a test code, then
 * pastes the secret into the host env as ADMIN_TOTP_SECRET.
 */
export function TotpSetupPanel() {
  const [secret, setSecret] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);

  const grouped = secret.replace(/(.{4})/g, "$1 ").trim();

  return (
    <section className="card space-y-3 border-accent/40">
      <h2 className="font-extrabold text-cream">
        Turn on two-factor login (recommended)
      </h2>
      <p className="text-sm leading-relaxed text-muted">
        Right now the password alone opens this dashboard. With two-factor,
        login also needs a 6-digit code from an authenticator app
        (Google Authenticator, Microsoft Authenticator, Authy…), so a
        leaked password is not enough.
      </p>
      {!secret ? (
        <button
          type="button"
          className="btn-primary px-5 py-2.5"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg("");
            const res = await fetch("/api/admin/totp-setup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "generate" }),
            });
            const json = await res.json().catch(() => ({}));
            setBusy(false);
            if (res.ok) {
              setSecret(json.secret);
              setOtpauth(json.otpauthUrl);
            } else setMsg(json.error || "Could not start setup. Please try again.");
          }}
        >
          {busy ? "Generating…" : "Set up two-factor"}
        </button>
      ) : (
        <div className="space-y-4">
          <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted">
            <li>
              On your phone,{" "}
              <a href={otpauth} className="font-bold text-accent underline underline-offset-4">
                tap here to add Digit Socialz to your authenticator app
              </a>
              , or add it manually with this secret key:
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <code className="break-all rounded-lg border border-line bg-raised px-3 py-2 font-mono text-sm font-bold text-cream">
                  {grouped}
                </code>
                <button
                  type="button"
                  className="btn-ghost px-3 py-1.5 text-xs"
                  onClick={() => navigator.clipboard?.writeText(secret).catch(() => {})}
                >
                  Copy secret
                </button>
              </span>
            </li>
            <li>Enter the current 6-digit code from the app to prove it works:</li>
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="Test authenticator code"
              className="input w-44"
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button
              type="button"
              className="btn-ghost px-4 py-2.5"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setMsg("");
                const res = await fetch("/api/admin/totp-setup", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "verify", secret, code }),
                });
                const json = await res.json().catch(() => ({}));
                setBusy(false);
                if (res.ok) setVerified(true);
                else setMsg(json.error || "That code does not match.");
              }}
            >
              Test code
            </button>
          </div>
          {verified && (
            <div className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm leading-relaxed text-cream" role="status">
              <p className="font-bold text-success">Code verified — one last step:</p>
              <p className="mt-1">
                In Cloudflare, open your Worker → Settings → Variables and
                Secrets → add a <strong>Secret</strong> named{" "}
                <code className="font-mono font-bold">ADMIN_TOTP_SECRET</code>{" "}
                with the secret key above as the value, then deploy/save.
                From the next login, password + code are both required.
                Keep the secret private — never send it in chat.
              </p>
            </div>
          )}
        </div>
      )}
      {msg && (
        <p role="alert" className="text-sm font-semibold text-error">
          {msg}
        </p>
      )}
    </section>
  );
}

export function AddStockForm({ products }: { products: Product[] }) {
  const [variantId, setVariantId] = useState(
    products[0]?.variants[0]?.id ?? "",
  );
  const [secrets, setSecrets] = useState("");
  const [msg, setMsg] = useState("");
  const [msgOk, setMsgOk] = useState(true);
  const [stockBusy, setStockBusy] = useState(false);
  const router = useRouter();
  const detected = secrets.trim()
    ? secrets.includes("---")
      ? secrets.split(/^---+$/m).filter((b) => b.trim()).length
      : secrets.split("\n").filter((l) => l.trim()).length
    : 0;
  return (
    <form
      className="card space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (stockBusy) return;
        setStockBusy(true);
        setMsg("");
        try {
        const res = await fetch("/api/admin/stock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ variantId, secrets }),
        });
        const json = await res.json();
        if (res.ok) {
          setMsgOk(true);
          setMsg(`Added ${json.added} item(s) to stock.`);
          setSecrets("");
          router.refresh();
        } else {
          setMsgOk(false);
          setMsg(`${json.error}`);
        }
        } catch {
          setMsgOk(false);
          setMsg("Could not add stock. Check your connection and try again.");
        } finally {
          setStockBusy(false);
        }
      }}
    >
      <h2 className="font-extrabold text-cream">Stock — accounts to auto-deliver</h2>
      <p className="admin-help">Paste accounts here; each one is sold once and sent automatically to the buyer's email + order page after payment.</p>
      <div>
        <label htmlFor="stock-variant" className="label mb-2 block">
          Product plan<span className="admin-help block">Which product + plan these accounts belong to.</span>
        </label>
        <select
          id="stock-variant"
          className="input"
        value={variantId}
        onChange={(e) => setVariantId(e.target.value)}
      >
        {products.map((p) => (
          <optgroup key={p.slug} label={p.name}>
            {p.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {p.name} — {v.label}
              </option>
            ))}
          </optgroup>
        ))}
        </select>
      </div>
      <div>
        <label htmlFor="stock-secrets" className="label mb-2 block">
          Accounts to deliver<span className="admin-help block">One account per block, separated by a line with only ---</span>
        </label>
        <textarea
          id="stock-secrets"
        required
        rows={6}
        className="input font-mono text-base"
        value={secrets}
        onChange={(e) => setSecrets(e.target.value)}
        placeholder={
          "Paste accounts here. Separate each account with a line containing only ---\n\nEmail: buyer1@example.com\nPassword: xxxxx\n---\nEmail: buyer2@example.com\nPassword: yyyyy"
        }
        />
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Each block becomes one sellable item, delivered to the buyer's email +
        order page automatically after payment. One single-line code per line
        also works.
      </p>
      {detected > 0 && (
        <p className="text-sm font-bold text-cream" role="status">
          {detected} account{detected === 1 ? "" : "s"} detected
        </p>
      )}
      {msg && (
        <p role="status" className={`rounded-lg border px-4 py-3 text-sm font-semibold ${msgOk ? "border-success/30 bg-success/10 text-success" : "border-error/30 bg-error/10 text-error"}`}>
          {msg}
        </p>
      )}
      <button className="btn-primary" disabled={stockBusy}>{stockBusy ? "Adding…" : "Add to Stock"}</button>
    </form>
  );
}
