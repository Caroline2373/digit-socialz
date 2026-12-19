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
} from "./icons";
import { whatsappLink } from "@/lib/data";
import { LogoLockup } from "./LogoMark";
import AsyncButton from "./AsyncButton";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { useToast } from "./Toast";

/**
 * Full-screen login / register experience, in the standalone auth
 * shell (no site chrome). AuthShell is shared with the forgot /
 * reset password pages — keep its export and layout stable.
 *
 * Auth follows the active site theme: no pinned token overrides,
 * just the themed base surface with the hero-wash gradient on top
 * (both defined per-theme in globals.css). No blur, no glow.
 */

export function AuthShell({ children }: { children: React.ReactNode }) {
  // Normal document flow, NOT position:fixed. A fixed shell inside the
  // animated page wrapper got trapped in its stacking context under the
  // sticky header/bottom tabs, and logo tiles appeared to drift over the
  // form while scrolling. Auth pages render without site chrome (see
  // SiteChrome), so a plain full-height section scrolls naturally.
  return (
    <div className="relative min-h-[100dvh] w-full min-w-0 max-w-full overflow-hidden text-cream">
      {/* Sleek auth accent: one subtle orange radial glow + faint
          concentric rings, top-right only. Static, no blur. */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-44 -top-44 h-[26rem] w-[26rem] rounded-full" style={{ backgroundImage: "radial-gradient(circle, rgb(var(--c-accent) / .20) 0%, rgb(var(--c-accent) / .06) 42%, transparent 68%)" }} />
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 h-80 w-80 rounded-full border border-cream/5" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full border border-cream/5" />
      <div className="relative mx-auto flex min-h-[100dvh] w-full min-w-0 max-w-xl flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2"
            aria-label="Digit Socialz home"
          >
            <LogoLockup className="h-8 w-auto" />
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-muted transition-colors duration-150 hover:text-cream"
          >
            Back to site
          </Link>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center py-6">
          <div className="min-w-0">{children}</div>
        </div>
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pb-2 text-[11px] font-semibold text-muted">
          <span className="inline-flex items-center gap-1.5">
            <BoltIcon className="h-3.5 w-3.5 text-accent" /> Instant delivery
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LockIcon className="h-3.5 w-3.5 text-accent" /> Secure Paystack
          </span>
          <Link
            href="/contact"
            className="inline-flex min-h-11 items-center gap-1.5 transition-colors duration-150 hover:text-cream"
          >
            <HeadsetIcon className="h-3.5 w-3.5 text-accent" /> Support ticket
            any time
          </Link>
        </p>
      </div>
    </div>
  );
}

/**
 * Centered step indicator: "Step X of Y" over one segment per
 * step (filled segments are orange). Shared by signup (2 steps),
 * login, forgot and reset (1 step) so every auth screen reads
 * the same. Colour change only — no moving parts.
 */
export function AuthStepIndicator({
  step,
  total,
  label,
}: {
  step: number;
  total: number;
  label?: string;
}) {
  return (
    <div className="mt-6 text-center">
      <p className="text-[12px] font-bold uppercase tracking-[.18em] text-muted">
        Step {step} of {total}
        {label ? <span className="text-cream"> · {label}</span> : null}
      </p>
      <div
        className="mt-2.5 flex w-full gap-1.5"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={step}
        aria-label={`Step ${step} of ${total}`}
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`h-[3px] flex-1 rounded-full transition-colors duration-200 ${
              i < step ? "bg-accent" : "bg-line"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

type Field = "name" | "email" | "phone" | "password" | "pin" | "turnstile";
type FieldErrors = Partial<Record<Field, string>>;

const inputCls = (hasError: boolean) =>
  `h-[52px] w-full rounded-lg border bg-base px-4 text-base text-cream placeholder-faint outline-none transition-colors duration-150 focus:border-accent focus:shadow-ring ${
    hasError ? "border-error/60 focus:border-error" : "border-line-strong"
  }`;
const labelCls = "mb-2 block text-[13px] font-bold text-cream";
const helpCls = "mt-2 text-xs leading-relaxed text-muted";
const errorCls = "mt-2 text-[13px] font-semibold leading-relaxed text-error";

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
  "bg-line",
  "bg-error",
  "bg-pending",
  "bg-accent",
  "bg-success",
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
          theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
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
      <div className="relative flex min-h-[65px] w-full min-w-0 max-w-full items-center justify-center overflow-x-auto rounded-lg border border-line bg-base px-2 py-2">
        <div
          ref={containerRef}
          className="w-full"
          aria-labelledby="auth-turnstile-label"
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
          className="mt-2 inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-accent underline decoration-accent underline-offset-4 hover:text-cream"
        >
          Retry verification
        </button>
      )}
    </div>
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
 * Register is two steps in one card — 1: name, email, +234 phone;
 * 2: password + Turnstile when configured — no email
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
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{
    message: string;
    status?: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [step, setStep] = useState(1);
  const toast = useToast();
  const stepTouched = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Server errors must never be missed below the fold on a phone.
  useEffect(() => {
    if (formError)
      summaryRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }, [formError]);

  useEffect(() => {
    if (!isSignup || !stepTouched.current) return;
    document
      .getElementById(step === 1 ? "auth-name" : "auth-password")
      ?.focus();
  }, [step, isSignup]);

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
        "Enter a valid phone number (e.g. 0803 123 4567).";
    if (!password) errors.password = "Enter your password.";
    else if (isSignup && password.length < 8)
      errors.password = "Password must be at least 8 characters.";
    else if (password.length > 128)
      errors.password = "Password is too long (128 characters maximum).";
    if (isSignup) {
      if (!/^\d{4}$/.test(pin)) errors.pin = "Choose a 4-digit transaction PIN.";
      else if (pin !== pinConfirm) errors.pin = "PINs do not match. Enter the same 4 digits twice.";
      else if (/^(\d)\1{3}$/.test(pin) || pin === "1234" || pin === "4321")
        errors.pin = "Choose a less obvious PIN — not 1111 or 1234.";
    }
    return errors;
  }

  function validateStep1(): FieldErrors {
    const all = validate();
    const errors: FieldErrors = {};
    (["name", "email", "phone"] as Field[]).forEach((f) => {
      if (all[f]) errors[f] = all[f];
    });
    return errors;
  }

  function goToStep2() {
    const errors = validateStep1();
    setFieldErrors(errors);
    const firstInvalid = (["name", "email", "phone"] as Field[]).find(
      (f) => errors[f],
    );
    if (firstInvalid) {
      if (
        isSignup &&
        (firstInvalid === "name" ||
          firstInvalid === "email" ||
          firstInvalid === "phone")
      ) {
        stepTouched.current = true;
        setStep(1);
        window.setTimeout(
          () => document.getElementById(`auth-${firstInvalid}`)?.focus(),
          0,
        );
      } else {
        document.getElementById(`auth-${firstInvalid}`)?.focus();
      }
      return;
    }
    setFormError(null);
    stepTouched.current = true;
    setStep(2);
  }

  function goBackToStep1() {
    // Turnstile unmounts on step 1, so its token dies with it;
    // a fresh check is presented when returning to step 2.
    resetVerification();
    setFormError(null);
    stepTouched.current = true;
    setStep(1);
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
    // Step 1 submit (Continue button or Enter) only advances.
    if (isSignup && step === 1) {
      goToStep2();
      return;
    }
    setFormError(null);
    const errors = validate();
    if (verificationRequired && !turnstileToken)
      errors.turnstile = "Please complete the security check, then try again.";
    setFieldErrors(errors);
    const firstInvalid = (
      ["name", "email", "phone", "password", "pin"] as Field[]
    ).find((f) => errors[f]);
    if (firstInvalid) {
      if (
        isSignup &&
        (firstInvalid === "name" ||
          firstInvalid === "email" ||
          firstInvalid === "phone")
      ) {
        stepTouched.current = true;
        setStep(1);
        window.setTimeout(
          () => document.getElementById(`auth-${firstInvalid}`)?.focus(),
          0,
        );
      } else {
        document.getElementById(`auth-${firstInvalid}`)?.focus();
      }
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
      const res = await fetchWithTimeout(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isSignup
            ? {
                name: name.trim(),
                phone: phone.trim(),
                pin,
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
        toast.error(message);
        const field = data?.field as Field | "form" | undefined;
        if (field && field !== "form") {
          setFieldErrors({ [field]: message });
          if (
            isSignup &&
            (field === "name" || field === "email" || field === "phone")
          ) {
            stepTouched.current = true;
            setStep(1);
          }
        }
        resetVerification();
        setBusy(false);
        return;
      }
      // Signed in (signup auto-logs-in). Keep the button in its busy
      // state until navigation completes so it cannot double-submit.
      toast.success(
        isSignup ? "Account created — welcome to Digit Socialz." : "Welcome back.",
      );
      router.push(next);
      router.refresh();
    } catch {
      const message =
        "Network error. Please check your connection and try again.";
      setFormError({ message });
      toast.error(message);
      resetVerification();
      setBusy(false);
    }
  }

  const describedBy = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;

  return (
    <AuthShell>
      {/* Centered card. On phones it bleeds to the shell edges
 (-mx-5 cancels the shell padding) so the content column
 stays ≥320px at a 360px viewport — wide enough for the
 Turnstile widget's 300px minimum without clipping. */}
      <div className="-mx-4 border-y border-line bg-surface px-4 py-7 shadow-pop sm:mx-0 sm:rounded-[20px] sm:border sm:p-8">
        <p className="text-[11px] font-extrabold uppercase tracking-[.22em] text-accent">
          {isSignup ? "Create account" : "Log in"}
        </p>
        <h1 className="mt-2.5 font-display text-[26px] font-extrabold leading-[1.12] tracking-tight text-cream sm:text-[30px]">
          {isSignup ? (
            <>
              Create your <span className="text-accent">account.</span>
            </>
          ) : (
            <>
              Welcome <span className="text-accent">back.</span>
            </>
          )}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {isSignup
            ? "Set up once for instant delivery, your order history and help whenever you need it. No email confirmation step — you are in straight away."
            : "Pick up where you left off: browse the shop, check out securely and re-open your delivered logins."}
        </p>

        {isSignup && (
          <AuthStepIndicator
            step={step}
            total={2}
            label={step === 1 ? "Your details" : "Password & security"}
          />
        )}

        {notice && (
          <p
            role="status"
            className="mt-5 flex items-start gap-2 rounded-[14px] border border-accent/30 bg-accent/10 px-4 py-3 text-sm font-semibold text-cream"
          >
            <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />{" "}
            {notice}
          </p>
        )}
        {demo && (
          <p className="mt-5 rounded-[14px] border border-line bg-raised px-4 py-3 text-sm text-muted">
            Demo mode: accounts are stored in memory only and reset when the
            server restarts.
          </p>
        )}
        {verificationUnavailable && (
          <p
            role="alert"
            className="mt-5 rounded-[14px] border border-error/30 bg-error/10 px-4 py-3 text-sm font-semibold leading-relaxed text-error"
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
          {isSignup && step === 1 && (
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

          {(!isSignup || step === 1) && (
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
          )}

          {isSignup && step === 1 && (
            <div>
              <label htmlFor="auth-phone" className={labelCls}>
                Phone / WhatsApp number
              </label>
              <div
                className={`flex overflow-hidden rounded-lg border bg-base transition-colors duration-150 focus-within:shadow-ring ${
                  fieldErrors.phone
                    ? "border-error/60 focus-within:border-error"
                    : "border-line-strong focus-within:border-accent"
                }`}
              >
                <span className="grid shrink-0 place-items-center border-r border-line bg-raised px-4 text-[15px] font-bold text-cream/85">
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
                  className="h-[52px] min-w-0 flex-1 bg-transparent px-4 text-base text-cream placeholder-faint outline-none"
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

          {(!isSignup || step === 2) && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label
                htmlFor="auth-password"
                className="text-[13px] font-bold text-cream"
              >
                Password
              </label>
              {!isSignup && (
                <Link
                  href={`/forgot-password?next=${encodeURIComponent(next)}`}
                  className="inline-flex min-h-11 items-center text-[13px] font-bold text-muted underline decoration-faint underline-offset-4 hover:text-accent"
                >
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password"
                className={`${inputCls(Boolean(fieldErrors.password))} pr-28`}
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
                className="absolute inset-y-0 right-2 my-auto flex h-11 min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[11px] font-extrabold tracking-wider text-muted transition-colors duration-150 hover:border-accent/60 hover:text-accent"
              >
                {showPassword ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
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
                      className={`h-1.5 flex-1 rounded-full ${
                        segment <= strength.score
                          ? STRENGTH_BAR_CLS[strength.score]
                          : "bg-line"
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
                    <span className="font-bold text-cream">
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
          )}

          {isSignup && step === 2 && (
            <div>
              <p className="text-[13px] font-bold text-cream">Transaction PIN</p>
              <p className={helpCls}>Choose a 4-digit PIN. You will enter it every time you pay for anything. Never share it.</p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <input id="auth-pin" aria-label="4-digit transaction PIN" type="password" inputMode="numeric"
                  autoComplete="off" placeholder="4-digit PIN" value={pin}
                  className={`${inputCls(Boolean(fieldErrors.pin))} text-center text-lg tracking-[0.4em]`}
                  onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 4)); clearFieldError("pin"); }} />
                <input aria-label="Confirm transaction PIN" type="password" inputMode="numeric"
                  autoComplete="off" placeholder="Confirm PIN" value={pinConfirm}
                  className={`${inputCls(Boolean(fieldErrors.pin))} text-center text-lg tracking-[0.4em]`}
                  onChange={(e) => { setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 4)); clearFieldError("pin"); }} />
              </div>
              {fieldErrors.pin && <p id="auth-pin-error" className={errorCls}>{fieldErrors.pin}</p>}
            </div>
          )}

          {verificationRequired && step === 2 && (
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
                className="rounded-[14px] border border-error/30 bg-error/10 px-4 py-3 text-sm font-semibold leading-relaxed text-error"
              >
                {summary}
                {isSignup && formError?.status === 409 && (
                  <>
                    {" "}
                    <Link
                      href={`/login?next=${encodeURIComponent(next)}`}
                      className="font-bold text-cream underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
                    >
                      Log in instead
                    </Link>
                  </>
                )}
              </p>
            </div>
          )}

          <div>
            {isSignup && step === 1 ? (
              <button
                type="submit"
                disabled={verificationUnavailable}
                className="btn-primary min-h-[56px] w-full rounded-full py-4 text-base"
              >
                Continue
                <ArrowRightIcon className="h-5 w-5" />
              </button>
            ) : (
              <>
                {isSignup && step === 2 && (
                  <button
                    type="button"
                    onClick={goBackToStep1}
                    disabled={busy}
                    className="mb-3 inline-flex min-h-11 items-center text-sm font-bold text-muted underline decoration-faint underline-offset-4 hover:text-cream"
                  >
                    ← Back to your details
                  </button>
                )}
                <AsyncButton
                  type="submit"
                  busy={busy}
                  busyLabel={
                    isSignup ? "Creating your account…" : "Logging you in…"
                  }
                  disabled={
                    verificationUnavailable ||
                    (verificationRequired && !turnstileToken)
                  }
                  className="btn-primary min-h-[56px] w-full rounded-full py-4 text-base"
                >
                  Continue
                  <ArrowRightIcon className="h-5 w-5" />
                </AsyncButton>
              </>
            )}
            {verificationRequired && step === 2 && !turnstileToken && !busy && (
              <p
                className="mt-2 text-center text-xs font-semibold text-muted"
                aria-live="polite"
              >
                Complete the security check above to continue.
              </p>
            )}
          </div>

          {isSignup && step === 2 && (
            <p className="text-center text-xs leading-relaxed text-muted">
              By creating an account you agree to our{" "}
              <Link
                href="/terms"
                className="font-bold text-cream/85 underline decoration-faint underline-offset-4 hover:text-accent"
              >
                Terms
              </Link>{" "}
              and{" "}
              <Link
                href="/privacy"
                className="font-bold text-cream/85 underline decoration-faint underline-offset-4 hover:text-accent"
              >
                Privacy Policy
              </Link>
              .
            </p>
          )}
        </form>

        <p className="mt-6 border-t border-line pt-5 text-center text-[15px] text-muted">
          {isSignup ? (
            <>
              Already have an account?{" "}
              <Link
                href={`/login?next=${encodeURIComponent(next)}`}
                className="inline-flex min-h-11 items-center font-bold text-cream underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
              >
                Log in
              </Link>
            </>
          ) : (
            <>
              Don&apos;t have an account?{" "}
              <Link
                href={`/signup?next=${encodeURIComponent(next)}`}
                className="inline-flex min-h-11 items-center font-bold text-cream underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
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
