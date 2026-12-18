"use client";
import { useEffect, useState } from "react";

interface Status {
  configured: boolean; username: string; ready: boolean | null;
  errorCode: string | null; linked: boolean; alertsEnabled: boolean;
  linkedAt: string | null;
}

export default function AdminTelegramPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const load = async () => {
    const res = await fetch("/api/admin/telegram-bot", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setStatus(await res.json());
  };
  useEffect(() => { void load(); }, []);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action); setError(""); setMessage("");
    try {
      const res = await fetch("/api/admin/telegram-bot", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || "Failed. Try again."); return; }
      if (action === "connect") setMessage("Connected. Telegram webhook and commands are registered.");
      if (action === "link-code") { setLinkUrl(json.url); setMessage("Link code ready (15 minutes). Tap Open admin bot, then type your admin password and authenticator code in Telegram."); }
      if (action === "unlink") { setLinkUrl(""); setMessage("Admin Telegram unlinked."); }
      if (action === "alerts") setMessage(`Instant alerts ${extra.enabled ? "ON" : "OFF"}.`);
      await load();
    } catch { setError("Network error. Try again."); }
    finally { setBusy(""); }
  };

  return (
    <section className="card mt-6 min-w-0 max-w-full scroll-mt-32 p-5 sm:p-6" aria-label="Admin Telegram bot">
      <h2 className="text-lg font-extrabold tracking-tight text-cream">Admin Telegram bot</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Run the dashboard from Telegram: revenue, sellers, orders, stock, data &amp; airtime,
        support and instant alerts. Owner only — linking needs your admin password and
        authenticator code. Refunds, product delete and price changes stay on this website.
      </p>
      {!status ? (
        <p className="mt-4 text-sm text-muted">Checking setup…</p>
      ) : (
        <>
          <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted">
            <li>{status.configured ? "✓" : "○"} Bot token saved in Cloudflare
              {status.configured ? "" : <> — add <code className="font-mono font-bold text-cream">ADMIN_TELEGRAM_BOT_TOKEN</code> as a Secret, plus <code className="font-mono font-bold text-cream">ADMIN_TELEGRAM_BOT_USERNAME</code> and <code className="font-mono font-bold text-cream">ADMIN_TELEGRAM_WEBHOOK_SECRET</code></>}</li>
            <li>{status.ready ? "✓" : "○"} Database ready
              {status.ready ? "" : <> — run <code className="font-mono font-bold text-cream">supabase/admin-telegram.sql</code> once in Supabase</>}</li>
            <li>{status.linked ? "✓" : "○"} Your Telegram {status.linked ? "linked" : "not linked yet"}
              {status.linked ? ` · alerts ${status.alertsEnabled ? "ON" : "OFF"}` : ""}</li>
            <li>Bot: <span className="font-bold text-cream">@{status.username}</span></li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-primary px-5 py-2.5" disabled={busy !== "" || !status.configured}
              onClick={() => void act("connect")}>
              {busy === "connect" ? "Connecting…" : "Connect admin bot"}
            </button>
            <button type="button" className="btn-ghost px-5 py-2.5" disabled={busy !== "" || !status.configured || status.ready === false}
              onClick={() => void act("link-code")}>
              {busy === "link-code" ? "Generating…" : status.linked ? "Link a different Telegram" : "Generate link code"}
            </button>
            {status.linked && (
              <>
                <button type="button" className="btn-ghost px-5 py-2.5" disabled={busy !== ""}
                  onClick={() => void act("alerts", { enabled: !status.alertsEnabled })}>
                  Turn alerts {status.alertsEnabled ? "OFF" : "ON"}
                </button>
                <button type="button" className="btn-ghost px-5 py-2.5" disabled={busy !== ""}
                  onClick={() => { if (window.confirm("Unlink admin Telegram? Alerts stop and that chat loses admin access.")) void act("unlink"); }}>
                  Unlink
                </button>
              </>
            )}
          </div>
          {linkUrl && (
            <p className="mt-4">
              <a href={linkUrl} target="_blank" rel="noreferrer" className="btn-primary inline-flex px-5 py-2.5">
                Open admin bot in Telegram
              </a>
              <span className="ml-3 text-xs text-muted">Code expires in 15 minutes. Do not share this link.</span>
            </p>
          )}
        </>
      )}
      {message && <p className="mt-4 text-sm font-semibold text-success" role="status">{message}</p>}
      {error && <p className="mt-4 text-sm font-semibold text-error" role="alert">{error}</p>}
    </section>
  );
}
