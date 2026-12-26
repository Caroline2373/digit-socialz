"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import TurnstileWidget from "./TurnstileWidget";
import { TELEGRAM_SUPPORT_DISPLAY, telegramSupportLink } from "@/lib/data";

const labelCls = "mb-1.5 block text-sm font-bold text-cream";

/**
 * Customer support ticket form (/contact). Creates a ticket, the
 * confirmation email carries the signed thread link. Telegram
 * remains the backup channel.
 */
export default function SupportContactForm({
  turnstileSiteKey,
  initialName = "",
  initialEmail = "",
  initialPhone = "",
}: {
  turnstileSiteKey: string;
  initialName?: string;
  initialEmail?: string;
  initialPhone?: string;
}) {
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState(initialPhone);
  const [orderRef, setOrderRef] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneRef, setDoneRef] = useState("");
  const [donePath, setDonePath] = useState("");

  // Prefill the order reference when arriving from an order page.
  useEffect(() => {
    const order = new URLSearchParams(window.location.search).get("order");
    if (order) setOrderRef(order.slice(0, 80));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (turnstileSiteKey && !token) {
      setError("Please complete the security check first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          orderRef,
          subject,
          message,
          turnstileToken: token,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send your ticket.");
      setDoneRef(data.ref);
      setDonePath(typeof data.ticketPath === "string" ? data.ticketPath : "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your ticket.");
      // Turnstile tokens are single-use: reset after any failure.
      setToken(null);
      setWidgetKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  }

  if (doneRef)
    return (
      <div className="card p-5" role="status">
        <p className="text-base font-extrabold text-success">
          Ticket received — {doneRef}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Our support team replies on this ticket — follow the conversation and reply any time with the button below. We also emailed you the same private link.
          Check your inbox (and spam folder) too. Telegram{" "}
          {TELEGRAM_SUPPORT_DISPLAY} is there as a backup.
        </p>
        <Link href={donePath || `/account/support/${doneRef}`} className="btn-primary mt-4 inline-flex min-h-12 px-6 py-3">
          View my ticket
        </Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="card space-y-4 p-5" noValidate={false}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="support-name">Your name</label>
          <input
            id="support-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            required
            maxLength={80}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="support-email">Email</label>
          <input
            id="support-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            inputMode="email"
            required
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="support-phone">
            Phone / WhatsApp <span className="font-semibold text-muted">(optional)</span>
          </label>
          <input
            id="support-phone"
            className="input"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            inputMode="tel"
            maxLength={24}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="support-order">
            Order / service reference <span className="font-semibold text-muted">(optional)</span>
          </label>
          <input
            id="support-order"
            className="input"
            value={orderRef}
            onChange={(e) => setOrderRef(e.target.value)}
            placeholder="e.g. ORD-XXXXXXXXXX"
            maxLength={80}
          />
        </div>
      </div>
      <div>
        <p className={labelCls}>What is it about? Tap one:</p>
        <div className="flex flex-wrap gap-2">
          {["Data / airtime not delivered", "Order / delivery problem", "Wallet / payment problem", "Account stopped working", "Other"].map((topic) => (
            <button key={topic} type="button" onClick={() => setSubject(topic)}
              aria-pressed={subject === topic}
              className={`min-h-11 rounded-full border px-3.5 py-2 text-xs font-bold transition duration-150 ${subject === topic ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-cream hover:border-accent/60"}`}>
              {topic}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className={labelCls} htmlFor="support-subject">Subject</label>
        <input
          id="support-subject"
          className="input"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="e.g. Data not delivered"
          required
          maxLength={140}
        />
      </div>
      <div>
        <label className={labelCls} htmlFor="support-message">How can we help?</label>
        <textarea
          id="support-message"
          className="input min-h-32"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Tell us what happened, with the order ID or phone number if you have it."
          required
          minLength={10}
          maxLength={4000}
        />
      </div>
      {turnstileSiteKey && (
        <TurnstileWidget
          key={widgetKey}
          siteKey={turnstileSiteKey}
          action="support-ticket"
          onToken={setToken}
        />
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}{" "}
          <a
            href={telegramSupportLink("Hi Digit Socialz! I need support.")}
            target="_blank"
            rel="noreferrer"
            className="font-bold underline"
          >
            Use Telegram instead
          </a>
        </p>
      )}
      <button type="submit" className="btn-primary min-h-12 w-full px-6 py-3 sm:w-auto" disabled={busy}>
        {busy ? "Sending…" : "Send support ticket"}
      </button>
    </form>
  );
}
