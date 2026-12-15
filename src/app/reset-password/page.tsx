"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthShell, AuthStepIndicator } from "@/components/AuthForm";
import AsyncButton from "@/components/AsyncButton";
import { useToast } from "@/components/Toast";
import { ArrowRightIcon, CheckIcon } from "@/components/icons";

/**
 * Landing page for the Supabase Auth recovery email. The link carries
 * the session in the URL fragment (#access_token=…&type=recovery);
 * we read it client-side, clear it from the address bar, and send it
 * once to /api/auth/reset to set the new password.
 */
export default function ResetPasswordPage() {
  const toast = useToast();
  const [token, setToken] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const t = params.get("access_token");
    setToken(t);
    setChecked(true);
    if (window.location.hash)
      window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8)
      return setError("Password must be at least 8 characters.");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          data?.error || "Could not reset your password. Request a new link.";
        setError(message);
        toast.error(message);
        return;
      }
      setDone(true);
      toast.success("Password updated — log in with your new password.");
    } catch {
      const message = "Network error. Please check your connection and try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="-mx-5 border-y border-line bg-surface px-5 py-7 sm:mx-0 sm:rounded-2xl sm:border sm:p-8">
        <p className="text-[11px] font-black uppercase tracking-[.22em] text-accent">
          Reset password
        </p>
        <h1 className="mt-2.5 text-[28px] font-extrabold leading-[1.12] tracking-tight text-cream sm:text-[32px]">
          Set a new <span className="text-accent">password.</span>
        </h1>
        <AuthStepIndicator step={1} total={1} label="Reset password" />

        {done ? (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-6 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg border border-success/30 bg-success/10 text-success">
              <CheckIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 text-lg font-extrabold text-cream">
              Password updated
            </p>
            <p className="mt-1.5 text-sm text-muted">
              Log in with your new password to continue shopping.
            </p>
            <Link
              href="/login?next=/shop"
              className="btn-primary mt-6 px-6 py-3"
            >
              Log in <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        ) : checked && !token ? (
          <div className="mt-8 rounded-xl border border-line bg-base p-6 text-center">
            <p className="font-extrabold text-cream">
              This reset link is invalid or has expired
            </p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
              Request a fresh link and open it soon after it arrives.
            </p>
            <Link
              href="/forgot-password"
              className="btn-primary mt-6 px-6 py-3"
            >
              Request a new link <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            <div>
              <label
                htmlFor="rp-password"
                className="mb-2 block text-[13px] font-bold text-cream"
              >
                New password
              </label>
              <div className="relative">
                <input
                  id="rp-password"
                  required
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  aria-describedby="rp-password-help"
                  placeholder="At least 8 characters"
                  className="h-[52px] w-full rounded-lg border border-line-strong bg-raised px-4 pr-20 text-base text-cream placeholder-faint outline-none transition-colors duration-150 focus:border-accent focus:shadow-ring"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-2 my-auto grid h-11 min-h-11 place-items-center rounded-lg px-3 py-1 text-[11px] font-black tracking-wider text-muted hover:text-accent"
                >
                  {showPassword ? "HIDE" : "SHOW"}
                </button>
              </div>
              <p
                id="rp-password-help"
                className="mt-2 text-xs leading-relaxed text-muted"
              >
                Use at least 8 characters. This protects your purchases and
                delivered accounts.
              </p>
            </div>
            {error && (
              <p
                role="alert"
                className="rounded-2xl border border-error/30 bg-error/10 px-4 py-3 text-sm font-semibold text-error"
              >
                {error}
              </p>
            )}
            <AsyncButton
              type="submit"
              busy={busy}
              busyLabel="Updating…"
              disabled={!checked}
              className="btn-primary w-full py-4 text-base"
            >
              Update password
              <ArrowRightIcon className="h-4 w-4" />
            </AsyncButton>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
