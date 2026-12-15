"use client";
import { useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/AuthForm";
import { ArrowRightIcon, MailIcon } from "@/components/icons";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setError("Enter a valid email address.");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      setDemo(Boolean(data?.demo));
      setSent(true);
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
          Forgot password
        </p>
        <h1 className="mt-4 text-[42px] font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl">
          Reset your <span className="text-flame-400">password.</span>
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">
          Enter your account email and we will send you a secure link to set a
          new password.
        </p>

        {sent ? (
          <div className="mt-8 rounded-xl border border-flame-500/25 bg-flame-500/[.07] p-6 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg bg-flame-600 text-white">
              <MailIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 text-lg font-extrabold text-white">
              Check your inbox
            </p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-zinc-400">
              {demo
                ? "Demo mode has no mailer, so no email was sent. On the live site a reset link would arrive at your account email."
                : `If an account exists for ${email.trim()}, a password reset link is on its way. Check your spam folder too — the link expires, so use it soon.`}
            </p>
            <Link href="/login" className="btn-primary mt-6 px-6 py-3">
              Back to log in <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <p className="mt-4 text-sm text-zinc-500">
              Still stuck?{" "}
              <a
                href={whatsappLink(
                  "Hi Digit Socialz! I can't reset my password.",
                )}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-flame-400 transition hover:text-flame-300"
              >
                WhatsApp support ({WHATSAPP_DISPLAY})
              </a>
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            <div>
              <label
                htmlFor="fp-email"
                className="mb-2 block text-[13px] font-bold text-zinc-300"
              >
                Email address
              </label>
              <input
                id="fp-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                required
                className="h-[54px] w-full rounded-2xl border border-white/20 bg-white/[.06] px-4 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:border-flame-500/70 focus:bg-white/[.06]"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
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
              disabled={busy}
              className="btn-primary w-full py-4 text-base"
            >
              {busy ? "Sending…" : "Send reset link"}
              {!busy && <ArrowRightIcon className="h-4 w-4" />}
            </button>
            <p className="text-center text-sm text-zinc-500">
              Remembered it?{" "}
              <Link
                href="/login"
                className="font-bold text-white underline decoration-flame-500 decoration-2 underline-offset-4 transition hover:text-flame-300"
              >
                Log in
              </Link>
            </p>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
