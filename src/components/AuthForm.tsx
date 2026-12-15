"use client";

import Link from "next/link";
import { useState } from "react";

/**
 * Login / signup form. Posts to /api/auth/login|signup (session is set
 * as httpOnly cookies by the server — nothing sensitive is stored in
 * the browser by this component), then does a full navigation to
 * `next` so the header and server components render logged-in.
 */
export default function AuthForm({
  mode,
  next,
  demo,
}: {
  mode: "login" | "signup";
  next: string;
  demo: boolean;
}) {
  const isSignup = mode === "signup";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (isSignup && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isSignup && name.trim() ? { name: name.trim() } : {}),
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

  const otherHref = `${isSignup ? "/login" : "/signup"}?next=${encodeURIComponent(next)}`;

  return (
    <div className="card p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
        {isSignup ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-1 text-sm text-zinc-500">
        {isSignup
          ? "See your orders and delivered accounts anytime, in one place."
          : "Log in to see your orders and delivered accounts."}
      </p>

      {demo && (
        <p className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
          Demo mode: accounts are stored in memory only and reset when the
          server restarts.
        </p>
      )}

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        {isSignup && (
          <div>
            <label htmlFor="auth-name" className="mb-1 block text-sm font-medium text-zinc-700">
              Name <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <input
              id="auth-name"
              className="input"
              type="text"
              autoComplete="name"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
            />
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className="mb-1 block text-sm font-medium text-zinc-700">
            Email
          </label>
          <input
            id="auth-email"
            className="input"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="mb-1 block text-sm font-medium text-zinc-700">
            Password
          </label>
          <input
            id="auth-password"
            className="input"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            placeholder={isSignup ? "At least 8 characters" : "Your password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {info}
          </p>
        )}

        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? "Please wait..." : isSignup ? "Create account" : "Log in"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-zinc-500">
        {isSignup ? "Already have an account? " : "New to Digit Socialz? "}
        <Link href={otherHref} className="font-medium text-zinc-900 underline underline-offset-2">
          {isSignup ? "Log in" : "Create an account"}
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-zinc-500">
        No account needed to buy — guest checkout is still available.
      </p>
    </div>
  );
}
