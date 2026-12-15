"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/AuthForm";
import { ArrowRightIcon, CheckIcon } from "@/components/icons";

/**
 * Landing page for the Supabase Auth recovery email. The link carries
 * the session in the URL fragment (#access_token=…&type=recovery);
 * we read it client-side, clear it from the address bar, and send it
 * once to /api/auth/reset to set the new password.
 */
export default function ResetPasswordPage() {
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
        setError(
          data?.error || "Could not reset your password. Request a new link.",
        );
        return;
      }
      setDone(true);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <div className="animate-fade">
        <p className="text-[11px] font-black uppercase tracking-[.22em] text-flame-400">
          Reset password
        </p>
        <h1 className="mt-4 text-[42px] font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl">
          Set a new <span className="text-flame-400">password.</span>
        </h1>

        {done ? (
          <div className="mt-8 rounded-xl border border-flame-500/25 bg-flame-500/[.07] p-6 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg bg-flame-600 text-white">
              <CheckIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 text-lg font-extrabold text-white">
              Password updated
            </p>
            <p className="mt-1.5 text-sm text-zinc-400">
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
          <div className="mt-8 rounded-xl border border-white/[.08] bg-white/[.03] p-6 text-center">
            <p className="font-extrabold text-white">
              This reset link is invalid or has expired
            </p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-zinc-400">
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
                className="mb-2 block text-[13px] font-bold text-zinc-300"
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
                  className="h-[54px] w-full rounded-2xl border border-white/20 bg-white/[.06] px-4 pr-20 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:border-flame-500/70 focus:bg-white/[.06]"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-2 my-auto grid h-11 min-h-11 place-items-center rounded-lg px-3 py-1 text-[11px] font-black tracking-wider text-zinc-400 transition hover:text-flame-300"
                >
                  {showPassword ? "HIDE" : "SHOW"}
                </button>
              </div>
              <p
                id="rp-password-help"
                className="mt-2 text-xs leading-relaxed text-zinc-400"
              >
                Use at least 8 characters. This protects your purchases and
                delivered accounts.
              </p>
            </div>
            {error && (
              <p
                role="alert"
                className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !checked}
              className="btn-primary w-full py-4 text-base"
            >
              {busy ? "Updating…" : "Update password"}
              {!busy && <ArrowRightIcon className="h-4 w-4" />}
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
