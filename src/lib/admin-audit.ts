import { isSupabaseConfigured, sbInsert, sbSelect } from "./supabase";
import { clientIp } from "./rate-limit";
import { toHex } from "./crypto-util";

/**
 * Admin audit log — who did what in the dashboard, and login
 * attempts. Rows go to the `admin_audit_log` table
 * (supabase/admin-audit.sql, service-role only). Everything here
 * is best-effort and graceful: before the SQL is run (or in demo
 * mode) logging silently no-ops and the dashboard shows a
 * "run the SQL" note — audit must never break admin work.
 *
 * Privacy: IPs are stored only as SHA-256 hashes. Details must
 * NEVER contain secrets — no stock credentials, passwords, TOTP
 * secrets/codes, or API keys. Callers pass names/slugs/counts only.
 */

export interface AuditEntry {
  id?: number;
  created_at?: string;
  action: string;
  details: string;
}

async function hashIp(req: Request): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(clientIp(req))
  );
  return toHex(digest).slice(0, 32);
}

export async function logAdminAudit(
  req: Request,
  action: string,
  details = ""
): Promise<void> {
  await logAdminAuditEvent(action, details, await hashIp(req).catch(() => ""));
}

/** Audit without an HTTP request (admin Telegram bot actions).
 * Details must never contain secrets/codes/bank details. */
export async function logAdminAuditEvent(
  action: string,
  details = "",
  ipHash = ""
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    await sbInsert(
      "admin_audit_log",
      [{
        action: action.slice(0, 80),
        details: details.slice(0, 500),
        ip_hash: ipHash.slice(0, 64),
      }],
      {},
      "return=minimal"
    );
  } catch {
    /* table missing / transient — audit never blocks the action */
  }
}

/** Recent entries for the dashboard; null = table not set up yet. */
export async function listAdminAudit(limit = 30): Promise<AuditEntry[] | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const rows = await sbSelect<AuditEntry>("admin_audit_log", {
      select: "id,created_at,action,details",
      order: "created_at.desc",
      limit: String(Math.min(100, Math.max(1, limit))),
    });
    return Array.isArray(rows) ? rows : [];
  } catch {
    return null;
  }
}
