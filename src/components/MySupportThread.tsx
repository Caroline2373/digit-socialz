"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { whatsappLink } from "@/lib/data";

interface Message { id: string; senderType: string; senderName: string; agentId: string | null; body: string; createdAt: string; }

const STATUS_LABEL: Record<string, string> = {
  new: "Received", open: "Being looked at", waiting: "Support replied", resolved: "Resolved",
};

/** Signed-in customer's ticket thread in their account. */
export default function MySupportThread({ ticketRef }: { ticketRef: string }) {
  const [ticket, setTicket] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/account/support/${encodeURIComponent(ticketRef)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Ticket not found.");
      setTicket(data.ticket); setMessages(data.messages ?? []); setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "Ticket not found."); }
    finally { setLoaded(true); }
  }, [ticketRef]);

  useEffect(() => { void load(); }, [load]);
  const firstLoad = useRef(true);
  useEffect(() => {
    if (firstLoad.current) { firstLoad.current = false; return; }
    const nearBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 320;
    if (nearBottom) endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !reply.trim()) return;
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/account/support/${encodeURIComponent(ticketRef)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: reply }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not send reply.");
      setMessages((m) => [...m, data.message]);
      setTicket((t: any) => (t ? { ...t, status: data.status } : t));
      setReply("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not send reply."); }
    finally { setBusy(false); }
  }

  if (!loaded) return <p className="py-10 text-muted">Loading your ticket…</p>;
  if (!ticket)
    return (
      <div className="card p-6">
        <h1 className="text-xl font-extrabold text-cream">Ticket not found</h1>
        <p className="mt-2 text-sm text-muted">{error || "This ticket is not on your account."}</p>
        <Link href="/account/support" className="btn-primary mt-4 inline-flex px-5 py-3">My support tickets</Link>
      </div>
    );

  return (
    <div className="space-y-4">
      <Link href="/account/support" className="inline-flex min-h-11 items-center text-sm font-bold text-accent">← My support tickets</Link>
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wider text-accent">Ticket {ticket.ref}</p>
        <h1 className="mt-1 break-words text-2xl font-extrabold tracking-tight text-cream">{ticket.subject}</h1>
        <p className="mt-2">
          <span className="inline-flex rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-extrabold text-accent">
            {STATUS_LABEL[ticket.status] ?? ticket.status}
          </span>
          {ticket.orderRef ? <span className="ml-2 text-sm text-muted">Ref: {ticket.orderRef}</span> : null}
        </p>
      </div>
      <ul className="space-y-3" aria-label="Conversation">
        {messages.map((m) => (
          <li key={m.id} className={`min-w-0 rounded-lg border p-4 ${m.senderType === "customer" ? "border-line bg-raised" : "border-accent/30 bg-accent/5"}`}>
            <p className="flex flex-wrap gap-x-2 text-xs font-bold text-muted">
              <span className="text-cream">{m.senderType === "customer" ? "You" : `Digit Socialz support${m.agentId ? ` (${m.agentId})` : ""}`}</span>
              <span>{new Date(m.createdAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            </p>
            <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-cream">{m.body}</p>
          </li>
        ))}
      </ul>
      <div ref={endRef} />
      <form onSubmit={send} className="card space-y-3 p-4 sm:p-5">
        <label className="block text-sm font-bold text-cream" htmlFor="my-ticket-reply">{ticket.status === "resolved" ? "Reply to reopen" : "Reply to support"}</label>
        <textarea id="my-ticket-reply" className="input min-h-24" value={reply}
          onChange={(e) => setReply(e.target.value)} placeholder="Type your reply…" maxLength={4000} required />
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary min-h-12 flex-1 px-6 py-3 sm:flex-none" disabled={busy || !reply.trim()}>
            {busy ? "Sending…" : "Send reply"}
          </button>
          <a href={whatsappLink(`Hi Digit Socialz! About support ticket ${ticket.ref}.`)} target="_blank" rel="noreferrer" className="btn-ghost min-h-12 px-5 py-3">WhatsApp</a>
        </div>
      </form>
    </div>
  );
}
