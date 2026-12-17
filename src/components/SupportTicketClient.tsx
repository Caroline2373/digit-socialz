"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

interface Message {
  id: string;
  senderType: string;
  senderName: string;
  agentId: string | null;
  body: string;
  createdAt: string;
}

/**
 * Customer ticket thread (/support/ticket/<ref>?token=...).
 * The signed token comes from the confirmation/reply email.
 * Internal support notes are never returned by the API.
 */
export default function SupportTicketClient({
  ticketRef,
  token,
}: {
  ticketRef: string;
  token: string;
}) {
  const [ticket, setTicket] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/support/tickets/${encodeURIComponent(ticketRef)}?token=${encodeURIComponent(token)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Ticket not found.");
      setTicket(data.ticket);
      setMessages(data.messages ?? []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ticket not found.");
    } finally {
      setLoaded(true);
    }
  }, [ticketRef, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !reply.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/support/tickets/${encodeURIComponent(ticketRef)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, message: reply }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send reply.");
      setMessages((m) => [...m, data.message]);
      setTicket((t: any) => (t ? { ...t, status: data.status } : t));
      setReply("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reply.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <p className="py-10 text-muted">Loading your ticket…</p>;

  if (!ticket)
    return (
      <div className="card p-6">
        <h1 className="text-xl font-extrabold text-cream">Ticket not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          This link may be incomplete. Open the full link from your support email,
          or message us on WhatsApp ({WHATSAPP_DISPLAY}) with your ticket reference.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={whatsappLink(`Hi Digit Socialz! About support ticket ${ticketRef}.`)}
            target="_blank"
            rel="noreferrer"
            className="btn-primary px-5 py-3"
          >
            Chat on WhatsApp
          </a>
          <Link href="/contact" className="btn-ghost px-5 py-3">
            Contact support
          </Link>
        </div>
      </div>
    );

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-accent">
          Support ticket {ticket.ref}
        </p>
        <h1 className="mt-1 break-words text-2xl font-extrabold tracking-tight text-cream">
          {ticket.subject}
        </h1>
        <p className="mt-1 text-sm capitalize text-muted">
          Status: {ticket.status}
          {ticket.orderRef ? ` · Reference: ${ticket.orderRef}` : ""}
        </p>
      </div>

      <ul className="space-y-3">
        {messages.map((m) => (
          <li
            key={m.id}
            className={`min-w-0 rounded-lg border p-4 ${
              m.senderType === "customer"
                ? "border-line bg-raised"
                : "border-accent/30 bg-accent/5"
            }`}
          >
            <p className="flex flex-wrap gap-x-2 text-xs font-bold text-muted">
              <span className="text-cream">
                {m.senderType === "customer"
                  ? "You"
                  : `Digit Socialz support${m.agentId ? ` (${m.agentId})` : ""}`}
              </span>
              <span>
                {new Date(m.createdAt).toLocaleString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </p>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-cream">
              {m.body}
            </p>
          </li>
        ))}
      </ul>

      <form onSubmit={send} className="card space-y-3 p-5">
        <label className="block text-sm font-bold text-cream" htmlFor="ticket-reply">
          Reply to support
        </label>
        <textarea
          id="ticket-reply"
          className="input min-h-28"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Add any extra detail here…"
          maxLength={4000}
          required
        />
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary px-6 py-3" disabled={busy || !reply.trim()}>
            {busy ? "Sending…" : "Send reply"}
          </button>
          <a
            href={whatsappLink(`Hi Digit Socialz! About support ticket ${ticket.ref}.`)}
            target="_blank"
            rel="noreferrer"
            className="btn-ghost px-5 py-3"
          >
            WhatsApp instead
          </a>
        </div>
      </form>
    </div>
  );
}
