"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Admin Support section (/ds-control): create support agents
 * (Support ID + one-time temporary password shown once),
 * deactivate/reactivate, reset password, unlink Telegram,
 * force logout, ALL tickets + full chats + audit log (agents
 * only see assigned-to-them + unassigned), assign/reassign.
 * Setup-pending until supabase/support.sql runs.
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
  lastLoginAt: string | null;
  createdAt: string;
}
interface Workload {
  agentId: string; online: boolean; telegramLinked: boolean;
  openLoad: number; assignedTotal: number; assigned7d: number;
  resolvedTotal: number; resolved7d: number; repliesTotal: number;
  lastAssignedAt: string | null; offlineCount: number;
  offlineMinutesTotal: number; offlineSince: string | null;
}
interface AuditEntry {
  actor: string; action: string; ticketRef: string;
  details: string; createdAt: string;
}
interface ThreadMessage {
  id: string; senderType: string; senderName: string;
  agentId: string | null; body: string; internal: boolean; createdAt: string;
}
interface Ticket {
  ref: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  status: string;
  assignedAgentId: string | null;
  escalated: boolean;
  lastMessageAt: string;
}

async function api(init?: RequestInit) {
  const res = await fetch("/api/admin/support", {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function SupportAdmin() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workload, setWorkload] = useState<Workload[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [thread, setThread] = useState<{ ref: string; messages: ThreadMessage[] } | null>(null);
  const [setupPending, setSetupPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [temp, setTemp] = useState<{ agentId: string; password: string } | null>(null);
  const [tgConfigured, setTgConfigured] = useState<boolean | null>(null);
  const [tgUsername, setTgUsername] = useState("digitsocialzsupport_bot");
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState("");
  const [tgNotice, setTgNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api();
      setAgents(data.agents ?? []);
      setWorkload(data.workload ?? []);
      setTickets(data.tickets ?? []);
      setAudit(data.audit ?? []);
      setSetupPending(Boolean(data.setupPending));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load support.");
    } finally {
      setLoading(false);
    }
    try {
      const res = await fetch("/api/admin/telegram/connect");
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setTgConfigured(Boolean(data.configured));
        if (data.username) setTgUsername(String(data.username));
      }
    } catch {
      /* Telegram status is best-effort; the button still works. */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, unknown>) {
    if (busy) return null;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await api({ method: "POST", body: JSON.stringify(body) });
      await load();
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function connectTelegram() {
    if (tgBusy) return;
    setTgBusy(true);
    setTgError("");
    setTgNotice("");
    try {
      const res = await fetch("/api/admin/telegram/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok !== true)
        throw new Error(data.error || "Telegram connect failed. Try again.");
      setTgConfigured(true);
      setTgNotice(
        "Telegram bot connected and command menu published. Agents can type / in Telegram to see all commands, and link from My settings in the support desk."
      );
    } catch (err) {
      setTgError(
        err instanceof Error ? err.message : "Telegram connect failed. Try again."
      );
    } finally {
      setTgBusy(false);
    }
  }

  return (
    <section className="card min-w-0 max-w-full" aria-label="Customer support">
      <h2 className="font-extrabold text-cream">Customer support</h2>
      <p className="admin-help">Your support agents, their workload, every customer ticket and chat. Agents only see their own + unassigned tickets — never delivery details, wallet money or revenue.</p>
      <details className="admin-fold"><summary>How support routing works</summary><div className="admin-fold-body">
      <p className="text-[13px] leading-relaxed text-muted">Agents sign in at the standalone support page with their Support ID. Once an agent links Telegram, signing in on a new device also needs a 6-digit code the bot sends them — no authenticator app. New tickets are shared fairly: least-busy online agent first, so nobody is starved or overloaded. Offline agents get no new tickets. No reply in 15 minutes escalates and reassigns. Every action is logged with their Support ID.</p>
      </div></details>

      <div className="admin-panel bg-raised">
        <h3 className="font-extrabold text-cream">Telegram support bot</h3><p className="admin-help">Agents reply to tickets from Telegram. Connect once after adding the token.</p>
        <p className="mt-1 break-words text-sm leading-relaxed text-muted">
          {tgConfigured
            ? `@${tgUsername} token is saved. Tap Connect to register the webhook and publish the / command menu with Telegram — do this once after adding the token, and again only if the token ever changes.`
            : `Not connected yet. Add the TELEGRAM_BOT_TOKEN secret in Cloudflare — that is the only Telegram value needed — wait for the deploy to finish, then come back here and tap Connect.`}
        </p>
        {tgError && (
          <p className="field-error mt-3" role="alert">
            {tgError}
          </p>
        )}
        {tgNotice && (
          <p className="mt-3 text-sm font-bold text-success" role="status">
            {tgNotice}
          </p>
        )}
        <button
          type="button"
          className="btn-primary mt-3 min-h-12 w-full px-5 sm:w-auto"
          disabled={tgBusy}
          onClick={() => void connectTelegram()}
        >
          {tgBusy ? "Connecting…" : "Connect Telegram bot"}
        </button>
      </div>

      {setupPending ? (
        <p className="mt-4 text-sm leading-relaxed text-pending" role="status">
          Not set up yet — run{" "}
          <code className="font-mono font-bold text-cream">supabase/support.sql</code>{" "}
          once in the Supabase SQL Editor, then reload this page and create your
          first support agent below.
        </p>
      ) : null}
      {error && (
        <p className="field-error mt-3" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 text-sm font-bold text-success" role="status">
          {notice}
        </p>
      )}
      {temp && (
        <div className="mt-4 rounded-lg border border-accent/40 bg-accent/10 p-4" role="status">
          <p className="text-sm font-extrabold text-cream">
            Temporary password for {temp.agentId} — shown once
          </p>
          <p className="mt-2 break-all font-mono text-lg font-extrabold text-cream">
            {temp.password}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Give the agent their Support ID ({temp.agentId}) and this password.
            They must set their own password at first sign-in. Do not save or
            screenshot it anywhere public.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-ghost min-h-11 px-4 py-2"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(`${temp.agentId} / ${temp.password}`)
                  .then(() => setNotice("Copied Support ID + temporary password."))
                  .catch(() => {});
              }}
            >
              Copy ID + password
            </button>
            <button
              type="button"
              className="btn-ghost min-h-11 px-4 py-2"
              onClick={() => setTemp(null)}
            >
              I have saved it — hide
            </button>
          </div>
        </div>
      )}

      <h3 className="mt-4 font-extrabold text-cream">Add a support agent</h3><p className="admin-help">They get a Support ID (SUP-001, SUP-002…) and a temporary password shown once.</p>
      <form
        className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = await act({ action: "create", name, email });
          if (data?.agent) {
            setTemp({ agentId: data.agent.id, password: data.tempPassword });
            setName("");
            setEmail("");
          }
        }}
      >
        <div>
          <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-admin-name">
            Agent full name
          </label>
          <input
            id="sup-admin-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={80}
            disabled={setupPending}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="sup-admin-email">
            Agent email
          </label>
          <input
            id="sup-admin-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={setupPending}
          />
        </div>
        <div className="flex items-end">
          <button type="submit" className="btn-primary min-h-12 w-full px-5 sm:w-auto" disabled={busy || setupPending}>
            Create support
          </button>
        </div>
      </form>

      {loading ? (
        <p className="mt-5 text-sm text-muted">Loading support agents…</p>
      ) : agents.length === 0 ? (
        <p className="mt-5 text-sm text-muted">
          No support agents yet. Create the first one above — they get SUP-001.
        </p>
      ) : (
        <><h3 className="mt-4 font-extrabold text-cream">Agents ({agents.length})</h3><ul className="mt-2 space-y-2">
          {agents.map((a) => (
            <li
              key={a.id}
              className="admin-row flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 bg-raised"
            >
              <span className="font-mono font-extrabold text-cream">{a.id}</span>
              <span className="min-w-0">
                <span className="block truncate font-bold text-cream">{a.name}</span>
                <span className="block truncate text-xs text-muted">
                  {a.email}
                  {a.mustChangePassword ? " · temporary password not changed yet" : ""}
                  {a.totpEnabled ? " · 2FA on" : ""}
                  {a.lastLoginAt ? ` · last sign-in ${fmtDate(a.lastLoginAt)}` : " · never signed in"}
                </span>
              </span>
              <span
                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                  a.active
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-error/40 bg-error/10 text-error"
                }`}
              >
                {a.active ? "Active" : "Deactivated"}
              </span>
              <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${a.online === false ? "border-pending/40 bg-pending/10 text-pending" : "border-success/30 bg-success/10 text-success"}`}>
                {a.online === false ? "Offline" : "Online"}{a.telegramLinked ? " · Telegram linked" : " · Telegram not linked"}
              </span>
              {(() => { const w = workload.find((x) => x.agentId === a.id); return w ? (
                <span className="w-full text-xs leading-relaxed text-muted">
                  Workload: <strong className="text-cream">{w.openLoad} open</strong> · assigned {w.assigned7d} in 7 days / {w.assignedTotal} total · resolved {w.resolved7d} in 7 days / {w.resolvedTotal} total · {w.repliesTotal} replies
                  {w.lastAssignedAt ? ` · last assigned ${fmtDate(w.lastAssignedAt)}` : " · never assigned"}
                  {` · offline ${w.offlineCount} time(s), ${w.offlineMinutesTotal} min total`}
                  {w.offlineSince ? ` · offline since ${fmtDate(w.offlineSince)}` : ""}
                </span>) : null; })()}
              <span className="ml-auto flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-ghost min-h-11 px-3 py-2 text-sm"
                  disabled={busy}
                  onClick={async () => {
                    const data = await act({ action: "reset-password", agentId: a.id });
                    if (data?.agent)
                      setTemp({ agentId: data.agent.id, password: data.tempPassword });
                  }}
                >
                  Reset password
                </button>
                {a.telegramLinked && (
                  <button
                    type="button"
                    className="btn-ghost min-h-11 px-3 py-2 text-sm"
                    disabled={busy}
                    onClick={() =>
                      void act({ action: "unlink-telegram", agentId: a.id }).then((data) => {
                        if (data) setNotice(`${a.id} Telegram unlinked — bot access removed. They can re-link in the desk.`);
                      })
                    }
                  >
                    Unlink Telegram
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost min-h-11 px-3 py-2 text-sm"
                  disabled={busy}
                  onClick={() =>
                    void act({ action: "force-logout", agentId: a.id }).then((data) => {
                      if (data) setNotice(`${a.id} signed out everywhere — next sign-in needs password + Telegram code on a new device.`);
                    })
                  }
                >
                  Force logout
                </button>
                <button
                  type="button"
                  className={`btn-ghost min-h-11 px-3 py-2 text-sm ${a.active ? "text-error" : ""}`}
                  disabled={busy}
                  onClick={() =>
                    void act({
                      action: a.active ? "deactivate" : "reactivate",
                      agentId: a.id,
                    }).then((data) => {
                      if (data)
                        setNotice(
                          a.active
                            ? `${a.id} deactivated — they are signed out and blocked.`
                            : `${a.id} reactivated.`
                        );
                    })
                  }
                >
                  {a.active ? "Deactivate" : "Reactivate"}
                </button>
              </span>
            </li>
          ))}
        </ul></>
      )}

      <p className="admin-help mt-2">Workload per agent is shown on each agent card above — spot anyone offline too long, overloaded, or not resolving.</p>
      <details className="admin-fold" open={tickets.some((t) => t.status !== "resolved")}>
        <summary>All tickets — {tickets.filter((t) => t.status !== "resolved").length} open / {tickets.length} total</summary>
        <div className="admin-fold-body">
      {tickets.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No support tickets yet.</p>
      ) : (
        <ul className="space-y-2">
          {tickets.slice(0, 30).map((t) => (
            <li
              key={t.ref}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line p-3.5 text-sm"
            >
              <span className="font-mono font-bold text-cream">{t.ref}</span>
              <span className="inline-flex rounded-full border border-line bg-raised px-2 py-0.5 text-[11px] font-extrabold capitalize text-cream">
                {t.status}
              </span>
              {t.escalated && (
                <span className="inline-flex rounded-full border border-error/40 bg-error/10 px-2 py-0.5 text-[11px] font-extrabold text-error">
                  Escalated
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-cream">{t.subject}</span>
                <span className="block truncate text-xs text-muted">
                  {t.customerName} · {t.customerEmail} · {fmtDate(t.lastMessageAt)}
                </span>
              </span>
              <button
                type="button"
                className="btn-ghost min-h-11 px-3 py-2 text-sm"
                disabled={busy}
                onClick={async () => {
                  try {
                    const res = await fetch(`/api/admin/support?ticket=${encodeURIComponent(t.ref)}`);
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(data.error || "Could not load chat.");
                    setThread({ ref: t.ref, messages: data.messages ?? [] });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not load chat.");
                  }
                }}
              >
                View chat
              </button>
              <select
                className="input min-h-11 w-auto py-2"
                aria-label={`Assign ${t.ref}`}
                value={t.assignedAgentId ?? ""}
                disabled={busy}
                onChange={(e) =>
                  void act({
                    action: "assign",
                    ticketRef: t.ref,
                    agentId: e.target.value || null,
                  }).then((data) => {
                    if (data) setNotice(`${t.ref} assignment updated.`);
                  })
                }
              >
                <option value="">Unassigned</option>
                {agents
                  .filter((a) => a.active)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} · {a.name}
                    </option>
                  ))}
              </select>
            </li>
          ))}
        </ul>
      )}

      </div></details>

      {thread && (
        <div className="admin-panel bg-raised">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-extrabold text-cream">Chat · {thread.ref}</h3>
            <button type="button" className="btn-ghost ml-auto min-h-11 px-4 py-2 text-sm" onClick={() => setThread(null)}>
              Close chat
            </button>
          </div>
          {thread.messages.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No messages yet.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {thread.messages.map((m) => (
                <li key={m.id} className="min-w-0 rounded-lg border border-line bg-surface p-3.5">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-muted">
                    {m.internal ? "Internal note · " : ""}{m.senderName || m.senderType}
                    {m.agentId ? ` (${m.agentId})` : ""} · {fmtDate(m.createdAt)}
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-cream">{m.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <details className="admin-fold"><summary>Support audit log ({audit.length})</summary><div className="admin-fold-body">
      <p className="admin-help">Latest actions by every Support ID, admin and customers — sign-ins, replies, assignments, linking.</p>
      {audit.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No audit entries yet.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {audit.slice(0, 50).map((e, i) => (
            <li key={`${e.createdAt}-${i}`} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border border-line p-3.5 text-sm">
              <span className="font-mono font-bold text-cream">{e.actor}</span>
              <span className="font-semibold text-cream">{e.action.replace(/_/g, " ")}</span>
              {e.ticketRef && <span className="font-mono text-xs text-muted">{e.ticketRef}</span>}
              {e.details && <span className="min-w-0 break-words text-muted">{e.details}</span>}
              <span className="ml-auto text-xs text-muted">{fmtDate(e.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      </div></details>
    </section>
  );
}