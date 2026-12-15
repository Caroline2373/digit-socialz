"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRightIcon,
  BoltIcon,
  EyeIcon,
  HeadsetIcon,
  LockIcon,
  ShieldIcon,
} from "./icons";
import { whatsappLink } from "@/lib/data";

/**
 * Full-screen login / register experience, in the standalone auth
 * shell (no site chrome). AuthShell is shared with the forgot /
 * reset password pages — keep its export and layout stable.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  // Normal document flow, NOT position:fixed. A fixed shell inside the
  // animated page wrapper got trapped in its stacking context under the
  // sticky header/bottom tabs, and logo tiles appeared to drift over the
  // form while scrolling. Auth pages render without site chrome (see
  // SiteChrome), so a plain full-height section scrolls naturally.
  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-clip bg-ink">
      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-xl flex-col px-5 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2"
            aria-label="Digit Socialz home"
          >
            <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-flame-600 text-[15px] font-black text-white">
              D
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-white">
              Digit<span className="text-flame-400">Socialz</span>
            </span>
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-zinc-400 transition duration-300 hover:text-white"
          >
            Back to site
          </Link>
        </div>
        <div className="flex flex-1 flex-col justify-center py-6">
          {children}
        </div>
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pb-2 text-[11px] font-semibold text-zinc-500">
          <span className="inline-flex items-center gap-1.5">
            <LockIcon className="h-3.5 w-3.5 text-flame-400" /> Secure Paystack
            payment
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BoltIcon className="h-3.5 w-3.5 text-flame-400" /> Automatic
            delivery
          </span>
          <a
            href={whatsappLink("Hi Digit Socialz! I need support.")}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 transition hover:text-zinc-300"
          >
            <HeadsetIcon className="h-3.5 w-3.5 text-flame-400" /> WhatsApp
            support
          </a>
          <span className="inline-flex items-center gap-1.5">
            <ShieldIcon className="h-3.5 w-3.5 text-flame-400" /> Warranty
            included
          </span>
        </p>
      </div>
    </div>
  );
}

type Field = "name" | "email" | "phone" | "password" | "turnstile";
type FieldErrors = Partial<Record<Field, string>>;

const inputCls = (hasError: boolean) =>
  `h-[54px] w-full rounded-2xl border bg-white/[.06] px-4 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:bg-white/[.06] ${
    hasError
      ? "border-red-400/70 focus:border-red-400"
      : "border-white/20 focus:border-flame-500/70"
  }`;
const labelCls = "mb-2 block text-[13px] font-bold text-zinc-300";
const helpCls = "mt-2 text-xs leading-relaxed text-zinc-400";
const errorCls = "mt-2 text-[13px] font-semibold leading-relaxed text-red-300";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(\+?234|0)?\d{10}$/;

/* ============================================================
 * Password strength (signup only). Score 0–4 from length and
 * character variety; the label + next-step hint are always shown
 * as text, never colour alone.
 * ============================================================ */
function passwordStrength(password: string): {
  score: number;
  label: string;
  hint: string;
} {
  if (!password)
    return {
      score: 0,
      label: "",
      hint: "Use at least 8 characters. This protects your purchases and delivered accounts.",
    };
  if (password.length < 8)
    return {
      score: 0,
      label: "Too short",
      hint: `Add ${8 - password.length} more character${8 - password.length === 1 ? "" : "s"} (8 minimum).`,
    };
  let score = 1;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  score = Math.min(score, 4);
  const labels = ["", "Weak", "Fair", "Good", "Strong"];
  const hints = [
    "",
    "Longer is stronger — aim for 12+ characters with a mix of letters and numbers.",
    "Good start. Add length, a capital letter, a number or a symbol to strengthen it.",
    "That works. A symbol or a few more characters would make it even stronger.",
    "Excellent — that password is hard to guess.",
  ];
  return { score, label: labels[score], hint: hints[score] };
}

const STRENGTH_BAR_CLS = [
  "bg-white/[.08]",
  "bg-red-400",
  "bg-amber-400",
  "bg-flame-400",
  "bg-emerald-400",
];

/* ============================================================
 * Cloudflare Turnstile widget (signup only, when a site key is
 * configured). Explicit render so we control lifecycle: token
 * state lives in the parent, and the parent remounts this
 * component (via `key`) to reset after any failed submit —
 * tokens are single-use, so a spent/expired one must never be
 * resubmitted.
 * ============================================================ */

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

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("no window"));
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;
  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Allow a later retry to re-add the script (e.g. connection back).
      turnstileScriptPromise = null;
      script.remove();
      reject(new Error("turnstile script failed to load"));
    };
    document.head.appendChild(script);
  });
  return turnstileScriptPromise;
}

function TurnstileWidget({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [message, setMessage] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let widgetId: string | undefined;
    setStatus("loading");
    setMessage("");
    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        containerRef.current.innerHTML = "";
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "dark",
          action: "signup",
          // Flexible fills the card width (min 300px — the card's
          // mobile full-bleed layout guarantees ≥300px of content
          // width at a 360px viewport).
          size: "flexible",
          callback: (token: string) => {
            setMessage("");
            onTokenRef.current(token);
          },
          "expired-callback": () => {
            onTokenRef.current(null);
            setMessage(
              "Verification expired — please complete the check again.",
            );
          },
          "timeout-callback": () => {
            onTokenRef.current(null);
            setMessage(
              "Verification timed out — please complete the check again.",
            );
          },
          "error-callback": () => {
            onTokenRef.current(null);
            setMessage(
              "Verification could not be completed. Please try the check again.",
            );
          },
        });
        if (!cancelled) setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        onTokenRef.current(null);
        setStatus("error");
        setMessage(
          "The verification check could not load. Check your connection (or disable any blocker for this site), then retry.",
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
  }, [siteKey, retryCount]);

  return (
    <div>
      <p className={labelCls} id="auth-turnstile-label">
        Security check
      </p>
      {/* Reserve the widget height up front so the form does not jump. */}
      <div className="relative flex min-h-[65px] w-full items-center justify-center overflow-x-auto rounded-2xl border border-white/[.08] bg-white/[.03] px-2 py-2">
        <div
          ref={containerRef}
          className="w-full"
          aria-labelledby="auth-turnstile-label"
        />
        {status === "loading" && (
          <p
            className="absolute inset-0 grid place-items-center text-sm font-semibold text-zinc-400"
            role="status"
          >
            Loading verification…
          </p>
        )}
      </div>
      {message && (
        <p className={errorCls} role="alert">
          {message}
        </p>
      )}
      {status === "error" && (
        <button
          type="button"
          onClick={() => {
            onTokenRef.current(null);
            setRetryCount((c) => c + 1);
          }}
          className="mt-2 inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-flame-300 underline decoration-flame-500/60 underline-offset-4 transition hover:text-flame-200"
        >
          Retry verification
        </button>
      )}
    </div>
  );
}

function Spinner() {
  return (
    <svg
      className="h-5 w-5 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
        className="opacity-25"
      />
      <path
        d="M22 12a10 10 0 0 0-10-10v3a7 7 0 0 1 7 7h3z"
        fill="currentColor"
      />
    </svg>
  );
}

function EyeOffIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 3l18 18" />
      <path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6.5 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3.3 3.9M6.6 6.9A16.9 16.9 0 0 0 2.5 12S5.5 18 12 18a9.7 9.7 0 0 0 3-.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

/**
 * Login / register card.
 * Register is a single clean card (name, email, +234 phone,
 * password, Turnstile when configured) — no steps, no email
 * confirmation: the server creates the account already confirmed
 * and logs the customer straight in. Posts to
 * /api/auth/login|signup — session cookies are httpOnly and set by
 * the server — then navigates to `next` with a router refresh so
 * header/account state is fresh.
 */
export default function AuthForm({
  mode,
  next,
  demo,
  notice,
  turnstileSiteKey,
}: {
  mode: "login" | "signup";
  next: string;
  demo: boolean;
  notice?: string;
  /** Public Turnstile site key (signup only). Falls back to the
   * build-time NEXT_PUBLIC_ var when the page does not pass one. */
  turnstileSiteKey?: string;
}) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const siteKey =
    turnstileSiteKey?.trim() ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    "";
  const verificationRequired = isSignup && Boolean(siteKey);
  // Production signup fails closed server-side without Turnstile;
  // mirror that here instead of letting the customer fill the form
  // only to be rejected. (Demo mode without keys still works.)
  const verificationUnavailable = isSignup && !demo && !siteKey;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{
    message: string;
    status?: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Server errors must never be missed below the fold on a phone.
  useEffect(() => {
    if (formError)
      summaryRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }, [formError]);

  const strength = passwordStrength(password);
  const hasFieldErrors = Object.values(fieldErrors).some(Boolean);
  const summary =
    formError?.message ??
    (hasFieldErrors ? "Please fix the highlighted fields and try again." : "");

  function clearFieldError(field: Field) {
    setFieldErrors((prev) =>
      prev[field] ? { ...prev, [field]: undefined } : prev,
    );
  }

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (isSignup && !name.trim()) errors.name = "Enter your full name.";
    if (!EMAIL_RE.test(email.trim()))
      errors.email = "Enter a valid email address.";
    if (isSignup && !PHONE_RE.test(phone.replace(/[\s()-]/g, "")))
      errors.phone =
        "Enter a valid Nigerian phone number (e.g. 0803 123 4567).";
    if (!password) errors.password = "Enter your password.";
    else if (isSignup && password.length < 8)
      errors.password = "Password must be at least 8 characters.";
    else if (password.length > 128)
      errors.password = "Password is too long (128 characters maximum).";
    return errors;
  }

  function resetVerification() {
    // Tokens are single-use: after any failed submit the old token
    // may already be spent, so always present a fresh check.
    setTurnstileToken(null);
    if (verificationRequired) setWidgetKey((k) => k + 1);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || verificationUnavailable) return;
    setFormError(null);
    const errors = validate();
    if (verificationRequired && !turnstileToken)
      errors.turnstile = "Please complete the security check, then try again.";
    setFieldErrors(errors);
    const firstInvalid = (
      ["name", "email", "phone", "password"] as Field[]
    ).find((f) => errors[f]);
    if (firstInvalid) {
      document.getElementById(`auth-${firstInvalid}`)?.focus();
      return;
    }
    if (errors.turnstile) {
      document
        .getElementById("auth-turnstile-label")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isSignup
            ? {
                name: name.trim(),
                phone: phone.trim(),
                ...(turnstileToken ? { turnstileToken } : {}),
              }
            : {}),
          email: email.trim(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message =
          data?.error || "Something went wrong. Please try again.";
        setFormError({ message, status: res.status });
        const field = data?.field as Field | "form" | undefined;
        if (field && field !== "form") setFieldErrors({ [field]: message });
        resetVerification();
        setBusy(false);
        return;
      }
      // Signed in (signup auto-logs-in). Keep the button in its busy
      // state until navigation completes so it cannot double-submit.
      router.push(next);
      router.refresh();
    } catch {
      setFormError({
        message: "Network error. Please check your connection and try again.",
      });
      resetVerification();
      setBusy(false);
    }
  }

  const describedBy = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;

  const submitDisabled =
    busy ||
    verificationUnavailable ||
    (verificationRequired && !turnstileToken);

  return (
    <AuthShell>
      {/* Centered card. On phones it bleeds to the shell edges
 (-mx-5 cancels the shell padding) so the content column
 stays ≥320px at a 360px viewport — wide enough for the
 Turnstile widget's 300px minimum without clipping. */}
      <div className="animate-fade -mx-5 border-y border-white/10 bg-panel px-5 py-6 sm:mx-0 sm:rounded-2xl sm:border sm:p-8">
        <p className="text-[11px] font-black uppercase tracking-[.22em] text-flame-400">
          {isSignup ? "Create account" : "Log in"}
        </p>
        <h1 className="mt-3 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-[40px]">
          {isSignup ? (
            <>
              Create your <span className="text-flame-400">account.</span>
            </>
          ) : (
            <>
              Welcome <span className="text-flame-400">back.</span>
            </>
          )}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">
          {isSignup
            ? "One account for instant delivery, order history and warranty support. No email confirmation — you are in straight away."
            : "Log in to browse products, check out securely and re-open your delivered logins."}
        </p>

        {notice && (
          <p
            role="status"
            className="mt-5 flex items-start gap-2 rounded-2xl bg-flame-500/10 px-4 py-3 text-sm font-semibold text-flame-200 border border-flame-500/25"
          >
            <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />{" "}
            {notice}
          </p>
        )}
        {demo && (
          <p className="mt-5 rounded-2xl border border-white/[.08] bg-white/[.03] px-4 py-3 text-sm text-zinc-400">
            Demo mode: accounts are stored in memory only and reset when the
            server restarts.
          </p>
        )}
        {verificationUnavailable && (
          <p
            role="alert"
            className="mt-5 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold leading-relaxed text-red-300"
          >
            Account sign-up is temporarily unavailable. Please try again later
            or message support on WhatsApp.
          </p>
        )}

        <form
          onSubmit={onSubmit}
          className="mt-7 space-y-5"
          noValidate
          aria-busy={busy}
        >
          {isSignup && (
            <div>
              <label htmlFor="auth-name" className={labelCls}>
                Full name
              </label>
              <input
                id="auth-name"
                className={inputCls(Boolean(fieldErrors.name))}
                type="text"
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="next"
                placeholder="e.g. Adaeze Okafor"
                value={name}
                maxLength={80}
                required
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={describedBy(
                  fieldErrors.name && "auth-name-error",
                )}
                onChange={(e) => {
                  setName(e.target.value);
                  clearFieldError("name");
                }}
              />
              {fieldErrors.name && (
                <p id="auth-name-error" className={errorCls}>
                  {fieldErrors.name}
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className={labelCls}>
              Email address
            </label>
            <input
              id="auth-email"
              className={inputCls(Boolean(fieldErrors.email))}
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="you@example.com"
              value={email}
              required
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={describedBy(
                isSignup && "auth-email-help",
                fieldErrors.email && "auth-email-error",
              )}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError("email");
              }}
            />
            {isSignup && (
              <p id="auth-email-help" className={helpCls}>
                Your delivered accounts are sent to this email.
              </p>
            )}
            {fieldErrors.email && (
              <p id="auth-email-error" className={errorCls}>
                {fieldErrors.email}
              </p>
            )}
          </div>

          {isSignup && (
            <div>
              <label htmlFor="auth-phone" className={labelCls}>
                Phone / WhatsApp number
              </label>
              <div
                className={`flex overflow-hidden rounded-2xl border bg-white/[.06] transition duration-300 ${
                  fieldErrors.phone
                    ? "border-red-400/70 focus-within:border-red-400"
                    : "border-white/20 focus-within:border-flame-500/70"
                }`}
              >
                <span className="grid shrink-0 place-items-center border-r border-white/[.08] bg-white/[.03] px-4 text-[15px] font-bold text-zinc-300">
                  +234
                </span>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  enterKeyHint="next"
                  placeholder="803 123 4567"
                  value={phone}
                  required
                  className="h-[54px] min-w-0 flex-1 bg-transparent px-4 text-base text-white placeholder-zinc-400 outline-none"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={describedBy(
                    "auth-phone-help",
                    fieldErrors.phone && "auth-phone-error",
                  )}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearFieldError("phone");
                  }}
                />
              </div>
              <p id="auth-phone-help" className={helpCls}>
                For support and order updates on WhatsApp.
              </p>
              {fieldErrors.phone && (
                <p id="auth-phone-error" className={errorCls}>
                  {fieldErrors.phone}
                </p>
              )}
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label
                htmlFor="auth-password"
                className="text-[13px] font-bold text-zinc-300"
              >
                Password
              </label>
              {!isSignup && (
                <Link
                  href="/forgot-password"
                  className="inline-flex min-h-11 items-center text-[13px] font-bold text-zinc-400 underline decoration-zinc-600 underline-offset-4 transition hover:text-flame-300"
                >
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password"
                className={`${inputCls(Boolean(fieldErrors.password))} pr-24`}
                type={showPassword ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                enterKeyHint="go"
                placeholder={
                  isSignup ? "At least 8 characters" : "Your password"
                }
                value={password}
                required
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={describedBy(
                  isSignup && "auth-password-help",
                  fieldErrors.password && "auth-password-error",
                )}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError("password");
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-1 my-auto flex h-11 min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-black tracking-wider text-zinc-400 transition hover:text-flame-300"
              >
                {showPassword ? (
                  <EyeOffIcon className="h-5 w-5" />
                ) : (
                  <EyeIcon className="h-5 w-5" />
                )}
                {showPassword ? "HIDE" : "SHOW"}
              </button>
            </div>
            {isSignup && (
              <div className="mt-3">
                <div
                  className="flex gap-1.5"
                  role="meter"
                  aria-label="Password strength"
                  aria-valuemin={0}
                  aria-valuemax={4}
                  aria-valuenow={strength.score}
                  aria-valuetext={strength.label || "Not entered yet"}
                >
                  {[1, 2, 3, 4].map((segment) => (
                    <span
                      key={segment}
                      aria-hidden="true"
                      className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                        segment <= strength.score
                          ? STRENGTH_BAR_CLS[strength.score]
                          : "bg-white/[.08]"
                      }`}
                    />
                  ))}
                </div>
                <p
                  id="auth-password-help"
                  className={helpCls}
                  aria-live="polite"
                >
                  {strength.label && (
                    <span className="font-bold text-zinc-200">
                      Password strength: {strength.label}.{" "}
                    </span>
                  )}
                  {strength.hint}
                </p>
              </div>
            )}
            {fieldErrors.password && (
              <p id="auth-password-error" className={errorCls}>
                {fieldErrors.password}
              </p>
            )}
          </div>

          {verificationRequired && (
            <div>
              <TurnstileWidget
                key={widgetKey}
                siteKey={siteKey}
                onToken={(token) => {
                  setTurnstileToken(token);
                  if (token) clearFieldError("turnstile");
                }}
              />
              {fieldErrors.turnstile && (
                <p id="auth-turnstile-error" className={errorCls}>
                  {fieldErrors.turnstile}
                </p>
              )}
            </div>
          )}

          {summary && (
            <div ref={summaryRef}>
              <p
                role="alert"
                className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold leading-relaxed text-red-300"
              >
                {summary}
                {isSignup && formError?.status === 409 && (
                  <>
                    {" "}
                    <Link
                      href={`/login?next=${encodeURIComponent(next)}`}
                      className="font-bold text-white underline decoration-flame-500 decoration-2 underline-offset-4 transition hover:text-flame-300"
                    >
                      Log in instead
                    </Link>
                  </>
                )}
              </p>
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={submitDisabled}
              aria-busy={busy}
              className="btn-primary min-h-[54px] w-full py-4 text-base"
            >
              {busy ? (
                <>
                  <Spinner />
                  {isSignup ? "Creating your account…" : "Logging you in…"}
                </>
              ) : (
                <>
                  {isSignup ? "Create account" : "Log in"}
                  <ArrowRightIcon className="h-4 w-4" />
                </>
              )}
            </button>
            {verificationRequired && !turnstileToken && !busy && (
              <p
                className="mt-2 text-center text-xs font-semibold text-zinc-400"
                aria-live="polite"
              >
                Complete the security check above to continue.
              </p>
            )}
          </div>

          {isSignup && (
            <p className="text-center text-xs leading-relaxed text-zinc-500">
              By creating an account you agree to our{" "}
              <Link
                href="/terms"
                className="font-bold text-zinc-300 underline decoration-zinc-600 underline-offset-4 transition hover:text-flame-300"
              >
                Terms
              </Link>{" "}
              and{" "}
              <Link
                href="/privacy"
                className="font-bold text-zinc-300 underline decoration-zinc-600 underline-offset-4 transition hover:text-flame-300"
              >
                Privacy Policy
              </Link>
              .
            </p>
          )}
        </form>

        <p className="mt-6 border-t border-white/[.07] pt-5 text-center text-[15px] text-zinc-400">
          {isSignup ? (
            <>
              Already have an account?{" "}
              <Link
                href={`/login?next=${encodeURIComponent(next)}`}
                className="inline-flex min-h-11 items-center font-bold text-white underline decoration-flame-500 decoration-2 underline-offset-4 transition hover:text-flame-300"
              >
                Log in
              </Link>
            </>
          ) : (
            <>
              Don&apos;t have an account?{" "}
              <Link
                href={`/signup?next=${encodeURIComponent(next)}`}
                className="inline-flex min-h-11 items-center font-bold text-white underline decoration-flame-500 decoration-2 underline-offset-4 transition hover:text-flame-300"
              >
                Sign up free
              </Link>
            </>
          )}
        </p>
      </div>
    </AuthShell>
  );
}
