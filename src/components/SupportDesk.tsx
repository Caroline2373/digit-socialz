"use client";

import { useCallback, useEffect, useState } from "react";
import { LogoLockup } from "./LogoMark";

/**
 * Standalone support desk (/ds-support) — no customer chrome.
 * Login with Support ID/email + password (+ TOTP when enrolled),
 * forced password change on temporary passwords, ticket inbox,
 * thread with reply/internal-note/canned replies, read-only
 * order/VTU/wallet recent history, close with customer note,
 * resend delivery email, VTU requery, escalate.
 * No credentials, wallet, revenue or editing anywhere here.
 */

interface Agent {
  id: string;
  name: string;
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  telegramLinked?: boolean;
  telegramUsername?: string | null;
  online?: boolean;
  lastAssignedAt?: string | null;
  availabilityUpdatedAt?: string | null;
}
interface Ticket {
  ref: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderRef: string;
  subject: string;
  status: string;
  assignedAgentId: string | null;
  escalated: boolean;
  createdAt: string;
  lastMessageAt: string;
  unreadForAgent?: boolean;
  lastPublicMessage?: { body: string; senderType: string; createdAt: string } | null;
}
interface Message {
  id: string;
  senderType: string;
  senderName: string;
  agentId: string | null;
  body: string;
  internal: boolean;
  createdAt: string;
}

const FILTERS = [
  ["attention", "Needs reply"],
  ["new", "New"],
  ["mine", "Mine"],
  ["unassigned", "Unassigned"],
  ["open", "Open"],
  ["waiting", "Waiting"],
  ["resolved", "Resolved"],
  ["all", "All"],
] as const;

const STATUS_LABEL: Record<string, string> = {
  new: "New", open: "Open", waiting: "Waiting for customer", resolved: "Resolved",
};
const relTime = (iso: string) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
};

const CANNED = [
  "Hi! Thanks for reaching out. Please share your order ID or the phone number the data/airtime was sent to, so I can check it for you.",
  "I have checked this for you — it is still processing at the provider. Please give it a few minutes; if it does not deliver, your wallet is refunded automatically.",
  "Your delivery was sent to your account email and is also on your order page under My purchases. Please check your spam folder too.",
  "Sorry about the delay. I have escalated this to the admin and we will update you here shortly.",
  "This is now resolved. Please reply here if anything else comes up — thank you for choosing Digit Socialz.",
];

const statusCls = (s: string) =>
  s === "resolved"
    ? "border-success/30 bg-success/10 text-success"
    : s === "new"
      ? "border-accent/40 bg-accent/10 text-accent"
      : s === "waiting"
        ? "border-pending/30 bg-pending/10 text-pending"
        : "border-line bg-raised text-cream";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

export default function SupportDesk() {
  const [agent, setAgent] = useState<Agent | null | undefined>(undefined);
  const [setupPending, setSetupPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshAgent = useCallback(async () => {
    const data = await api("/api/support/auth").catch(() => ({ agent: null }));
    setAgent(data.agent);
    return data.agent as Agent | null;
  }, []);

  useEffect(() => {
    void refreshAgent();
  }, [refreshAgent]);

  if (agent === undefined)
    return <p className="py-16 text-center text-muted">Loading support desk…</p>;
  if (!agent)
    return (
      <SupportLogin
        onLogin={(a) => {
          setAgent(a);
          setError("");
        }}
      />
    );
  if (agent.mustChangePassword)
    return (
      <ChangePassword
        agent={agent}
        forced
        onDone={(a) => setAgent(a)}
      />
    );

  return (
    <Desk
      agent={agent}
      setAgent={setAgent}
      setupPending={setupPending}
      setSetupPending={setSetupPending}
      error={error}
      setError={setError}
      notice={notice}
      setNotice={setNotice}
    />
  );
}

function Shell({
  agent,
  children,
  onLogout,
}: {
  agent?: Agent | null;
  children: React.ReactNode;
  onLogout?: () => void;
}) {
  return (
    <div className="pb-10">
      <header className="sticky top-0 z-40 -mx-4 flex min-w-0 items-center justify-between gap-3 border-b border-line bg-base px-4 py-3 sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <LogoLockup markClassName="h-7 w-[38px] shrink-0" textClassName="text-[20px]" />
          <span className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">
            Support
          </span>
          {agent && (
            <span className="min-w-0 truncate text-sm font-bold text-cream">
              {agent.id} · {agent.name}
            </span>
          )}
        </div>
        {onLogout && (
          <button type="button" className="btn-ghost min-h-11 shrink-0 px-4 py-2" onClick={onLogout}>
            Log out
          </button>
        )}
      </header>
      {children}
    </div>
  );
}

function SupportLogin({ onLogin }: { onLogin: (a: Agent) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/support/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.needsCode) setNeedsCode(true);
        throw new Error(data.error || "Login failed.");
      }
      onLogin(data.agent);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <div className="mx-auto mt-10 w-full max-w-md">
        <h1 className="text-2xl font-extrabold tracking-tight text-cream">
          Support sign in
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Use the Support ID and temporary password the admin gave you. You will
          set your own password on first sign-in.
        </p>
        <form onSubmit={submit} className="card mt-5 space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-id">
              Support ID or email
            </label>
            <input
              id="sup-id"
              className="input"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="SUP-001"
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-pw">
              Password
            </label>
            <input
              id="sup-pw"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {needsCode && (
            <div>
              <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-code">
                Authenticator code
              </label>
              <input
                id="sup-code"
                className="input"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6-digit code"
              />
            </div>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </Shell>
  );
}

function ChangePassword({
  agent,
  forced,
  onDone,
}: {
  agent: Agent;
  forced?: boolean;
  onDone: (a: Agent) => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await api("/api/support/auth", {
        method: "PATCH",
        body: JSON.stringify({
          action: "change-password",
          currentPassword: current,
          newPassword: next,
        }),
      });
      onDone(data.agent);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell agent={agent}>
      <div className="mx-auto mt-10 w-full max-w-md">
        <h1 className="text-2xl font-extrabold tracking-tight text-cream">
          {forced ? "Set your password" : "Change password"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {forced
            ? `Welcome, ${agent.name} (${agent.id}). Replace the temporary password before using the support desk. Minimum 10 characters.`
            : "Minimum 10 characters."}
        </p>
        <form onSubmit={submit} className="card mt-5 space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-cur">
              {forced ? "Temporary password" : "Current password"}
            </label>
            <input
              id="sup-cur"
              className="input"
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-new">
              New password
            </label>
            <input
              id="sup-new"
              className="input"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
              minLength={10}
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-confirm">
              Confirm new password
            </label>
            <input
              id="sup-confirm"
              className="input"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={10}
              required
            />
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
      </div>
    </Shell>
  );
}

function Desk(props: {
  agent: Agent;
  setAgent: (a: Agent | null) => void;
  setupPending: boolean;
  setSetupPending: (b: boolean) => void;
  error: string;
  setError: (s: string) => void;
  notice: string;
  setNotice: (s: string) => void;
}) {
  const { agent, setAgent, setupPending, setSetupPending, error, setError, notice, setNotice } = props;
  const [filter, setFilter] = useState<string>("attention");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [thread, setThread] = useState<{
    ticket: Ticket;
    messages: Message[];
    panel: any;
  } | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [lookupQ, setLookupQ] = useState("");
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showClose, setShowClose] = useState(false);
  const [closingMessage, setClosingMessage] = useState("");

  const loadInbox = useCallback(
    async (f = filter, s = search) => {
      setLoading(true);
      try {
        const data = await api(
          `/api/support/desk?filter=${encodeURIComponent(f)}&search=${encodeURIComponent(s)}`
        );
        setTickets(data.tickets ?? []);
        setCounts(data.counts ?? {});
        setAgents(data.agents ?? []);
        setSetupPending(Boolean(data.setupPending));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load tickets.");
      } finally {
        setLoading(false);
      }
    },
    [filter, search, setError, setSetupPending]
  );

  useEffect(() => {
    void loadInbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  // Live search (debounced) + gentle auto-refresh of the inbox.
  useEffect(() => {
    const t = setTimeout(() => void loadInbox(filter, search), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) void loadInbox(); }, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search]);

  const openTicket = useCallback(
    async (ref: string) => {
      setOpenRef(ref);
      setThread(null);
      setReply("");
      setShowClose(false);
      setClosingMessage("");
      setLookupResult(null);
      try {
        const data = await api(`/api/support/desk?ticket=${encodeURIComponent(ref)}`);
        setThread({ ticket: data.ticket, messages: data.messages, panel: data.panel });
        setAgents(data.agents ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not open ticket.");
      }
    },
    [setError]
  );

  async function act(body: Record<string, unknown>, successMsg?: string) {
    if (busy) return null;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await api("/api/support/desk", {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (successMsg) setNotice(successMsg);
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(internal: boolean) {
    if (!thread || !reply.trim()) return;
    const data = await act(
      {
        action: internal ? "note" : "reply",
        ticketRef: thread.ticket.ref,
        message: reply,
      },
      internal ? "Internal note saved." : "Reply sent to customer by email."
    );
    if (data) {
      setReply("");
      await openTicket(thread.ticket.ref);
      void loadInbox();
    }
  }

  async function logout() {
    await api("/api/support/auth", { method: "DELETE" }).catch(() => {});
    setAgent(null);
  }

  return (
    <Shell agent={agent} onLogout={logout}>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight text-cream">
          Support desk
        </h1>
        <span className={`inline-flex min-h-11 items-center rounded-full border px-3.5 py-2 text-sm font-extrabold ${agent.online === false ? "border-pending/40 bg-pending/10 text-pending" : "border-success/30 bg-success/10 text-success"}`}>
          {agent.online === false ? "Offline — no new tickets" : "Online — receiving fair share"}
        </span>
        <button
          type="button"
          className="btn-ghost min-h-11 px-4 py-2"
          onClick={() => setShowSettings((v) => !v)}
        >
          My settings
        </button>
      </div>

      {setupPending && (
        <p className="card mt-4 p-4 text-sm leading-relaxed text-pending" role="status">
          Support setup pending — admin must run{" "}
          <code className="font-mono font-bold">supabase/support.sql</code> once in
          Supabase. Tickets will appear here after that.
        </p>
      )}
      {error && (
        <p className="field-error mt-4" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-4 text-sm font-bold text-success" role="status">
          {notice}
        </p>
      )}

      {showSettings && (
        <AgentSettings agent={agent} setAgent={setAgent} setError={setError} setNotice={setNotice} />
      )}

      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Ticket filters">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            onClick={() => {
              setFilter(value);
              setOpenRef(null);
              setThread(null);
            }}
            className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold transition duration-150 ${
              filter === value
                ? "border-accent bg-accent text-on-accent"
                : "border-line bg-surface text-cream hover:border-accent/60"
            }`}
          >
            {label}
            {counts[value] ? (
              <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-extrabold ${filter === value ? "bg-on-accent text-accent" : "bg-accent text-on-accent"}`}>{counts[value]}</span>
            ) : null}
          </button>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void loadInbox(filter, search);
        }}
      >
        <input
          className="input min-w-0 flex-1"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, subject, ref…"
          aria-label="Search tickets"
        />
        <button type="submit" className="btn-ghost shrink-0 px-4">
          Search
        </button>
      </form>

      <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section className={`min-w-0 ${openRef ? "hidden lg:block" : ""}`} aria-label="Tickets">
          {loading ? (
            <p className="text-muted">Loading tickets…</p>
          ) : tickets.length === 0 ? (
            <p className="card p-5 text-sm text-muted">
{filter === "attention"
                ? "All caught up — no ticket is waiting for a reply."
                : "No tickets here. New customer tickets will appear in this list."}
            </p>
          ) : (
            <ul className="space-y-2">
              {tickets.map((t) => (
                <li key={t.ref}>
                  <button
                    type="button"
                    onClick={() => void openTicket(t.ref)}
                    className={`card min-h-[88px] w-full min-w-0 p-4 text-left transition duration-150 hover:border-accent/60 ${t.unreadForAgent ? "border-accent/60" : ""} ${
                      openRef === t.ref ? "border-accent" : ""
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {t.unreadForAgent && <span aria-label="Unread" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />}
                      <span className={`min-w-0 flex-1 truncate text-[15px] text-cream ${t.unreadForAgent ? "font-extrabold" : "font-bold"}`}>{t.customerName}</span>
                      <span className="shrink-0 text-xs font-semibold text-muted">{relTime(t.lastMessageAt)}</span>
                    </span>
                    <span className="mt-1 block truncate font-semibold text-cream">{t.subject}</span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {t.lastPublicMessage
                        ? `${t.lastPublicMessage.senderType === "customer" ? "" : "You: "}${t.lastPublicMessage.body}`
                        : t.customerEmail}
                    </span>
                    <span className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${statusCls(t.status)}`}>
                        {STATUS_LABEL[t.status] ?? t.status}
                      </span>
                      {t.escalated && (
                        <span className="inline-flex rounded-full border border-error/40 bg-error/10 px-2 py-0.5 text-[11px] font-extrabold text-error">Escalated</span>
                      )}
                      <span className="text-[11px] font-semibold text-faint">
                        {t.ref}{t.assignedAgentId ? ` · ${t.assignedAgentId}` : " · unassigned"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0" aria-label="Ticket thread">
          {!openRef ? (
            <p className="card p-5 text-sm leading-relaxed text-muted">
              Pick a ticket to read the conversation, reply, add internal notes,
              look up the order/service, resend a delivery email or escalate to
              admin. Everything you do is logged with your Support ID ({agent.id}).
            </p>
          ) : !thread ? (
            <p className="text-muted">Opening ticket…</p>
          ) : (
            <div className="space-y-4">
              <button type="button" onClick={() => { setOpenRef(null); setThread(null); void loadInbox(); }}
                className="btn-ghost min-h-[48px] px-4 py-2 lg:hidden">← Back to inbox</button>
              <div className="card min-w-0 p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="min-w-0 break-words text-lg font-extrabold text-cream">
                    {thread.ticket.subject}
                  </h2>
                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-extrabold capitalize ${statusCls(thread.ticket.status)}`}
                  >
                    {STATUS_LABEL[thread.ticket.status] ?? thread.ticket.status}
                  </span>
                  {thread.ticket.escalated && (
                    <span className="inline-flex rounded-full border border-error/40 bg-error/10 px-2 py-0.5 text-[11px] font-extrabold text-error">
                      Escalated
                    </span>
                  )}
                </div>
                <p className="mt-2 break-words text-sm leading-relaxed text-muted">
                  {thread.ticket.ref} · {thread.ticket.customerName} ·{" "}
                  {thread.ticket.customerEmail}
                  {thread.ticket.customerPhone ? ` · ${thread.ticket.customerPhone}` : ""}
                  {thread.ticket.orderRef ? ` · Ref: ${thread.ticket.orderRef}` : ""}
                  {" · "}
                  {thread.ticket.assignedAgentId
                    ? `Assigned: ${thread.ticket.assignedAgentId}`
                    : "Unassigned"}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a
                    href={thread.panel?.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost min-h-11 px-4 py-2"
                  >
                    WhatsApp customer
                  </a>
                  <button
                    type="button"
                    className="btn-ghost min-h-11 px-4 py-2"
                    disabled={busy}
                    onClick={async () => {
                      const data = await act(
                        { action: "assign", ticketRef: thread.ticket.ref, agentId: agent.id },
                        "Ticket assigned to you."
                      );
                      if (data) {
                        await openTicket(thread.ticket.ref);
                        void loadInbox();
                      }
                    }}
                  >
                    Assign to me
                  </button>
                  <select
                    className="input min-h-11 w-auto py-2"
                    aria-label="Assign to agent"
                    value={thread.ticket.assignedAgentId ?? ""}
                    onChange={async (e) => {
                      const data = await act(
                        {
                          action: "assign",
                          ticketRef: thread.ticket.ref,
                          agentId: e.target.value || null,
                        },
                        "Assignment updated."
                      );
                      if (data) {
                        await openTicket(thread.ticket.ref);
                        void loadInbox();
                      }
                    }}
                  >
                    <option value="">Unassigned</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} · {a.name}
                      </option>
                    ))}
                  </select>
                  <span className="flex flex-wrap gap-1.5" role="group" aria-label="Set status">
                    {(["open", "waiting"] as const).map((st) => (
                      <button key={st} type="button" disabled={busy || thread.ticket.status === st}
                        onClick={async () => {
                          const data = await act({ action: "status", ticketRef: thread.ticket.ref, status: st }, `Marked ${STATUS_LABEL[st].toLowerCase()}.`);
                          if (data) { await openTicket(thread.ticket.ref); void loadInbox(); }
                        }}
                        className={`min-h-[48px] rounded-full border px-3.5 py-2 text-[13px] font-bold transition duration-150 disabled:opacity-60 ${thread.ticket.status === st ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-cream hover:border-accent/60"}`}>
                        {st === "waiting" ? "Waiting" : STATUS_LABEL[st]}
                      </button>
                    ))}
                  </span>
                  {thread.ticket.status !== "resolved" && (
                    <button type="button" disabled={busy} onClick={() => setShowClose((v) => !v)}
                      className="min-h-[48px] rounded-full border border-success/40 bg-success/10 px-4 py-2 text-sm font-extrabold text-success transition duration-150 hover:border-success">
                      Close ticket
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-ghost min-h-11 px-4 py-2 text-error"
                    disabled={busy}
                    onClick={async () => {
                      const data = await act(
                        { action: "escalate", ticketRef: thread.ticket.ref, message: reply },
                        "Escalated to admin."
                      );
                      if (data) {
                        setReply("");
                        await openTicket(thread.ticket.ref);
                        void loadInbox();
                      }
                    }}
                  >
                    Escalate to admin
                  </button>
                </div>
              </div>

              {showClose && thread.ticket.status !== "resolved" && (
                <div className="card min-w-0 border-success/30 p-5" role="group" aria-label="Confirm close ticket">
                  <h3 className="font-extrabold text-cream">Close {thread.ticket.ref}?</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    The customer will be notified by email and in My support.
                    If they reply, the ticket reopens.
                  </p>
                  <label className="mb-1.5 mt-4 block text-sm font-bold text-cream" htmlFor="sup-closing">
                    Closing message (optional)
                  </label>
                  <textarea id="sup-closing" className="input min-h-24" value={closingMessage}
                    onChange={(e) => setClosingMessage(e.target.value)} maxLength={4000}
                    placeholder="e.g. Your data has now been delivered. Thank you for your patience." />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy}
                      className="btn-primary min-h-[52px] px-5 py-3"
                      onClick={async () => {
                        const data = await act(
                          { action: "close", ticketRef: thread.ticket.ref, message: closingMessage },
                          "Ticket closed. Customer notified."
                        );
                        if (data) { setShowClose(false); setClosingMessage(""); await openTicket(thread.ticket.ref); void loadInbox(); }
                      }}>
                      Confirm close
                    </button>
                    <button type="button" disabled={busy} className="btn-ghost min-h-[52px] px-5 py-3"
                      onClick={() => setShowClose(false)}>Cancel</button>
                  </div>
                </div>
              )}

              <CustomerPanel panel={thread.panel} />

              <div className="card min-w-0 p-5">
                <h3 className="font-extrabold text-cream">Conversation</h3>
                <ul className="mt-4 space-y-3">
                  {thread.messages.map((m) => (
                    <li
                      key={m.id}
                      className={`min-w-0 rounded-lg border p-3.5 ${
                        m.internal
                          ? "border-pending/40 bg-pending/10"
                          : m.senderType === "customer"
                            ? "border-line bg-raised"
                            : "border-accent/30 bg-accent/5"
                      }`}
                    >
                      <p className="flex flex-wrap gap-x-2 text-xs font-bold text-muted">
                        <span className="text-cream">
                          {m.internal
                            ? `Internal note · ${m.senderName}`
                            : m.senderType === "customer"
                              ? m.senderName
                              : `${m.senderName}`}
                        </span>
                        <span>{fmtDate(m.createdAt)}</span>
                      </p>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-cream">
                        {m.body}
                      </p>
                    </li>
                  ))}
                </ul>

                <div className="mt-5">
                  <p className="mb-1.5 text-sm font-bold text-cream">Quick replies — tap to use:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {CANNED.map((c, i) => (
                      <button key={c} type="button" onClick={() => setReply(c)}
                        className="min-h-[44px] rounded-full border border-line bg-surface px-3 py-2 text-left text-[12px] font-semibold text-cream transition duration-150 hover:border-accent/60">
                        {["Ask for order ID", "Still processing", "Check email / order page", "Escalated to admin", "Resolved"][i]}
                      </button>
                    ))}
                  </div>
                  <label className="mb-1.5 mt-4 block text-sm font-bold text-cream" htmlFor="sup-reply">
                    Reply / internal note
                  </label>
                  <textarea
                    id="sup-reply"
                    className="input min-h-28"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write to the customer, or save an internal note only support/admin can see."
                    maxLength={4000}
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-primary min-h-[52px] flex-1 px-5 py-3 sm:flex-none"
                      disabled={busy || !reply.trim()}
                      onClick={() => void sendReply(false)}
                    >
                      Reply to customer
                    </button>
                    <button
                      type="button"
                      className="btn-ghost min-h-[52px] px-5 py-3"
                      disabled={busy || !reply.trim()}
                      onClick={() => void sendReply(true)}
                    >
                      Save internal note
                    </button>
                  </div>
                </div>
              </div>

              <div className="card min-w-0 p-5">
                <h3 className="font-extrabold text-cream">Order / service lookup</h3>
                <p className="mt-1 text-sm text-muted">
                  Read-only status by order ID, service reference, phone or customer
                  email. Delivery details are never shown here.
                </p>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const data = await act({ action: "lookup", query: lookupQ });
                    if (data) setLookupResult(data);
                  }}
                >
                  <input
                    className="input min-w-0 flex-1"
                    value={lookupQ}
                    onChange={(e) => setLookupQ(e.target.value)}
                    placeholder={thread.ticket.orderRef || "ORD-XXXXXXXXXX / vtu_… / email"}
                    aria-label="Lookup query"
                  />
                  <button type="submit" className="btn-ghost shrink-0 px-4" disabled={busy}>
                    Look up
                  </button>
                </form>
                {lookupResult && (
                  <LookupResults
                    result={lookupResult}
                    busy={busy}
                    onResend={async (orderId: string) => {
                      const data = await act(
                        { action: "resend-delivery", ticketRef: thread.ticket.ref, orderId },
                      );
                      if (data?.message) setNotice(data.message);
                    }}
                    onRequery={async (reference: string) => {
                      const data = await act(
                        { action: "vtu-requery", ticketRef: thread.ticket.ref, reference },
                        "Service status rechecked."
                      );
                      if (data?.transaction)
                        setLookupResult((r: any) => ({
                          ...r,
                          vtu: (r.vtu ?? []).map((t: any) =>
                            t.reference === reference ? data.transaction : t
                          ),
                        }));
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}

function CustomerPanel({ panel }: { panel: any }) {
  if (!panel) return null;
  // Server already merges each wallet ledger line into its
  // purchase, so this is one entry per purchase/deposit.
  const recent = (panel.recent ?? [...(panel.orders ?? []), ...(panel.vtu ?? []), ...(panel.wallet ?? [])]
    .sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)))).slice(0, 10);
  return (
    <div className="card min-w-0 p-5">
      <h3 className="font-extrabold text-cream">Customer recent transactions</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Latest first — one entry per purchase or deposit, matched by {(panel.matchedBy ?? ["email"]).join(", ")}.
        Read-only and masked; no delivery details, PINs or balance.
      </p>
      {!recent.length ? (
        <p className="mt-4 text-sm text-muted">No recent transactions found for this customer.</p>
      ) : (
        <ul className="mt-5 space-y-4">
          {recent.map((item: any) => (
            <li key={`${item.kind}-${item.reference || item.id}-${item.createdAt}`}
              className="min-w-0 rounded-xl border border-line bg-raised p-5 text-sm leading-relaxed">
              <p className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <span className="min-w-0 break-words text-base font-extrabold text-cream">
                  {item.title ||
                    (item.kind === "order"
                      ? (item.items ?? []).join(", ") || "Order"
                      : item.kind === "vtu"
                        ? item.planName || "Data / airtime"
                        : `Wallet ${item.type ?? ""}`.trim())}
                </span>
                <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold capitalize ${statusCls(
                  item.status === "successful" || item.status === "delivered" ? "resolved"
                  : item.status === "pending" || item.status === "pending_review" ? "waiting"
                  : item.status === "failed" || item.status === "refunded" ? "new"
                  : "open"
                )}`}>
                  {String(item.status).replace(/_/g, " ")}
                </span>
              </p>
              <p className="mt-2 font-bold text-cream">
                {item.amount || item.total}
                {item.paidVia ? <span className="font-normal text-muted"> · {item.paidVia}</span> : null}
                {item.refundedToWallet ? <span className="font-normal text-muted"> · refunded to wallet</span> : null}
              </p>
              <p className="mt-1.5 text-muted">{fmtDate(item.createdAt)}</p>
              {item.kind === "vtu" && item.recipient ? (
                <p className="mt-1 text-muted">To {item.recipient}</p>
              ) : null}
              {item.kind === "order" && item.email ? (
                <p className="mt-1 break-words text-muted">{item.email}</p>
              ) : null}
              {item.kind === "vtu" && item.status !== "successful" && item.message ? (
                <p className="mt-1 break-words text-muted">Note: {item.message}</p>
              ) : null}
              <p className="mt-1.5 font-mono text-xs text-muted">
                Ref {item.shortReference || item.id || item.reference}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LookupResults({
  result,
  busy,
  onResend,
  onRequery,
}: {
  result: any;
  busy: boolean;
  onResend: (orderId: string) => void;
  onRequery: (reference: string) => void;
}) {
  const orders = result.orders ?? [];
  const vtu = result.vtu ?? [];
  if (!orders.length && !vtu.length)
    return <p className="mt-3 text-sm text-muted">Nothing found for that search.</p>;
  return (
    <div className="mt-4 space-y-3">
      {orders.map((o: any) => (
        <div key={o.id} className="min-w-0 rounded-lg border border-line bg-raised p-4 text-sm">
          <p className="flex flex-wrap gap-x-2">
            <span className="font-mono font-extrabold text-cream">{o.id}</span>
            <span className="capitalize text-muted">{o.status.replace(/_/g, " ")}</span>
            <span className="text-muted">{o.total} · {o.paidVia}</span>
          </p>
          <p className="mt-1 break-words text-muted">
            {o.customerName} · {o.email} · {o.items.join(", ")}
            {o.deliveredItems !== undefined
              ? ` · ${o.deliveredItems} item(s) delivered`
              : ""}
          </p>
          <button
            type="button"
            className="btn-ghost mt-3 min-h-11 px-4 py-2"
            disabled={busy}
            onClick={() => onResend(o.id)}
          >
            Resend delivery email
          </button>
        </div>
      ))}
      {vtu.map((t: any) => (
        <div key={t.reference} className="min-w-0 rounded-lg border border-line bg-raised p-4 text-sm">
          <p className="flex flex-wrap gap-x-2">
            <span className="font-mono font-extrabold text-cream">{t.reference}</span>
            <span className="capitalize text-muted">{t.status.replace(/_/g, " ")}</span>
            <span className="text-muted">{t.amount}</span>
          </p>
          <p className="mt-1 break-words text-muted">
            {t.service} · {t.provider} {t.planName} → {t.recipient}
            {t.message ? ` · ${t.message}` : ""}
          </p>
          {(t.status === "pending" || t.status === "pending_review") && (
            <button
              type="button"
              className="btn-ghost mt-3 min-h-11 px-4 py-2"
              disabled={busy}
              onClick={() => onRequery(t.reference)}
            >
              Recheck with provider
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function AgentSettings({
  agent,
  setAgent,
  setError,
  setNotice,
}: {
  agent: Agent;
  setAgent: (a: Agent) => void;
  setError: (s: string) => void;
  setNotice: (s: string) => void;
}) {
  const [secret, setSecret] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [tgConfigured, setTgConfigured] = useState<boolean | null>(null);
  const [tgLink, setTgLink] = useState("");
  const [tgCode, setTgCode] = useState("");

  useEffect(() => {
    void api("/api/support/auth")
      .then((d) => setTgConfigured(Boolean(d.telegram?.configured)))
      .catch(() => setTgConfigured(false));
  }, []);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card mt-4 min-w-0 p-5" aria-label="My settings">
      <h2 className="font-extrabold text-cream">My settings</h2>
      <p className="mt-1 text-sm text-muted">
        {agent.id} · {agent.name} · {agent.email}
      </p>
      <div className="mt-4 border-t border-line pt-4">
        <h3 className="text-sm font-extrabold text-cream">
          Availability {agent.online === false ? "(offline)" : "(online)"}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Online agents share new tickets fairly by current load. Go offline
          when off duty — you will receive no new tickets, and admin can see
          offline status/time. In Telegram you can also send /online or /offline.
        </p>
        <button
          type="button"
          className={agent.online === false ? "btn-primary mt-3 min-h-11 px-5 py-2" : "btn-ghost mt-3 min-h-11 px-5 py-2"}
          disabled={busy}
          onClick={() => run(async () => {
            const data = await api("/api/support/auth", {
              method: "PATCH",
              body: JSON.stringify({ action: "availability", online: agent.online === false }),
            });
            setAgent(data.agent);
            setNotice(data.agent.online ? "You are online and will receive your fair share." : "You are offline and will receive no new tickets.");
          })}
        >
          {agent.online === false ? "Go online" : "Go offline"}
        </button>
      </div>
      <div className="mt-4 border-t border-line pt-4">
        <h3 className="text-sm font-extrabold text-cream">
          Telegram {agent.telegramLinked ? "(linked)" : "(not linked)"}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Link your own Telegram and new tickets arrive there. Reply to a
          ticket message in Telegram and your answer goes straight to the
          customer — no need to open this desk.
        </p>
        {tgConfigured === false && (
          <p className="mt-2 text-sm text-pending">
            Telegram is not set up yet. Ask admin to finish the bot setup.
          </p>
        )}
        {agent.telegramLinked ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-success">
              Linked{agent.telegramUsername ? ` as @${agent.telegramUsername}` : ""} to {agent.id}
            </span>
            <button
              type="button"
              className="btn-ghost min-h-11 px-4 py-2 text-error"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const data = await api("/api/support/auth", {
                    method: "PATCH",
                    body: JSON.stringify({ action: "telegram-unlink" }),
                  });
                  setAgent(data.agent);
                  setTgLink("");
                  setTgCode("");
                  setNotice("Telegram unlinked. Ticket messages will stop.");
                })
              }
            >
              Unlink Telegram
            </button>
          </div>
        ) : tgConfigured ? (
          <div className="mt-3 space-y-3">
            {!tgLink ? (
              <button
                type="button"
                className="btn-primary min-h-11 px-5 py-2"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const data = await api("/api/support/auth", {
                      method: "PATCH",
                      body: JSON.stringify({ action: "telegram-link-code" }),
                    });
                    setTgLink(data.linkUrl);
                    setTgCode(data.code);
                  })
                }
              >
                Link Telegram
              </button>
            ) : (
              <>
                <a
                  href={tgLink}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary inline-flex min-h-11 items-center px-5 py-2"
                >
                  Open Telegram and press Start
                </a>
                <p className="text-sm leading-relaxed text-muted">
                  One-time code (15 minutes):{" "}
                  <span className="break-all font-mono font-bold text-cream">{tgCode}</span>
                  <br />
                  After pressing Start, close and reopen My settings to see
                  “linked”. If the link does not open, message the bot{" "}
                  <span className="font-mono font-bold text-cream">/start {tgCode}</span>
                </p>
              </>
            )}
          </div>
        ) : null}
      </div>
      <div className="mt-4 border-t border-line pt-4">
        <h3 className="text-sm font-extrabold text-cream">
          Two-factor authentication {agent.totpEnabled ? "(on)" : "(off)"}
        </h3>
        {!agent.totpEnabled && !secret && (
          <button
            type="button"
            className="btn-ghost mt-3 min-h-11 px-4 py-2"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const data = await api("/api/support/auth", {
                  method: "PATCH",
                  body: JSON.stringify({ action: "totp-start" }),
                });
                setSecret(data.secret);
                setOtpauth(data.otpauthUrl);
              })
            }
          >
            Set up authenticator
          </button>
        )}
        {!agent.totpEnabled && secret && (
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
            <p>
              Add this secret to your authenticator app (time-based), or{" "}
              <a href={otpauth} className="font-bold text-accent underline">
                tap here on this phone
              </a>
              . Never share it.
            </p>
            <p className="break-all rounded-lg border border-line bg-raised p-3 font-mono font-bold text-cream">
              {secret.replace(/(.{4})/g, "$1 ").trim()}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                className="input w-40"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                placeholder="6-digit code"
                aria-label="Authenticator code"
              />
              <button
                type="button"
                className="btn-primary min-h-11 px-5 py-2"
                disabled={busy || code.length !== 6}
                onClick={() =>
                  run(async () => {
                    const data = await api("/api/support/auth", {
                      method: "PATCH",
                      body: JSON.stringify({ action: "totp-confirm", secret, code }),
                    });
                    setAgent(data.agent);
                    setSecret("");
                    setCode("");
                    setNotice("Two-factor is on. You will need a code at next sign-in.");
                  })
                }
              >
                Confirm and turn on
              </button>
            </div>
          </div>
        )}
        {agent.totpEnabled && (
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              className="input w-40"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              placeholder="6-digit code"
              aria-label="Authenticator code"
            />
            <button
              type="button"
              className="btn-ghost min-h-11 px-4 py-2 text-error"
              disabled={busy || code.length !== 6}
              onClick={() =>
                run(async () => {
                  const data = await api("/api/support/auth", {
                    method: "PATCH",
                    body: JSON.stringify({ action: "totp-disable", code }),
                  });
                  setAgent(data.agent);
                  setCode("");
                  setNotice("Two-factor turned off.");
                })
              }
            >
              Turn off two-factor
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
