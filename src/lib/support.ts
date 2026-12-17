import { cookies } from "next/headers";
import { hmacHex, pbkdf2Hex, randomHex, timingSafeEqualStr } from "./crypto-util";
import {
  cleanEnv,
  isSupabaseConfigured,
  sbInsert,
  sbSelect,
  sbUpdate,
} from "./supabase";
import { verifyTotpCode } from "./totp";

/**
 * Customer support system (supabase/support.sql).
 *
 * - Admin creates agents in /ds-control: each gets a Support ID
 *   (SUP-001, SUP-002, ...) + a one-time temporary password shown
 *   once. Only a PBKDF2 hash + salt is stored.
 * - Agents sign in at the standalone /ds-support page (separate
 *   httpOnly session cookie, independent of customer + admin
 *   sessions). Temp-password agents must set their own password
 *   before anything else works. TOTP is optional per agent.
 * - Customers open tickets from /contact and follow/reply via a
 *   signed email link (/support/ticket/<ref>?token=...). Internal
 *   notes are never returned to the customer side.
 * - Agents get read-only order/VTU status. Delivery credentials,
 *   wallet liability, revenue and product editing are NOT exposed
 *   anywhere in this module or its APIs.
 * - Every action is audit-logged with the Support ID (or admin /
 *   customer). Details never contain passwords or secrets.
 *
 * Graceful setup-pending: with Supabase configured but support.sql
 * not run yet, reads report setupPending and writes fail with a
 * friendly 503. Demo mode (no Supabase) uses an in-memory store so
 * the whole flow can be smoke-tested locally.
 */

export type TicketStatus = "new" | "open" | "waiting" | "resolved";
export const TICKET_STATUSES: TicketStatus[] = ["new", "open", "waiting", "resolved"];

export interface SupportAgent {
  id: string; // SUP-001
  name: string;
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  telegramLinked: boolean;
  telegramUsername: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AgentRecord extends SupportAgent {
  passwordHash: string;
  passwordSalt: string;
  totpSecret: string | null;
  telegramChatId: string | null;
  telegramLinkCode: string | null;
  telegramLinkCodeExpiresAt: string | null;
}

export interface SupportTicket {
  ref: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  userId: string | null;
  orderRef: string;
  subject: string;
  status: TicketStatus;
  assignedAgentId: string | null;
  escalated: boolean;
  customerLastReadAt: string | null;
  agentLastReadAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
}

export interface SupportTicketSummary extends SupportTicket {
  lastPublicMessage: { body: string; senderType: string; createdAt: string } | null;
  unreadForCustomer: boolean;
  unreadForAgent: boolean;
}

export interface SupportMessage {
  id: string;
  ticketRef: string;
  senderType: "customer" | "agent" | "admin" | "system";
  senderName: string;
  agentId: string | null;
  body: string;
  internal: boolean;
  createdAt: string;
}

export class SupportError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const SUPPORT_SETUP_MESSAGE =
  "Support is being set up. Please message us on WhatsApp for now.";
const setupError = () => new SupportError(SUPPORT_SETUP_MESSAGE, 503);

const isSetupErr = (e: unknown) =>
  /support_|relation .* does not exist|could not find|schema cache/i.test(
    String((e as Error)?.message ?? e)
  );

/* ---------------- demo store (no Supabase) ---------------- */
const g = globalThis as any;
const demo = (g.__supportDb ??= {
  agents: [] as AgentRecord[],
  tickets: [] as SupportTicket[],
  messages: [] as SupportMessage[],
  audit: [] as any[],
  telegramMessages: [] as { chatId: string; messageId: number; ticketRef: string; agentId: string; createdAt: string }[],
  nextAgent: 1,
});

export const supportDemoMode = () => !isSupabaseConfigured();

/** True when support tables exist (or demo). For /api/health. */
export async function supportReady(): Promise<boolean | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    await sbSelect("support_agents", { select: "id", limit: "1" });
    return true;
  } catch {
    return false;
  }
}

/* ---------------- row mapping ---------------- */
const agentRow = (r: any): AgentRecord => ({
  id: r.id,
  name: r.name,
  email: r.email,
  active: r.active !== false,
  mustChangePassword: r.must_change_password === true,
  totpEnabled: Boolean(r.totp_secret),
  lastLoginAt: r.last_login_at ?? null,
  createdAt: r.created_at,
  telegramLinked: Boolean(r.telegram_chat_id),
  telegramUsername: r.telegram_username ?? null,
  passwordHash: r.password_hash,
  passwordSalt: r.password_salt,
  totpSecret: r.totp_secret ?? null,
  telegramChatId: r.telegram_chat_id != null ? String(r.telegram_chat_id) : null,
  telegramLinkCode: r.telegram_link_code ?? null,
  telegramLinkCodeExpiresAt: r.telegram_link_code_expires_at ?? null,
});
export const publicAgent = (a: AgentRecord): SupportAgent => ({
  id: a.id,
  name: a.name,
  email: a.email,
  active: a.active,
  mustChangePassword: a.mustChangePassword,
  totpEnabled: a.totpEnabled,
  telegramLinked: a.telegramLinked,
  telegramUsername: a.telegramUsername,
  lastLoginAt: a.lastLoginAt,
  createdAt: a.createdAt,
});
const ticketRow = (r: any): SupportTicket => ({
  ref: r.ref,
  customerName: r.customer_name,
  customerEmail: r.customer_email,
  customerPhone: r.customer_phone ?? "",
  userId: r.user_id ?? null,
  orderRef: r.order_ref ?? "",
  subject: r.subject,
  status: r.status,
  assignedAgentId: r.assigned_agent_id ?? null,
  escalated: r.escalated === true,
  customerLastReadAt: r.customer_last_read_at ?? null,
  agentLastReadAt: r.agent_last_read_at ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  lastMessageAt: r.last_message_at ?? r.updated_at ?? r.created_at,
});
const messageRow = (r: any): SupportMessage => ({
  id: String(r.id),
  ticketRef: r.ticket_ref,
  senderType: r.sender_type,
  senderName: r.sender_name ?? "",
  agentId: r.agent_id ?? null,
  body: r.body,
  internal: r.internal === true,
  createdAt: r.created_at,
});

/* ---------------- audit ---------------- */
export async function logSupportAudit(
  actor: string,
  action: string,
  ticketRef = "",
  details = ""
): Promise<void> {
  const entry = {
    actor: actor.slice(0, 40),
    action: action.slice(0, 80),
    ticket_ref: ticketRef.slice(0, 40),
    details: details.slice(0, 500),
  };
  if (!isSupabaseConfigured()) {
    demo.audit.unshift({ ...entry, created_at: new Date().toISOString() });
    return;
  }
  try {
    await sbInsert("support_audit", [entry], {}, "return=minimal");
  } catch {
    /* audit never blocks the action (incl. setup-pending) */
  }
}

/* ---------------- agents ---------------- */
async function hashPassword(password: string) {
  const salt = randomHex(16);
  return { salt, hash: await pbkdf2Hex(password, salt) };
}

/** Readable one-time password, e.g. "Ds-7f3a-9c21-e8b4". Shown once. */
export const generateTempPassword = () =>
  `Ds-${randomHex(2)}-${randomHex(2)}-${randomHex(2)}`;

export async function listAgents(): Promise<{
  agents: SupportAgent[];
  setupPending: boolean;
}> {
  if (!isSupabaseConfigured())
    return { agents: demo.agents.map(publicAgent), setupPending: false };
  try {
    const rows = await sbSelect("support_agents", {
      select: "*",
      order: "created_at.asc",
    });
    return { agents: rows.map((r: any) => publicAgent(agentRow(r))), setupPending: false };
  } catch (e) {
    if (isSetupErr(e)) return { agents: [], setupPending: true };
    throw e;
  }
}

async function findAgentRecord(identifier: string): Promise<AgentRecord | null> {
  const idf = identifier.trim();
  if (!idf) return null;
  if (!isSupabaseConfigured()) {
    const lower = idf.toLowerCase();
    return (
      demo.agents.find(
        (a: AgentRecord) => a.id.toLowerCase() === lower || a.email === lower
      ) ?? null
    );
  }
  try {
    const byId = await sbSelect("support_agents", {
      select: "*",
      id: `eq.${idf.toUpperCase()}`,
      limit: "1",
    });
    if (byId[0]) return agentRow(byId[0]);
    const pattern = idf.toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const byEmail = await sbSelect("support_agents", {
      select: "*",
      email: `ilike.${pattern}`,
      limit: "1",
    });
    return byEmail[0] ? agentRow(byEmail[0]) : null;
  } catch (e) {
    if (isSetupErr(e)) throw setupError();
    throw e;
  }
}

export async function createAgent(input: {
  name: string;
  email: string;
}): Promise<{ agent: SupportAgent; tempPassword: string }> {
  const name = input.name.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase();
  if (!name) throw new SupportError("Enter the support person's name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new SupportError("Enter a valid email address.");
  const existing = await findAgentRecord(email).catch((e) => {
    if (e instanceof SupportError) throw e;
    return null;
  });
  if (existing)
    throw new SupportError(`That email already belongs to ${existing.id}.`, 409);

  const tempPassword = generateTempPassword();
  const { salt, hash } = await hashPassword(tempPassword);

  if (!isSupabaseConfigured()) {
    const record: AgentRecord = {
      id: `SUP-${String(demo.nextAgent++).padStart(3, "0")}`,
      name,
      email,
      active: true,
      mustChangePassword: true,
      totpEnabled: false,
      telegramLinked: false,
      telegramUsername: null,
      telegramChatId: null,
      telegramLinkCode: null,
      telegramLinkCodeExpiresAt: null,
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
      totpSecret: null,
    };
    demo.agents.push(record);
    await logSupportAudit("admin", "agent_created", "", `${record.id} ${email}`);
    return { agent: publicAgent(record), tempPassword };
  }
  try {
    // id defaults from support_agent_seq -> SUP-001, SUP-002, ...
    const rows = await sbInsert("support_agents", [
      {
        name,
        email,
        password_hash: hash,
        password_salt: salt,
        must_change_password: true,
        active: true,
      },
    ]);
    const record = agentRow(rows[0]);
    await logSupportAudit("admin", "agent_created", "", `${record.id} ${email}`);
    return { agent: publicAgent(record), tempPassword };
  } catch (e) {
    if (isSetupErr(e)) throw setupError();
    if (/duplicate|unique/i.test(String((e as Error)?.message ?? e)))
      throw new SupportError("That email already has a support account.", 409);
    throw e;
  }
}

async function patchAgent(
  id: string,
  patch: Record<string, unknown>,
  demoPatch: Partial<AgentRecord>
): Promise<AgentRecord> {
  if (!isSupabaseConfigured()) {
    const record = demo.agents.find((a: AgentRecord) => a.id === id);
    if (!record) throw new SupportError("Support agent not found.", 404);
    Object.assign(record, demoPatch);
    return record;
  }
  try {
    const rows = await sbUpdate(
      "support_agents",
      { id: `eq.${id}` },
      { ...patch, updated_at: new Date().toISOString() }
    );
    if (!rows[0]) throw new SupportError("Support agent not found.", 404);
    return agentRow(rows[0]);
  } catch (e) {
    if (e instanceof SupportError) throw e;
    if (/telegram_|support_telegram/.test(String((e as Error)?.message ?? e)))
      throw new SupportError("Telegram support needs the updated supabase/support.sql run once in Supabase.", 503);
    if (isSetupErr(e)) throw setupError();
    throw e;
  }
}

export async function setAgentActive(
  id: string,
  active: boolean
): Promise<SupportAgent> {
  const record = await patchAgent(id, { active }, { active });
  await logSupportAudit(
    "admin",
    active ? "agent_reactivated" : "agent_deactivated",
    "",
    record.id
  );
  return publicAgent(record);
}

export async function resetAgentPassword(
  id: string
): Promise<{ agent: SupportAgent; tempPassword: string }> {
  const tempPassword = generateTempPassword();
  const { salt, hash } = await hashPassword(tempPassword);
  const record = await patchAgent(
    id,
    { password_hash: hash, password_salt: salt, must_change_password: true },
    { passwordHash: hash, passwordSalt: salt, mustChangePassword: true }
  );
  await logSupportAudit("admin", "agent_password_reset", "", record.id);
  return { agent: publicAgent(record), tempPassword };
}

/* ---------------- agent session ----------------
 * Cookie: "<SUP-ID>.<expiryMs>.<HMAC>" keyed by the agent's stored
 * password hash, so changing/resetting the password (or
 * deactivating, checked on every request) kills old sessions.
 * httpOnly + SameSite=Strict, <= 12h, independent of the customer
 * and admin cookies.
 */
export const SUPPORT_COOKIE = "ds_support";
export const SUPPORT_SESSION_MAX_AGE = 60 * 60 * 12;

async function signSession(record: AgentRecord, expiryMs: number) {
  const mac = await hmacHex(
    "SHA-256",
    record.passwordHash,
    `support-session:${record.id}:${expiryMs}`
  );
  return `${record.id}.${expiryMs}.${mac}`;
}

export async function supportCookieValue(record: AgentRecord): Promise<string> {
  return signSession(record, Date.now() + SUPPORT_SESSION_MAX_AGE * 1000);
}

export function supportCookieOptions(req: Request) {
  const url = new URL(req.url);
  const proto =
    req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const isLocalhost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/",
    maxAge: SUPPORT_SESSION_MAX_AGE,
    secure: proto === "https" || !isLocalhost,
  };
}

/** Signed-in agent record, or null. Deactivated agents are blocked. */
export async function getCurrentAgent(): Promise<AgentRecord | null> {
  const c = await cookies();
  const value = c.get(SUPPORT_COOKIE)?.value ?? "";
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [id, expiryRaw, mac] = parts;
  const expiryMs = Number(expiryRaw);
  if (!/^SUP-\d+$/i.test(id) || !Number.isFinite(expiryMs)) return null;
  if (expiryMs < Date.now()) return null;
  if (expiryMs > Date.now() + (SUPPORT_SESSION_MAX_AGE + 60) * 1000) return null;
  let record: AgentRecord | null;
  try {
    record = await findAgentRecord(id);
  } catch {
    return null; // setup-pending etc: treat as signed out
  }
  if (!record || !record.active) return null;
  const expected = await signSession(record, expiryMs);
  if (!timingSafeEqualStr(value, expected)) return null;
  void mac;
  return record;
}

export async function loginAgent(input: {
  identifier: string;
  password: string;
  code?: string;
}): Promise<AgentRecord> {
  const record = await findAgentRecord(input.identifier);
  // Same message for unknown id / wrong password / deactivated.
  const fail = async (reason: string) => {
    await logSupportAudit(
      record?.id ?? "unknown",
      "agent_login_failed",
      "",
      reason
    );
    throw new SupportError("Wrong Support ID/email or password.", 401);
  };
  if (!record) return fail("unknown identifier");
  if (!record.active) return fail("deactivated");
  const hash = await pbkdf2Hex(input.password, record.passwordSalt);
  if (!timingSafeEqualStr(hash, record.passwordHash)) return fail("password");
  if (record.totpSecret) {
    const ok = await verifyTotpCode(record.totpSecret, input.code ?? "");
    if (!ok) {
      await logSupportAudit(record.id, "agent_login_failed", "", "two-factor code");
      throw new SupportError(
        input.code
          ? "That 6-digit code is not valid. Check your authenticator app and try again."
          : "Enter the 6-digit code from your authenticator app.",
        401
      );
    }
  }
  const now = new Date().toISOString();
  try {
    await patchAgent(record.id, { last_login_at: now }, { lastLoginAt: now });
  } catch {
    /* last-login stamp is best-effort */
  }
  record.lastLoginAt = now;
  await logSupportAudit(
    record.id,
    "agent_login_success",
    "",
    record.totpSecret ? "password + two-factor" : "password only"
  );
  return record;
}

export async function changeAgentPassword(
  record: AgentRecord,
  currentPassword: string,
  newPassword: string
): Promise<AgentRecord> {
  const hash = await pbkdf2Hex(currentPassword, record.passwordSalt);
  if (!timingSafeEqualStr(hash, record.passwordHash))
    throw new SupportError("Current password is wrong.", 401);
  if (newPassword.length < 10)
    throw new SupportError("New password must be at least 10 characters.");
  if (newPassword === currentPassword)
    throw new SupportError("Choose a different password from the temporary one.");
  const next = await hashPassword(newPassword);
  const updated = await patchAgent(
    record.id,
    {
      password_hash: next.hash,
      password_salt: next.salt,
      must_change_password: false,
    },
    {
      passwordHash: next.hash,
      passwordSalt: next.salt,
      mustChangePassword: false,
    }
  );
  await logSupportAudit(record.id, "agent_password_changed");
  return updated;
}

export async function setAgentTotp(
  record: AgentRecord,
  secret: string | null
): Promise<AgentRecord> {
  const updated = await patchAgent(
    record.id,
    { totp_secret: secret },
    { totpSecret: secret, totpEnabled: Boolean(secret) }
  );
  await logSupportAudit(
    record.id,
    secret ? "agent_totp_enabled" : "agent_totp_disabled"
  );
  return updated;
}

/* ---------------- tickets ---------------- */
const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newTicketRef(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `TKT-${[...bytes].map((b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("")}`;
}

export async function createTicket(input: {
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  userId?: string | null;
  orderRef?: string;
  subject: string;
  message: string;
}): Promise<{ ticket: SupportTicket; message: SupportMessage }> {
  const now = new Date().toISOString();
  const base = {
    customerName: input.customerName.trim().slice(0, 80),
    customerEmail: input.customerEmail.trim().toLowerCase(),
    customerPhone: (input.customerPhone ?? "").trim().slice(0, 24),
    userId: input.userId ?? null,
    orderRef: (input.orderRef ?? "").trim().slice(0, 80),
    subject: input.subject.trim().slice(0, 140),
    status: "new" as TicketStatus,
    assignedAgentId: null,
    escalated: false,
    customerLastReadAt: now,
    agentLastReadAt: null,
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
  };
  const body = input.message.trim().slice(0, 4000);

  if (!isSupabaseConfigured()) {
    const ticket: SupportTicket = { ...base, ref: newTicketRef() };
    const message: SupportMessage = {
      id: randomHex(8),
      ticketRef: ticket.ref,
      senderType: "customer",
      senderName: ticket.customerName,
      agentId: null,
      body,
      internal: false,
      createdAt: now,
    };
    demo.tickets.unshift(ticket);
    demo.messages.push(message);
    await logSupportAudit("customer", "ticket_created", ticket.ref, ticket.subject);
    return { ticket, message };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = newTicketRef();
    try {
      const rows = await sbInsert("support_tickets", [
        {
          ref,
          customer_name: base.customerName,
          customer_email: base.customerEmail,
          customer_phone: base.customerPhone,
          user_id: base.userId,
          order_ref: base.orderRef,
          subject: base.subject,
          status: "new",
        },
      ]);
      const ticket = ticketRow(rows[0]);
      const msgRows = await sbInsert("support_messages", [
        {
          ticket_ref: ref,
          sender_type: "customer",
          sender_name: ticket.customerName,
          body,
          internal: false,
        },
      ]);
      await logSupportAudit("customer", "ticket_created", ref, ticket.subject);
      return { ticket, message: messageRow(msgRows[0]) };
    } catch (e) {
      if (isSetupErr(e)) throw setupError();
      if (/duplicate|unique/i.test(String((e as Error)?.message ?? e)) && attempt < 2)
        continue; // ref collision: mint another
      throw e;
    }
  }
  throw new SupportError("Could not create your ticket. Please try again.", 500);
}

export async function getTicket(ref: string): Promise<SupportTicket | null> {
  const clean = ref.trim().toUpperCase();
  if (!isSupabaseConfigured())
    return demo.tickets.find((t: SupportTicket) => t.ref === clean) ?? null;
  try {
    const rows = await sbSelect("support_tickets", {
      select: "*",
      ref: `eq.${clean}`,
      limit: "1",
    });
    return rows[0] ? ticketRow(rows[0]) : null;
  } catch (e) {
    if (isSetupErr(e)) throw setupError();
    throw e;
  }
}

export async function listTickets(opts: {
  status?: string;
  assignedAgentId?: string | null; // undefined = any, null = unassigned
  search?: string;
  limit?: number;
} = {}): Promise<{ tickets: SupportTicketSummary[]; setupPending: boolean }> {
  const limit = Math.min(200, Math.max(1, opts.limit ?? 100));
  const search = (opts.search ?? "").trim().toLowerCase();
  const matches = (t: SupportTicket) =>
    !search ||
    [t.ref, t.subject, t.customerName, t.customerEmail, t.orderRef]
      .join(" ")
      .toLowerCase()
      .includes(search);

  if (!isSupabaseConfigured()) {
    return {
      tickets: await summarizeTickets(demo.tickets
        .filter(
          (t: SupportTicket) =>
            (!opts.status || t.status === opts.status) &&
            (opts.assignedAgentId === undefined ||
              t.assignedAgentId === opts.assignedAgentId) &&
            matches(t)
        )
        .slice(0, limit)),
      setupPending: false,
    };
  }
  try {
    const q: Record<string, string> = {
      select: "*",
      order: "last_message_at.desc",
      limit: String(search ? 200 : limit),
    };
    if (opts.status && TICKET_STATUSES.includes(opts.status as TicketStatus))
      q.status = `eq.${opts.status}`;
    if (opts.assignedAgentId === null) q.assigned_agent_id = "is.null";
    else if (opts.assignedAgentId) q.assigned_agent_id = `eq.${opts.assignedAgentId}`;
    const rows = await sbSelect("support_tickets", q);
    return {
      tickets: await summarizeTickets(rows.map(ticketRow).filter(matches).slice(0, limit)),
      setupPending: false,
    };
  } catch (e) {
    if (isSetupErr(e)) return { tickets: [], setupPending: true };
    throw e;
  }
}

/** Thread messages. Customer view NEVER includes internal notes. */
export async function listMessages(
  ref: string,
  opts: { includeInternal: boolean }
): Promise<SupportMessage[]> {
  const clean = ref.trim().toUpperCase();
  if (!isSupabaseConfigured())
    return demo.messages.filter(
      (m: SupportMessage) =>
        m.ticketRef === clean && (opts.includeInternal || !m.internal)
    );
  try {
    const q: Record<string, string> = {
      select: "*",
      ticket_ref: `eq.${clean}`,
      order: "created_at.asc",
      limit: "500",
    };
    if (!opts.includeInternal) q.internal = "eq.false";
    const rows = await sbSelect("support_messages", q);
    return rows.map(messageRow);
  } catch (e) {
    if (isSetupErr(e)) throw setupError();
    throw e;
  }
}

async function patchTicket(
  ref: string,
  patch: Record<string, unknown>,
  demoPatch: Partial<SupportTicket>
): Promise<SupportTicket> {
  const now = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const ticket = demo.tickets.find((t: SupportTicket) => t.ref === ref);
    if (!ticket) throw new SupportError("Ticket not found.", 404);
    Object.assign(ticket, demoPatch, { updatedAt: now });
    return ticket;
  }
  try {
    let rows;
    try {
      rows = await sbUpdate(
        "support_tickets",
        { ref: `eq.${ref}` },
        { ...patch, updated_at: now }
      );
    } catch (e) {
      // Read-receipt columns arrive with the updated support.sql;
      // until it is re-run, retry without them so replies still work.
      if (!/customer_last_read_at|agent_last_read_at/.test(String((e as Error)?.message ?? e))) throw e;
      const { customer_last_read_at, agent_last_read_at, ...rest } = patch as any;
      void customer_last_read_at; void agent_last_read_at;
      rows = await sbUpdate("support_tickets", { ref: `eq.${ref}` }, { ...rest, updated_at: now });
    }
    if (!rows[0]) throw new SupportError("Ticket not found.", 404);
    return ticketRow(rows[0]);
  } catch (e) {
    if (e instanceof SupportError) throw e;
    if (isSetupErr(e)) throw setupError();
    throw e;
  }
}

export async function addMessage(input: {
  ticket: SupportTicket;
  senderType: SupportMessage["senderType"];
  senderName: string;
  agentId?: string | null;
  body: string;
  internal?: boolean;
  /** Status to move the ticket to (agent reply -> waiting,
   *  customer reply -> open). Internal notes keep the status. */
  nextStatus?: TicketStatus;
}): Promise<{ ticket: SupportTicket; message: SupportMessage }> {
  const now = new Date().toISOString();
  const body = input.body.trim().slice(0, 4000);
  if (!body) throw new SupportError("Write a message first.");
  const internal = input.internal === true;
  let message: SupportMessage;

  if (!isSupabaseConfigured()) {
    message = {
      id: randomHex(8),
      ticketRef: input.ticket.ref,
      senderType: input.senderType,
      senderName: input.senderName,
      agentId: input.agentId ?? null,
      body,
      internal,
      createdAt: now,
    };
    demo.messages.push(message);
  } else {
    try {
      const rows = await sbInsert("support_messages", [
        {
          ticket_ref: input.ticket.ref,
          sender_type: input.senderType,
          sender_name: input.senderName.slice(0, 80),
          agent_id: input.agentId ?? null,
          body,
          internal,
        },
      ]);
      message = messageRow(rows[0]);
    } catch (e) {
      if (isSetupErr(e)) throw setupError();
      throw e;
    }
  }

  // Read state: a public agent reply is unread for the customer
  // (their read marker stays behind); a customer reply is unread
  // for agents. Internal notes touch neither side's unread flag.
  const readPatch: Record<string, unknown> = internal
    ? { agent_last_read_at: now }
    : input.senderType === "customer"
      ? { customer_last_read_at: now }
      : { agent_last_read_at: now };
  const readDemo: Partial<SupportTicket> = internal
    ? { agentLastReadAt: now }
    : input.senderType === "customer"
      ? { customerLastReadAt: now }
      : { agentLastReadAt: now };
  const ticket = await patchTicket(
    input.ticket.ref,
    {
      last_message_at: now,
      ...readPatch,
      ...(input.nextStatus ? { status: input.nextStatus } : {}),
    },
    {
      lastMessageAt: now,
      ...readDemo,
      ...(input.nextStatus ? { status: input.nextStatus } : {}),
    }
  );
  return { ticket, message };
}

/** Attach last public message + unread flags; unread/new first. */
export async function summarizeTickets(
  tickets: SupportTicket[]
): Promise<SupportTicketSummary[]> {
  if (!tickets.length) return [];
  const refs = new Set(tickets.map((t) => t.ref));
  let messages: SupportMessage[] = [];
  if (!isSupabaseConfigured()) {
    messages = demo.messages.filter((m: SupportMessage) => refs.has(m.ticketRef) && !m.internal);
  } else {
    try {
      const rows = await sbSelect("support_messages", {
        select: "*",
        ticket_ref: `in.(${[...refs].join(",")})`,
        internal: "eq.false",
        order: "created_at.desc",
        limit: "500",
      });
      messages = rows.map(messageRow);
    } catch { messages = []; }
  }
  const lastByRef = new Map<string, SupportMessage>();
  for (const m of [...messages].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    if (!lastByRef.has(m.ticketRef)) lastByRef.set(m.ticketRef, m);
  const summaries = tickets.map((t) => {
    const last = lastByRef.get(t.ref) ?? null;
    const unreadForCustomer = Boolean(
      last && last.senderType !== "customer" &&
      (!t.customerLastReadAt || last.createdAt > t.customerLastReadAt)
    );
    const unreadForAgent = Boolean(
      t.status === "new" ||
      (last && last.senderType === "customer" &&
        (!t.agentLastReadAt || last.createdAt > t.agentLastReadAt))
    );
    return {
      ...t,
      lastPublicMessage: last
        ? { body: last.body, senderType: last.senderType, createdAt: last.createdAt }
        : null,
      unreadForCustomer,
      unreadForAgent,
    };
  });
  const rank = (t: SupportTicketSummary) =>
    t.unreadForAgent || t.unreadForCustomer ? 0 : t.status === "resolved" ? 2 : 1;
  return summaries.sort(
    (a, b) => rank(a) - rank(b) || b.lastMessageAt.localeCompare(a.lastMessageAt)
  );
}

/** Own tickets for a signed-in customer: account id OR account email. */
export async function listTicketsForCustomer(customer: {
  id: string;
  email: string;
}): Promise<{ tickets: SupportTicketSummary[]; setupPending: boolean }> {
  const email = customer.email.trim().toLowerCase();
  if (!isSupabaseConfigured()) {
    const mine = demo.tickets.filter(
      (t: SupportTicket) => t.userId === customer.id || t.customerEmail === email
    );
    return { tickets: await summarizeTickets(mine), setupPending: false };
  }
  try {
    const pattern = email.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const [byId, byEmail] = await Promise.all([
      sbSelect("support_tickets", {
        select: "*", user_id: `eq.${customer.id}`,
        order: "last_message_at.desc", limit: "100",
      }).catch(() => []),
      sbSelect("support_tickets", {
        select: "*", customer_email: `ilike.${pattern}`,
        order: "last_message_at.desc", limit: "100",
      }),
    ]);
    const seen = new Map<string, SupportTicket>();
    for (const r of [...byId, ...byEmail]) { const t = ticketRow(r); seen.set(t.ref, t); }
    return { tickets: await summarizeTickets([...seen.values()]), setupPending: false };
  } catch (e) {
    if (isSetupErr(e)) return { tickets: [], setupPending: true };
    throw e;
  }
}

export async function markTicketRead(
  ref: string,
  who: "customer" | "agent"
): Promise<void> {
  const now = new Date().toISOString();
  try {
    await patchTicket(
      ref.trim().toUpperCase(),
      who === "customer" ? { customer_last_read_at: now } : { agent_last_read_at: now },
      who === "customer" ? { customerLastReadAt: now } : { agentLastReadAt: now }
    );
  } catch { /* read receipts never block reading the thread */ }
}

export async function setTicketStatus(
  ref: string,
  status: TicketStatus
): Promise<SupportTicket> {
  return patchTicket(ref, { status }, { status });
}

export async function assignTicket(
  ref: string,
  agentId: string | null
): Promise<SupportTicket> {
  if (agentId) {
    const agent = await findAgentRecord(agentId);
    if (!agent) throw new SupportError("That Support ID does not exist.", 404);
    if (!agent.active)
      throw new SupportError(`${agent.id} is deactivated and cannot take tickets.`);
  }
  const ticket = await getTicket(ref);
  if (!ticket) throw new SupportError("Ticket not found.", 404);
  return patchTicket(
    ref,
    {
      assigned_agent_id: agentId,
      // Claiming a brand-new ticket moves it to open.
      ...(agentId && ticket.status === "new" ? { status: "open" } : {}),
    },
    {
      assignedAgentId: agentId,
      ...(agentId && ticket.status === "new"
        ? { status: "open" as TicketStatus }
        : {}),
    }
  );
}

export async function escalateTicket(ref: string): Promise<SupportTicket> {
  return patchTicket(
    ref,
    { escalated: true, status: "open" },
    { escalated: true, status: "open" }
  );
}


/* ---------------- Telegram linking ----------------
 * One bot, many agents. Each agent self-links from the desk:
 * a one-time code (15 min) is opened as t.me/<bot>?start=<code>;
 * the webhook exchanges it for that agent's Telegram chat id.
 * Deactivated agents are blocked everywhere below.
 */
export const TELEGRAM_LINK_CODE_TTL_MS = 15 * 60_000;

export async function generateTelegramLinkCode(
  record: AgentRecord
): Promise<{ code: string; expiresAt: string }> {
  if (!record.active) throw new SupportError("This Support ID is deactivated.", 403);
  const code = `link_${randomHex(12)}`;
  const expiresAt = new Date(Date.now() + TELEGRAM_LINK_CODE_TTL_MS).toISOString();
  await patchAgent(
    record.id,
    { telegram_link_code: code, telegram_link_code_expires_at: expiresAt },
    { telegramLinkCode: code, telegramLinkCodeExpiresAt: expiresAt }
  );
  await logSupportAudit(record.id, "telegram_link_code_created");
  return { code, expiresAt };
}

export async function unlinkTelegram(record: AgentRecord): Promise<SupportAgent> {
  const updated = await patchAgent(
    record.id,
    {
      telegram_chat_id: null,
      telegram_username: null,
      telegram_link_code: null,
      telegram_link_code_expires_at: null,
    },
    {
      telegramChatId: null,
      telegramUsername: null,
      telegramLinked: false,
      telegramLinkCode: null,
      telegramLinkCodeExpiresAt: null,
    }
  );
  await logSupportAudit(record.id, "telegram_unlinked");
  return publicAgent(updated);
}

async function findAgentByField(
  field: string,
  value: string,
  demoPick: (a: AgentRecord) => string | null
): Promise<AgentRecord | null> {
  if (!isSupabaseConfigured())
    return demo.agents.find((a: AgentRecord) => demoPick(a) === value) ?? null;
  try {
    const rows = await sbSelect("support_agents", {
      select: "*",
      [field]: `eq.${value}`,
      limit: "1",
    });
    return rows[0] ? agentRow(rows[0]) : null;
  } catch (e) {
    if (/telegram_/.test(String((e as Error)?.message ?? e))) return null;
    if (isSetupErr(e)) throw setupError();
    throw e;
  }
}

export const findAgentByTelegramChat = (chatId: string) =>
  findAgentByField("telegram_chat_id", chatId, (a) => a.telegramChatId);

/** Exchange a one-time link code for a Telegram chat. Single use. */
export async function linkTelegramByCode(input: {
  code: string;
  chatId: string;
  username?: string | null;
}): Promise<AgentRecord> {
  const code = input.code.trim();
  if (!/^link_[a-f0-9]{24}$/.test(code))
    throw new SupportError("That link code is not valid. Generate a fresh one in My settings.", 400);
  const record = await findAgentByField(
    "telegram_link_code",
    code,
    (a) => a.telegramLinkCode
  );
  if (!record)
    throw new SupportError("That link code is not valid or was already used. Generate a fresh one in My settings.", 400);
  if (!record.active)
    throw new SupportError("This Support ID is deactivated, so Telegram cannot be linked.", 403);
  if (
    !record.telegramLinkCodeExpiresAt ||
    new Date(record.telegramLinkCodeExpiresAt).getTime() < Date.now()
  )
    throw new SupportError("That link code has expired. Generate a fresh one in My settings.", 400);
  const other = await findAgentByTelegramChat(input.chatId);
  if (other && other.id !== record.id)
    throw new SupportError(
      `This Telegram is already linked to ${other.id}. Unlink it there first.`,
      409
    );
  const username = (input.username ?? "").replace(/^@/, "").slice(0, 64) || null;
  try {
    const updated = await patchAgent(
      record.id,
      {
        telegram_chat_id: input.chatId,
        telegram_username: username,
        telegram_link_code: null,
        telegram_link_code_expires_at: null,
      },
      {
        telegramChatId: input.chatId,
        telegramUsername: username,
        telegramLinked: true,
        telegramLinkCode: null,
        telegramLinkCodeExpiresAt: null,
      }
    );
    await logSupportAudit(record.id, "telegram_linked", "", username ? `@${username}` : "");
    return updated;
  } catch (e) {
    if (/duplicate|unique/i.test(String((e as Error)?.message ?? e)))
      throw new SupportError("This Telegram is already linked to another Support ID. Unlink it there first.", 409);
    throw e;
  }
}

/** Active agents who can receive Telegram notifications. */
export async function listTelegramLinkedAgents(): Promise<AgentRecord[]> {
  if (!isSupabaseConfigured())
    return demo.agents.filter((a: AgentRecord) => a.active && a.telegramChatId);
  try {
    const rows = await sbSelect("support_agents", {
      select: "*",
      active: "eq.true",
      telegram_chat_id: "not.is.null",
      order: "created_at.asc",
    });
    return rows.map(agentRow).filter((a) => a.active && a.telegramChatId);
  } catch {
    return []; // columns not added yet / setup pending: notify nobody
  }
}

/* Bot message -> ticket mapping, so an agent replying to a bot
 * notification in Telegram lands on the right ticket. */
export async function recordTelegramMessage(input: {
  chatId: string;
  messageId: number;
  ticketRef: string;
  agentId: string;
}): Promise<void> {
  const entry = { ...input, createdAt: new Date().toISOString() };
  if (!isSupabaseConfigured()) {
    demo.telegramMessages = demo.telegramMessages.filter(
      (m: any) => !(m.chatId === input.chatId && m.messageId === input.messageId)
    );
    demo.telegramMessages.push(entry);
    return;
  }
  try {
    await sbInsert(
      "support_telegram_messages",
      [{
        chat_id: input.chatId,
        message_id: input.messageId,
        ticket_ref: input.ticketRef,
        agent_id: input.agentId,
      }],
      { on_conflict: "chat_id,message_id" },
      "resolution=merge-duplicates,return=minimal"
    );
  } catch {
    /* mapping is best-effort; reply routing falls back to commands */
  }
}

export async function findTelegramMessage(
  chatId: string,
  messageId: number
): Promise<{ ticketRef: string; agentId: string } | null> {
  if (!isSupabaseConfigured()) {
    const m = demo.telegramMessages.find(
      (x: any) => x.chatId === chatId && x.messageId === messageId
    );
    return m ? { ticketRef: m.ticketRef, agentId: m.agentId } : null;
  }
  try {
    const rows = await sbSelect("support_telegram_messages", {
      select: "*",
      chat_id: `eq.${chatId}`,
      message_id: `eq.${messageId}`,
      limit: "1",
    });
    return rows[0]
      ? { ticketRef: rows[0].ticket_ref, agentId: rows[0].agent_id }
      : null;
  } catch {
    return null;
  }
}

/* ---------------- customer ticket link token ----------------
 * Signed with a server-only secret already in the environment, so
 * no new env var is needed. The token only opens that one ticket
 * thread (read + reply); internal notes stay hidden regardless.
 */
const demoTokenSecret = randomHex(32);
const tokenSecret = () =>
  cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY) ||
  cleanEnv(process.env.ADMIN_PASSWORD) ||
  demoTokenSecret;

export async function ticketToken(ticket: SupportTicket): Promise<string> {
  const mac = await hmacHex(
    "SHA-256",
    tokenSecret(),
    `support-ticket:${ticket.ref}:${ticket.customerEmail.toLowerCase()}`
  );
  return mac.slice(0, 40);
}

export async function verifyTicketToken(
  ticket: SupportTicket,
  token: unknown
): Promise<boolean> {
  if (typeof token !== "string" || token.length < 20) return false;
  return timingSafeEqualStr(token.trim(), await ticketToken(ticket));
}

export async function ticketUrl(
  origin: string,
  ticket: SupportTicket
): Promise<string> {
  const base = (origin || cleanEnv(process.env.NEXT_PUBLIC_SITE_URL)).replace(/\/+$/, "");
  return `${base}/support/ticket/${ticket.ref}?token=${await ticketToken(ticket)}`;
}
