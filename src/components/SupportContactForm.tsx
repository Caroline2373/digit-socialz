"use client";

import { useState } from "react";
import TurnstileWidget from "./TurnstileWidget";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

const labelCls = "mb-1.5 block text-sm font-bold text-cream";

/**
 * Customer support ticket form (/contact). Creates a ticket, the
 * confirmation email carries the signed thread link. WhatsApp
 * remains the backup channel.
 */
export default function SupportContactForm({
  turnstileSiteKey,
  initialName = "",
  initialEmail = "",
}: {
  turnstileSiteKey: string;
  initialName?: string;
  initialEmail?: string;
}) {
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneRef, setDoneRef] = useState("");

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
          We emailed you a private link to follow the conversation and reply.
          Check your inbox (and spam folder). For urgent help, WhatsApp{" "}
          {WHATSAPP_DISPLAY} with ticket {doneRef}.
        </p>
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
            placeholder="e.g. ORD-XXXXXX"
            maxLength={80}
          />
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
            href={whatsappLink("Hi Digit Socialz! I need support.")}
            target="_blank"
            rel="noreferrer"
            className="font-bold underline"
          >
            Use WhatsApp instead
          </a>
        </p>
      )}
      <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
        {busy ? "Sending…" : "Send support ticket"}
      </button>
    </form>
  );
}
