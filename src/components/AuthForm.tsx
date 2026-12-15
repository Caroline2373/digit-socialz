"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon, BoltIcon, HeadsetIcon, LockIcon, ShieldIcon } from "./icons";
import { whatsappLink } from "@/lib/data";

/**
 * Full-screen login / register experience.
 * Login: one step. Register: step 1 (name, email, +234 phone),
 * step 2 (password) with a progress bar. Posts to
 * /api/auth/login|signup — session cookies are httpOnly and set by the
 * server — then full-navigates to `next`.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  // Normal document flow, NOT position:fixed. A fixed shell inside the
  // animated page wrapper got trapped in its stacking context under the
  // sticky header/bottom tabs, and logo tiles appeared to drift over the
  // form while scrolling. Auth pages render without site chrome (see
  // SiteChrome), so a plain full-height section scrolls naturally.
  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip bg-ink">
      <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-flame-600/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-5 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2" aria-label="Digit Socialz home">
            <span className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-flame-600 via-flame-500 to-amber-400 text-[15px] font-black text-white shadow-glow">
              D
              <span className="pointer-events-none absolute -right-2 -top-3 h-6 w-6 rounded-full bg-white/30 blur-md" />
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-white">
              Digit<span className="bg-gradient-to-r from-flame-400 to-amber-400 bg-clip-text text-transparent">Socialz</span>
            </span>
          </Link>
          <Link href="/" className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-zinc-400 transition duration-300 hover:text-white">
            Back to site
          </Link>
        </div>
        <div className="flex flex-1 flex-col justify-center py-6">{children}</div>
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pb-2 text-[11px] font-semibold text-zinc-500">
          <span className="inline-flex items-center gap-1.5"><LockIcon className="h-3.5 w-3.5 text-flame-400" /> Secure Paystack payment</span>
          <span className="inline-flex items-center gap-1.5"><BoltIcon className="h-3.5 w-3.5 text-flame-400" /> Instant delivery</span>
          <a href={whatsappLink("Hi Digit Socialz! I need support.")} target="_blank" rel="noreferrer"
             className="inline-flex items-center gap-1.5 transition hover:text-zinc-300">
            <HeadsetIcon className="h-3.5 w-3.5 text-flame-400" /> WhatsApp support
          </a>
          <span className="inline-flex items-center gap-1.5"><ShieldIcon className="h-3.5 w-3.5 text-flame-400" /> Warranty included</span>
        </p>
      </div>
    </div>
  );
}

const inputCls =
  "h-[54px] w-full rounded-2xl border border-white/20 bg-white/[.06] px-4 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:border-flame-500/70 focus:bg-white/[.06] focus:ring-4 focus:ring-flame-500/15";
const labelCls = "mb-2 block text-[13px] font-bold text-zinc-300";

export default function AuthForm({
  mode,
  next,
  demo,
  notice,
}: {
  mode: "login" | "signup";
  next: string;
  demo: boolean;
  notice?: string;
}) {
  const isSignup = mode === "signup";
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  // Errors/info must never be missed below the fold on a phone.
  useEffect(() => {
    if (error || info) alertRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error, info]);

  const phoneValid = /^(\+?234|0)?\d{10}$/.test(phone.replace(/[\s-]/g, ""));

  function continueToPassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setError("Enter a valid email address.");
    if (!phoneValid)
      return setError("Enter a valid Nigerian phone number (e.g. 0803 123 4567).");
    setStep(2);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setError("Enter a valid email address.");
    if (isSignup && password.length < 8)
      return setError("Password must be at least 8 characters.");
    if (!password) return setError("Enter your password.");
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isSignup ? { name: name.trim(), phone: phone.trim() } : {}),
          email: email.trim(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Something went wrong. Please try again.");
        return;
      }
      if (data?.needsConfirmation) {
        setInfo(
          "Check your email to confirm your account, then log in. " +
            "If it does not arrive in a few minutes, check your spam folder."
        );
        return;
      }
      window.location.href = next;
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const passwordField = (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <label htmlFor="auth-password" className="text-[13px] font-bold text-zinc-300">
          Password
        </label>
        {!isSignup && (
          <Link href="/forgot-password"
            className="text-[13px] font-bold text-zinc-400 underline decoration-zinc-600 underline-offset-4 transition hover:text-flame-300">
            Forgot password?
          </Link>
        )}
      </div>
      <div className="relative">
        <input id="auth-password" className={`${inputCls} pr-20`}
          type={showPassword ? "text" : "password"}
          autoComplete={isSignup ? "new-password" : "current-password"}
          aria-describedby={isSignup ? "auth-password-help" : undefined}
          placeholder={isSignup ? "At least 8 characters" : "Your password"}
          value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button type="button" onClick={() => setShowPassword((v) => !v)}
          aria-label={showPassword ? "Hide password" : "Show password"}
          className="absolute right-2 top-1/2 grid min-h-11 -translate-y-1/2 place-items-center rounded-full px-3 py-1 text-[11px] font-black tracking-wider text-zinc-400 transition hover:text-flame-300">
          {showPassword ? "HIDE" : "SHOW"}
        </button>
      </div>
      {isSignup && (
        <p id="auth-password-help" className="mt-2 text-xs leading-relaxed text-zinc-400">
          Use at least 8 characters. This protects your purchases and delivered accounts.
        </p>
      )}
    </div>
  );

  const alerts = (
    <div ref={alertRef} className="space-y-3 empty:hidden">
      {error && (
        <p role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="rounded-2xl border border-flame-500/30 bg-flame-500/10 px-4 py-3 text-sm font-semibold text-flame-200">
          {info}
        </p>
      )}
    </div>
  );

  return (
    <AuthShell>
      <div key={isSignup ? `signup-${step}` : "login"} className="animate-fade">
        <p className="text-[11px] font-black uppercase tracking-[.22em] text-flame-400">
          {isSignup ? "Create account" : "Log in"}
        </p>

        {isSignup && (
          <div className="mt-4" aria-label={`Step ${step} of 2`}>
            <div className="flex items-center justify-between text-xs font-bold text-zinc-500">
              <span>Step {step} of 2</span>
              <span>{step === 1 ? "Your details" : "Set a password"}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[.08]" role="progressbar" aria-label="Registration progress" aria-valuemin={1} aria-valuemax={2} aria-valuenow={step}>
              <div className="h-full rounded-full bg-gradient-to-r from-flame-600 via-flame-500 to-amber-400 transition-all duration-500"
                style={{ width: step === 1 ? "50%" : "100%" }} />
            </div>
          </div>
        )}

        <h1 className="mt-4 text-[42px] font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl">
          {isSignup ? (
            step === 1 ? (
              <>Let&apos;s get you{" "}
                <span className="bg-gradient-to-r from-flame-400 to-amber-400 bg-clip-text text-transparent">started.</span>
              </>
            ) : (
              <>Almost{" "}
                <span className="bg-gradient-to-r from-flame-400 to-amber-400 bg-clip-text text-transparent">there.</span>
              </>
            )
          ) : (
            <>Welcome{" "}
              <span className="bg-gradient-to-r from-flame-400 to-amber-400 bg-clip-text text-transparent">back.</span>
            </>
          )}
        </h1>
        <p className="mt-3 text-[15px] text-zinc-400">
          {isSignup ? (
            <>Already have an account?{" "}
              <Link href={`/login?next=${encodeURIComponent(next)}`}
                className="font-bold text-white underline decoration-flame-500 decoration-2 underline-offset-4 transition hover:text-flame-300">
                Log in
              </Link>
            </>
          ) : (
            <>Don&apos;t have an account?{" "}
              <Link href={`/signup?next=${encodeURIComponent(next)}`}
                className="font-bold text-white underline decoration-flame-500 decoration-2 underline-offset-4 transition hover:text-flame-300">
                Sign up
              </Link>
            </>
          )}
        </p>

        {notice && (
          <p role="status" className="mt-5 flex items-start gap-2 rounded-2xl bg-flame-500/10 px-4 py-3 text-sm font-semibold text-flame-200 ring-1 ring-inset ring-flame-500/25">
            <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" /> {notice}
          </p>
        )}
        {demo && (
          <p className="mt-5 rounded-2xl border border-white/[.08] bg-white/[.03] px-4 py-3 text-sm text-zinc-400">
            Demo mode: accounts are stored in memory only and reset when the server restarts.
          </p>
        )}

        {isSignup && step === 1 ? (
          <form onSubmit={continueToPassword} className="mt-8 space-y-5" noValidate>
            <div>
              <label htmlFor="auth-name" className={labelCls}>Full name</label>
              <input id="auth-name" className={inputCls} type="text" autoComplete="name" autoCapitalize="words" enterKeyHint="next"
                placeholder="e.g. Adaeze Okafor" value={name}
                onChange={(e) => setName(e.target.value)} maxLength={80} required />
            </div>
            <div>
              <label htmlFor="auth-email" className={labelCls}>Email address</label>
              <input id="auth-email" className={inputCls} type="email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" aria-describedby="auth-email-help"
                placeholder="you@example.com" value={email}
                onChange={(e) => setEmail(e.target.value)} required />
              <p id="auth-email-help" className="mt-2 text-xs text-zinc-400">Your delivered accounts are sent to this email.</p>
            </div>
            <div>
              <label htmlFor="auth-phone" className={labelCls}>Phone / WhatsApp number</label>
              <div className="flex overflow-hidden rounded-2xl border border-white/20 bg-white/[.06] transition duration-300 focus-within:border-flame-500/70 focus-within:ring-4 focus-within:ring-flame-500/15">
                <span className="grid shrink-0 place-items-center border-r border-white/[.08] bg-white/[.03] px-4 text-[15px] font-bold text-zinc-300">
                  +234
                </span>
                <input id="auth-phone" type="tel" inputMode="tel" autoComplete="tel-national" enterKeyHint="next" aria-describedby="auth-phone-help"
                  className="h-[54px] min-w-0 flex-1 bg-transparent px-4 text-base text-white placeholder-zinc-400 outline-none"
                  placeholder="803 123 4567" value={phone}
                  onChange={(e) => setPhone(e.target.value)} required />
              </div>
              <p id="auth-phone-help" className="mt-2 text-xs text-zinc-400">For support and order updates on WhatsApp.</p>
            </div>
            {alerts}
            <button type="submit" className="btn-primary w-full py-4 text-base">
              Continue <ArrowRightIcon className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            {!isSignup && (
              <div>
                <label htmlFor="auth-email" className={labelCls}>Email address</label>
                <input id="auth-email" className={inputCls} type="email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next"
                  placeholder="you@example.com" value={email}
                  onChange={(e) => setEmail(e.target.value)} required />
              </div>
            )}
            {isSignup && (
              <p className="rounded-2xl bg-white/[.03] px-4 py-3 text-sm text-zinc-400 ring-1 ring-inset ring-white/[.07]">
                Registering <b className="font-bold text-white">{email}</b>
                {phone ? <> · <b className="font-bold text-white">+234 {phone.replace(/^(\+?234|0)/, "")}</b></> : null}
              </p>
            )}
            {passwordField}
            {alerts}
            <button type="submit" className="btn-primary w-full py-4 text-base" disabled={busy}>
              {busy ? "Please wait…" : isSignup ? "Create account" : "Continue"}
              {!busy && <ArrowRightIcon className="h-4 w-4" />}
            </button>
            {isSignup && (
              <button type="button" onClick={() => { setStep(1); setError(""); }}
                className="min-h-11 w-full py-3 text-center text-sm font-bold text-zinc-400 transition hover:text-white">
                ← Back to your details
              </button>
            )}
          </form>
        )}
      </div>
    </AuthShell>
  );
}
