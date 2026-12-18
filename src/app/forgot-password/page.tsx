"use client";
import { useState } from "react";
import Link from "next/link";
import { AuthShell, AuthStepIndicator } from "@/components/AuthForm";
import AsyncButton from "@/components/AsyncButton";
import { useToast } from "@/components/Toast";
import { ArrowRightIcon, MailIcon } from "@/components/icons";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function ForgotPasswordInner() {
  const nextParam = useSearchParams().get("next") || "";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "";
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  const toast = useToast();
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
      toast.success("If that email has an account, a reset link is on its way.");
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
          Forgot password
        </p>
        <h1 className="mt-2.5 text-[28px] font-extrabold leading-[1.12] tracking-tight text-cream sm:text-[32px]">
          Reset your <span className="text-accent">password.</span>
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          Enter your account email and we will send you a secure link to set a
          new password.
        </p>
        <AuthStepIndicator step={1} total={1} label="Forgot password" />

        {sent ? (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-6 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-lg border border-success/30 bg-success/10 text-success">
              <MailIcon className="h-6 w-6" />
            </span>
            <p className="mt-4 text-lg font-extrabold text-cream">
              Check your inbox
            </p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
              {demo
                ? "Demo mode has no mailer, so no email was sent. On the live site a reset link would arrive at your account email."
                : `If an account exists for ${email.trim()}, a password reset link is on its way. Check your spam folder too — the link expires, so use it soon.`}
            </p>
            <Link href={loginHref} className="btn-primary mt-6 px-6 py-3">
              Back to log in <ArrowRightIcon className="h-4 w-4" />
            </Link>
            <p className="mt-4 text-sm text-muted">
              Still stuck?{" "}
              <a
                href={whatsappLink(
                  "Hi Digit Socialz! I can't reset my password.",
                )}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-accent hover:text-accent"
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
                className="mb-2 block text-[13px] font-bold text-cream"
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
                className="h-[52px] w-full rounded-lg border border-line-strong bg-raised px-4 text-base text-cream placeholder-faint outline-none transition-colors duration-150 focus:border-accent focus:shadow-ring"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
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
              busyLabel="Sending…"
              className="btn-primary w-full py-4 text-base"
            >
              Send reset link
              <ArrowRightIcon className="h-4 w-4" />
            </AsyncButton>
            <p className="text-center text-sm text-muted">
              Remembered it?{" "}
              <Link
                href={loginHref}
                className="font-bold text-cream underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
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

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordInner />
    </Suspense>
  );
}
