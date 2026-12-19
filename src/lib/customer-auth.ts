import { pbkdf2Hex, randomHex, timingSafeEqualStr } from "./crypto-util";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cleanEnv, isSupabaseConfigured } from "./supabase";

/**
 * CUSTOMER ACCOUNTS — server-only.
 * --------------------------------
 * Production: Supabase Auth (GoTrue) REST API, called from the server
 * with the existing SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY env vars.
 * The key is never exported and never reaches the browser; the browser
 * only ever holds httpOnly session cookies set by our API routes.
 * Orders are linked to accounts purely by email address (createOrder
 * lowercases it), so no schema change is needed. Browsing and ordering
 * require sign-in (see requireCustomer); any older guest orders placed
 * with the same email still appear in /account after sign-up.
 *
 * Signup does NOT use the public /signup endpoint and never sends a
 * confirmation email: the server creates the user through the GoTrue
 * Admin API with email_confirm:true, then immediately logs them in
 * with a password grant (see supabaseSignup). Because of that, the
 * Supabase dashboard "Confirm email" setting no longer blocks or
 * delays registration — but it should still be turned OFF, so no
 * other/future signup path can silently reintroduce confirmation
 * emails (and the email rate limits that come with them).
 *
 * Demo mode (Supabase env absent): accounts live in an in-memory map
 * on globalThis (salted PBKDF2 password hashes only — never plaintext)
 * and reset on restart, mirroring the demo data store.
 *
 * Cookies:
 *  - ds_access  httpOnly Supabase access token, maxAge = expires_in
 *  - ds_refresh httpOnly Supabase refresh token, maxAge 30 days
 *  - ds_demo    httpOnly demo session token (demo mode only)
 *  - ds_user    NOT httpOnly, email only. UI hint for header/checkout
 *               prefill. NEVER trusted for authorization — always
 *               validate via getCurrentCustomer() / GET /api/auth/me.
 */

export interface Customer {
  /**
   * Stable account id. Production: the Supabase Auth user id (UUID).
   * Demo: deterministic `demo:<email>`, so the same demo account
   * keeps the same id across restarts. Use this — not email — as the
   * key for anything account-owned (wallet, etc.); email remains the
   * link for order history.
   */
  id: string;
  email: string;
  name?: string;
  phone?: string;
  /** Profile picture URL (user_metadata.avatar_url), if set. */
  avatarUrl?: string;
}

/** Form field an auth error belongs to, for inline display. */
export type AuthField = "name" | "email" | "phone" | "password" | "pin" | "turnstile" | "form";

export type AuthResult =
  // needsConfirmation is kept in the type for caller compatibility
  // only: signup auto-logs-in and NEVER returns it as true anymore.
  | { ok: true; user: Customer; needsConfirmation?: false }
  | { ok: false; error: string; status: number; field?: AuthField };

export const DS_ACCESS_COOKIE = "ds_access";
export const DS_REFRESH_COOKIE = "ds_refresh";
export const DS_DEMO_COOKIE = "ds_demo";
export const DS_USER_COOKIE = "ds_user";

const REFRESH_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export const isDemoAuth = () => !isSupabaseConfigured();

export const normalizeEmail = (v: unknown): string =>
  typeof v === "string" ? v.trim().toLowerCase() : "";

export const isValidEmail = (email: string): boolean =>
  email.length > 0 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Only allow internal redirect targets (no open redirects). */
export function safeNextPath(next: unknown, fallback = "/account"): string {
  if (typeof next !== "string") return fallback;
  const n = next.trim();
  if (!n.startsWith("/") || n.startsWith("//") || n.startsWith("/\\")) return fallback;
  // Never bounce back into auth pages/API (redirect loops).
  const path = n.split(/[?#]/)[0];
  if (path === "/login" || path === "/signup" || path.startsWith("/api/")) return fallback;
  return n;
}

/* ============================================================
 * Cookies (set/clear only from route handlers / server actions —
 * Next.js forbids cookies().set() in server components)
 * ============================================================ */

/**
 * Secure cookies on HTTPS (production on Netlify), but not on plain-http
 * localhost — browsers refuse to send Secure cookies over http, which
 * would silently break login in local production testing.
 */
const cookieBase = async () => {
  let secure = process.env.NODE_ENV === "production";
  try {
    const h = await headers();
    const proto = h.get("x-forwarded-proto");
    const host = h.get("host") || "";
    if (proto) secure = proto.split(",")[0].trim() === "https";
    else if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) secure = false;
  } catch { /* outside request context: keep production default */ }
  return { sameSite: "lax" as const, path: "/", secure };
};

async function setSessionCookies(
  session: { access_token: string; refresh_token: string; expires_in?: number },
  email: string
) {
  const c = await cookies();
  const expiresIn =
    typeof session.expires_in === "number" && session.expires_in > 0
      ? Math.floor(session.expires_in)
      : 3600;
  c.set(DS_ACCESS_COOKIE, session.access_token, {
    ...(await cookieBase()), httpOnly: true, maxAge: expiresIn,
  });
  c.set(DS_REFRESH_COOKIE, session.refresh_token, {
    ...(await cookieBase()), httpOnly: true, maxAge: REFRESH_MAX_AGE,
  });
  c.set(DS_USER_COOKIE, email, {
    ...(await cookieBase()), httpOnly: false, maxAge: REFRESH_MAX_AGE,
  });
}

async function setDemoCookies(token: string, email: string) {
  const c = await cookies();
  c.set(DS_DEMO_COOKIE, token, { ...(await cookieBase()), httpOnly: true, maxAge: REFRESH_MAX_AGE });
  c.set(DS_USER_COOKIE, email, { ...(await cookieBase()), httpOnly: false, maxAge: REFRESH_MAX_AGE });
}

export async function clearAuthCookies() {
  const c = await cookies();
  for (const name of [DS_ACCESS_COOKIE, DS_REFRESH_COOKIE, DS_DEMO_COOKIE, DS_USER_COOKIE])
    c.set(name, "", { ...(await cookieBase()), httpOnly: name !== DS_USER_COOKIE, maxAge: 0 });
}

/** True when a refresh cookie exists (access cookie may have expired). */
export async function hasRefreshCookie(): Promise<boolean> {
  if (isDemoAuth()) return false;
  const c = await cookies();
  return Boolean(c.get(DS_REFRESH_COOKIE)?.value);
}

/* ============================================================
 * Supabase Auth (GoTrue) REST
 * Key handling mirrors src/lib/supabase.ts: new-style sb_secret_ keys
 * go in the `apikey` header ONLY (they are not JWTs); legacy eyJ
 * service_role keys also get `Authorization: Bearer <key>`. For
 * user-scoped calls (/user, /logout) the Bearer is the USER's access
 * token instead.
 * ============================================================ */

const supabaseUrl = () =>
  cleanEnv(process.env.SUPABASE_URL).replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const serviceKey = () => cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

interface GoTrueResponse {
  status: number;
  json: any;
}

async function gotrue(
  path: string,
  opts: { method?: "GET" | "POST" | "PUT"; body?: unknown; accessToken?: string } = {}
): Promise<GoTrueResponse> {
  const key = serviceKey();
  const isNewStyleKey = key.startsWith("sb_secret_") || key.startsWith("sb_publishable_");
  const res = await fetch(`${supabaseUrl()}/auth/v1/${path}`, {
    method: opts.method ?? "POST",
    headers: {
      apikey: key,
      ...(opts.accessToken
        ? { Authorization: `Bearer ${opts.accessToken}` }
        : isNewStyleKey
          ? {}
          : { Authorization: `Bearer ${key}` }),
      "Content-Type": "application/json",
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: any = null;
  if (text) {
    try { json = JSON.parse(text); } catch { /* non-JSON error body */ }
  }
  return { status: res.status, json };
}

const gotrueErrorMessage = (json: any): string =>
  String(json?.msg || json?.message || json?.error_description || json?.error || "");

/**
 * Build a Customer from a GoTrue user object. Returns null when the
 * object lacks a usable id or email — callers must treat that as an
 * auth failure rather than inventing an unstable id.
 */
function customerFromGoTrueUser(
  user: any, fallbackEmail: string, fallbackName?: string, fallbackPhone?: string
): Customer | null {
  const id = typeof user?.id === "string" ? user.id.trim() : "";
  const email = normalizeEmail(user?.email) || fallbackEmail;
  if (!id || !email) return null;
  const metaName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : typeof user?.user_metadata?.name === "string"
        ? user.user_metadata.name.trim()
        : "";
  const metaPhone =
    typeof user?.user_metadata?.phone === "string"
      ? user.user_metadata.phone.trim()
      : "";
  const metaAvatar =
    typeof user?.user_metadata?.avatar_url === "string" &&
    /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/.test(user.user_metadata.avatar_url)
      ? user.user_metadata.avatar_url
      : "";
  const name = metaName || fallbackName?.trim() || undefined;
  const phone = metaPhone || fallbackPhone?.trim() || undefined;
  return { id, email, ...(name ? { name } : {}), ...(phone ? { phone } : {}), ...(metaAvatar ? { avatarUrl: metaAvatar } : {}) };
}

/** Normalise a local phone number to +234… form ("" when invalid). */
export function normalizePhone(v: unknown): string {
  if (typeof v !== "string") return "";
  const digits = v.replace(/[^\d+]/g, "");
  if (/^\+234\d{10}$/.test(digits)) return digits;
  if (/^234\d{10}$/.test(digits)) return `+${digits}`;
  if (/^0\d{10}$/.test(digits)) return `+234${digits.slice(1)}`;
  if (/^\d{10}$/.test(digits)) return `+234${digits}`;
  return "";
}

/**
 * Map a GoTrue Admin-API create-user failure to a friendly message
 * with the form field it belongs to. GoTrue signals these via HTTP
 * status (409/422 for duplicates, 422 for weak passwords), an
 * `error_code` (email_exists, weak_password, validation_failed, …)
 * and/or a human `msg` — check all three, shapes vary by version.
 * Note: a 409 necessarily reveals the email is registered. That is a
 * deliberate UX choice (the customer is told to log in instead);
 * Turnstile + rate limiting on the signup route are what keep it
 * from becoming a bulk account-enumeration oracle.
 */
function signupError(status: number, json: any): AuthResult {
  const msg = gotrueErrorMessage(json).toLowerCase();
  const code = String(json?.error_code || json?.code || "").toLowerCase();
  console.error(
    `[customer-auth] admin signup failed (${status}${code ? ` ${code}` : ""}): ${gotrueErrorMessage(json) || "unknown"}`
  );
  if (status === 429 || msg.includes("rate limit") || code.includes("rate_limit"))
    return { ok: false, status: 429, field: "form", error: "Too many attempts. Please wait a few minutes and try again." };
  if (
    status === 409 ||
    code === "email_exists" || code === "user_already_exists" ||
    msg.includes("already registered") || msg.includes("already exists") ||
    msg.includes("already been registered")
  )
    return { ok: false, status: 409, field: "email", error: "An account with this email already exists. Try logging in instead." };
  if (code === "weak_password" || msg.includes("password"))
    return { ok: false, status: 400, field: "password", error: "That password was not accepted. Use at least 8 characters, mixing letters and numbers, and try again." };
  if (
    code.includes("email") ||
    (msg.includes("email") && (msg.includes("invalid") || msg.includes("format") || msg.includes("unable to validate")))
  )
    return { ok: false, status: 400, field: "email", error: "Enter a valid email address." };
  if (status === 401 || status === 403 || msg.includes("not authorized") || msg.includes("unauthorized") || msg.includes("api key")) {
    // Our service key was rejected (wrong key pasted, or a
    // publishable key where the secret/service_role key belongs).
    // Never fall back to the public confirmation-email signup flow.
    const key = serviceKey();
    const format = key.startsWith("sb_secret_") ? "sb_secret"
      : key.startsWith("sb_publishable_") ? "sb_publishable (WRONG KEY)"
      : key.startsWith("eyJ") ? "legacy_jwt" : "other";
    console.error(`[customer-auth] admin API unauthorized; SUPABASE_SERVICE_ROLE_KEY format: ${format}`);
    return { ok: false, status: 502, field: "form", error: "Account sign-up is temporarily unavailable. Please try again later or message support on WhatsApp." };
  }
  return { ok: false, status: 400, field: "form", error: "Could not create your account. Please check your details and try again." };
}

type PasswordGrantResult =
  | { ok: true; customer: Customer }
  | { ok: false; status: number; msg: string; code: string };

/**
 * Password-grant login against GoTrue; on success sets the session
 * cookies. Shared by login and by signup's auto-login step. Error
 * mapping is left to callers (login must stay generic; signup knows
 * the account was just created and can be specific).
 */
async function passwordGrant(
  email: string, password: string, fallbackName?: string, fallbackPhone?: string
): Promise<PasswordGrantResult> {
  let r: GoTrueResponse;
  try {
    r = await gotrue("token?grant_type=password", { body: { email, password } });
  } catch (e) {
    console.error("[customer-auth] password grant failed:", e instanceof Error ? e.message : e);
    return { ok: false, status: 502, msg: "network", code: "" };
  }
  if (r.status >= 200 && r.status < 300 && r.json?.access_token && r.json?.refresh_token) {
    const customer = customerFromGoTrueUser(r.json.user, email, fallbackName, fallbackPhone);
    if (customer) {
      await setSessionCookies(r.json, customer.email);
      return { ok: true, customer };
    }
    console.error("[customer-auth] password grant returned a session without a usable user id/email");
    return { ok: false, status: 502, msg: "malformed session", code: "" };
  }
  return {
    ok: false,
    status: r.status,
    msg: gotrueErrorMessage(r.json).toLowerCase(),
    code: String(r.json?.error_code || r.json?.code || "").toLowerCase(),
  };
}

/**
 * Create the account via the GoTrue Admin API and auto-login.
 *
 * POST /auth/v1/admin/users with the service key (headers handled by
 * gotrue(): `apikey` only for new sb_secret_ keys — they are not
 * JWTs and GoTrue's gateway rejects them as Bearer tokens — plus
 * `Authorization: Bearer` for legacy eyJ service_role keys).
 * email_confirm:true marks the address confirmed at creation, so no
 * confirmation email is sent and the dashboard "Confirm email"
 * setting cannot block registration (still recommend turning it
 * OFF — see file header). Name/phone go in user_metadata only:
 * a top-level `phone` would enrol the number in phone-auth
 * uniqueness/confirmation semantics, which we do not want.
 *
 * There is deliberately NO fallback to the public /signup endpoint:
 * if the admin call fails we surface the error instead of silently
 * switching the customer into a confirmation-email flow.
 */
async function supabaseSignup(name: string, email: string, password: string, phone: string): Promise<AuthResult> {
  let r: GoTrueResponse;
  try {
    r = await gotrue("admin/users", {
      body: {
        email,
        password,
        email_confirm: true,
        user_metadata: {
          ...(name ? { full_name: name } : {}),
          ...(phone ? { phone } : {}),
        },
      },
    });
  } catch (e) {
    console.error("[customer-auth] admin signup request failed:", e instanceof Error ? e.message : e);
    return { ok: false, status: 502, field: "form", error: "Could not reach the account service. Please try again in a moment." };
  }
  if (r.status < 200 || r.status >= 300) return signupError(r.status, r.json);

  // Account created and confirmed. Log straight in so the customer
  // lands in the store, not on a "check your email" screen.
  const grant = await passwordGrant(email, password, name || undefined, phone || undefined);
  if (grant.ok) {
    // Prefer the admin response's id (authoritative) if the grant's
    // user object somehow disagreed; they are the same account.
    const created = customerFromGoTrueUser(r.json, email, name || undefined, phone || undefined);
    return { ok: true, user: created ?? grant.customer };
  }
  // The account exists but auto-login failed (transient/rate limit).
  // Say so plainly — retrying signup would now hit "already exists".
  console.error(`[customer-auth] auto-login after signup failed (${grant.status}): ${grant.msg || grant.code || "unknown"}`);
  return {
    ok: false,
    status: 502,
    field: "form",
    error: "Your account was created, but we could not log you in automatically. Please log in with your new password.",
  };
}

async function supabaseLogin(email: string, password: string): Promise<AuthResult> {
  const grant = await passwordGrant(email, password);
  if (grant.ok) return { ok: true, user: grant.customer };
  if (grant.status === 429 || grant.msg.includes("rate limit") || grant.code.includes("rate_limit"))
    return { ok: false, status: 429, field: "form", error: "Too many attempts. Please wait a few minutes and try again." };
  if (grant.status === 502)
    return { ok: false, status: 502, field: "form", error: "Could not reach the account service. Please try again in a moment." };
  if (grant.msg.includes("email not confirmed") || grant.msg.includes("not confirmed") || grant.code === "email_not_confirmed")
    // Only possible for accounts created before admin-API signup
    // (new accounts are confirmed at creation).
    return {
      ok: false, status: 403, field: "form",
      error: "Please confirm your email first — check your inbox (and spam folder) for the confirmation link, then log in. Still stuck? Message support on WhatsApp.",
    };
  // Generic on purpose: never reveal whether the email exists.
  return { ok: false, status: 401, field: "form", error: "Invalid email or password." };
}

/* Smoothness round 2: validating the session used to be a GoTrue
   network call on EVERY page + API tap. Cache a successful
   validation per isolate for 60s (token still expires on its own
   schedule; logout clears cookies, and a revoked token is caught
   within a minute). Failures are never cached. */
const validatedTokens = new Map<string, { at: number; customer: Customer }>();
async function validateAccessToken(accessToken: string): Promise<Customer | null> {
  const hit = validatedTokens.get(accessToken);
  if (hit && Date.now() - hit.at < 60_000) return hit.customer;
  try {
    const r = await gotrue("user", { method: "GET", accessToken });
    if (r.status >= 200 && r.status < 300 && r.json?.email) {
      const customer = customerFromGoTrueUser(r.json, normalizeEmail(r.json.email));
      if (customer) {
        if (validatedTokens.size > 500) validatedTokens.clear();
        validatedTokens.set(accessToken, { at: Date.now(), customer });
      }
      return customer;
    }
    validatedTokens.delete(accessToken);
    return null;
  } catch {
    return null; // network hiccup: treat as logged out, never throw
  }
}

/** Exchange the refresh token for a fresh session and rotate cookies. */
async function refreshSession(refreshToken: string): Promise<Customer | null> {
  try {
    const r = await gotrue("token?grant_type=refresh_token", {
      body: { refresh_token: refreshToken },
    });
    if (r.status >= 200 && r.status < 300 && r.json?.access_token && r.json?.refresh_token) {
      const customer = customerFromGoTrueUser(r.json.user, "");
      if (!customer) return null;
      await setSessionCookies(r.json, customer.email);
      return customer;
    }
    return null;
  } catch {
    return null;
  }
}

/* ============================================================
 * DEMO MODE — in-memory users + sessions (reset on restart).
 * Passwords are stored only as salted PBKDF2 hashes (Web Crypto; demo mode only).
 * ============================================================ */

interface DemoAuthDB {
  users: Map<string, { name?: string; phone?: string; avatarUrl?: string; salt: string; hash: string }>;
  sessions: Map<string, string>; // token -> email
}

const g = globalThis as unknown as { __demoAuthDb?: DemoAuthDB };
const demoAuth: DemoAuthDB = (g.__demoAuthDb ??= { users: new Map(), sessions: new Map() });

/** Deterministic demo id: same email → same id, even after restart. */
const demoCustomerId = (email: string): string => `demo:${email}`;

const hashPassword = (password: string, salt: string): Promise<string> =>
  pbkdf2Hex(password, salt);

async function demoSignup(name: string, email: string, password: string, phone: string): Promise<AuthResult> {
  if (demoAuth.users.has(email))
    return { ok: false, status: 409, field: "email", error: "An account with this email already exists. Try logging in instead." };
  const salt = randomHex(16);
  demoAuth.users.set(email, {
    ...(name ? { name } : {}),
    ...(phone ? { phone } : {}),
    salt,
    hash: await hashPassword(password, salt),
  });
  const token = randomHex(32);
  demoAuth.sessions.set(token, email);
  await setDemoCookies(token, email);
  return { ok: true, user: { id: demoCustomerId(email), email, ...(name ? { name } : {}), ...(phone ? { phone } : {}) } };
}

async function demoLogin(email: string, password: string): Promise<AuthResult> {
  const record = demoAuth.users.get(email);
  // Hash even when the user does not exist so timing does not reveal it.
  const candidate = await hashPassword(password, record?.salt ?? "demo-dummy-salt");
  const expected = record?.hash ?? "0".repeat(128);
  const match = Boolean(record) && timingSafeEqualStr(candidate, expected);
  if (!match || !record) return { ok: false, status: 401, field: "form", error: "Invalid email or password." };
  const token = randomHex(32);
  demoAuth.sessions.set(token, email);
  await setDemoCookies(token, email);
  return { ok: true, user: { id: demoCustomerId(email), email, ...(record.name ? { name: record.name } : {}), ...(record.phone ? { phone: record.phone } : {}) } };
}

function demoCurrentCustomer(token: string | undefined): Customer | null {
  if (!token) return null;
  const email = demoAuth.sessions.get(token);
  if (!email) return null;
  const record = demoAuth.users.get(email);
  if (!record) return null;
  return { id: demoCustomerId(email), email, ...(record.name ? { name: record.name } : {}), ...(record.phone ? { phone: record.phone } : {}), ...(record.avatarUrl ? { avatarUrl: record.avatarUrl } : {}) };
}

/* ============================================================
 * Public API (call set-cookie paths from route handlers only)
 * ============================================================ */

export async function signupCustomer(input: {
  name?: unknown; email?: unknown; password?: unknown; phone?: unknown;
}): Promise<AuthResult> {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  const phone = normalizePhone(input.phone);
  if (input.phone !== undefined && input.phone !== "" && !phone)
    return { ok: false, status: 400, field: "phone", error: "Enter a valid phone number (e.g. 0803 123 4567)." };
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  if (!isValidEmail(email))
    return { ok: false, status: 400, field: "email", error: "Enter a valid email address." };
  if (password.length < 8)
    return { ok: false, status: 400, field: "password", error: "Password must be at least 8 characters." };
  if (password.length > 128)
    return { ok: false, status: 400, field: "password", error: "Password is too long (128 characters maximum)." };
  return isDemoAuth() ? demoSignup(name, email, password, phone) : supabaseSignup(name, email, password, phone);
}

export async function loginCustomer(input: {
  email?: unknown; password?: unknown;
}): Promise<AuthResult> {
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  if (!isValidEmail(email) || !password || password.length > 128)
    return { ok: false, status: 401, field: "form", error: "Invalid email or password." };
  return isDemoAuth() ? demoLogin(email, password) : supabaseLogin(email, password);
}

export async function logoutCustomer(): Promise<void> {
  const c = await cookies();
  if (isDemoAuth()) {
    const token = c.get(DS_DEMO_COOKIE)?.value;
    if (token) demoAuth.sessions.delete(token);
  } else {
    const accessToken = c.get(DS_ACCESS_COOKIE)?.value;
    if (accessToken) {
      validatedTokens.delete(accessToken);
      // Best effort: revoke server-side; cookies are cleared regardless.
      try { await gotrue("logout", { accessToken }); } catch { /* ignore */ }
    }
  }
  await clearAuthCookies();
}

/**
 * The logged-in customer, or null. Never throws.
 *
 * `allowRefresh` may only be true in a route handler / server action,
 * because refreshing rotates the session cookies and Next.js forbids
 * cookies().set() during server-component rendering. Server components
 * (e.g. /account) call this read-only: if the access cookie has
 * expired they bounce through GET /api/auth/refresh?next=... (when
 * hasRefreshCookie() is true), which refreshes and redirects back.
 * Refreshing inside a server component without persisting the rotated
 * refresh token would risk GoTrue reuse-detection revoking the session.
 */
export async function getCurrentCustomer(
  opts: { allowRefresh?: boolean } = {}
): Promise<Customer | null> {
  const c = await cookies();
  if (isDemoAuth()) return demoCurrentCustomer(c.get(DS_DEMO_COOKIE)?.value);

  const accessToken = c.get(DS_ACCESS_COOKIE)?.value;
  if (accessToken) {
    const customer = await validateAccessToken(accessToken);
    if (customer) return customer;
  }
  const refreshToken = c.get(DS_REFRESH_COOKIE)?.value;
  if (refreshToken && opts.allowRefresh) {
    const customer = await refreshSession(refreshToken);
    if (customer) return customer;
    await clearAuthCookies(); // stale/revoked session: clean slate
  }
  return null;
}

/**
 * Sign-in wall for browsing/ordering. Server components call this
 * before rendering shop/product/cart/checkout: unauthenticated
 * visitors go to /login?next=<path> (with a friendly reason), and a
 * merely-expired access cookie silently renews via the refresh bounce.
 */
export async function requireCustomer(nextPath: string): Promise<Customer> {
  const customer = await getCurrentCustomer();
  if (customer) return customer;
  const next = safeNextPath(nextPath, "/shop");
  if (await hasRefreshCookie())
    redirect(`/api/auth/refresh?next=${encodeURIComponent(next)}`);
  redirect(`/login?next=${encodeURIComponent(next)}&reason=signin`);
}


/* ============================================================
 * PROFILE — private account page (/account/profile).
 * Name/phone/avatar live in Supabase user_metadata (no schema
 * change); demo mode keeps them in the in-memory user record.
 * Every function acts ONLY on the signed-in session's account:
 * the user id/email always come from getCurrentCustomer(), never
 * from request input.
 * ============================================================ */

export type ProfileResult =
  | { ok: true; user: Customer }
  | { ok: false; error: string; status: number; field?: AuthField };

const validAvatarUrl = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length <= 400_000 &&
  (/^https:\/\/[^\s]+$/.test(v) ||
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v));

async function updateMetadata(
  data: Record<string, string | null>
): Promise<ProfileResult> {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return { ok: false, status: 401, error: "Please log in again to update your profile." };
  if (isDemoAuth()) {
    const record = demoAuth.users.get(customer.email);
    if (!record) return { ok: false, status: 401, error: "Please log in again." };
    if ("full_name" in data) record.name = data.full_name ?? undefined;
    if ("phone" in data) record.phone = data.phone ?? undefined;
    if ("avatar_url" in data) record.avatarUrl = data.avatar_url ?? undefined;
    const updated = demoCurrentCustomer((await cookies()).get(DS_DEMO_COOKIE)?.value);
    return updated
      ? { ok: true, user: updated }
      : { ok: false, status: 500, error: "Could not update your profile." };
  }
  const accessToken = (await cookies()).get(DS_ACCESS_COOKIE)?.value;
  if (!accessToken)
    return { ok: false, status: 401, error: "Please log in again to update your profile." };
  try {
    const r = await gotrue("user", { method: "PUT", accessToken, body: { data } });
    if (r.status >= 200 && r.status < 300) {
      validatedTokens.delete(accessToken); // next read must be fresh
      const updated = customerFromGoTrueUser(r.json, customer.email);
      return { ok: true, user: updated ?? customer };
    }
    console.error(`[customer-auth] profile update failed (${r.status})`);
    return { ok: false, status: 502, error: "Could not update your profile. Please try again." };
  } catch {
    return { ok: false, status: 502, error: "Could not reach the account service. Please try again." };
  }
}

/** Edit display name + phone. Email is the account identity: read-only here. */
export async function updateCustomerProfile(input: {
  name?: unknown; phone?: unknown;
}): Promise<ProfileResult> {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  if (!name)
    return { ok: false, status: 400, field: "name", error: "Enter your name." };
  const rawPhone = typeof input.phone === "string" ? input.phone.trim() : "";
  const phone = rawPhone ? normalizePhone(rawPhone) : "";
  if (rawPhone && !phone)
    return { ok: false, status: 400, field: "phone", error: "Enter a valid phone number (e.g. 0803 123 4567), or leave it blank." };
  return updateMetadata({ full_name: name, phone: phone || null });
}

/** Set (or, with null, remove) the profile picture URL. */
export async function setCustomerAvatar(avatarUrl: string | null): Promise<ProfileResult> {
  if (avatarUrl !== null && !validAvatarUrl(avatarUrl))
    return { ok: false, status: 400, error: "That picture could not be saved. Try another image." };
  return updateMetadata({ avatar_url: avatarUrl });
}

/**
 * Change password from the profile page. The CURRENT password is
 * verified first (password grant / demo hash), so a borrowed
 * unlocked phone cannot silently take over the account.
 */
export async function changeCustomerPassword(input: {
  currentPassword?: unknown; newPassword?: unknown;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const current = typeof input.currentPassword === "string" ? input.currentPassword : "";
  const next = typeof input.newPassword === "string" ? input.newPassword : "";
  if (next.length < 8)
    return { ok: false, status: 400, error: "New password must be at least 8 characters." };
  if (next.length > 128)
    return { ok: false, status: 400, error: "New password is too long (128 characters maximum)." };
  if (next === current)
    return { ok: false, status: 400, error: "New password must be different from your current password." };
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return { ok: false, status: 401, error: "Please log in again to change your password." };
  if (isDemoAuth()) {
    const record = demoAuth.users.get(customer.email);
    if (!record) return { ok: false, status: 401, error: "Please log in again." };
    const candidate = await hashPassword(current, record.salt);
    if (!timingSafeEqualStr(candidate, record.hash))
      return { ok: false, status: 401, error: "Current password is incorrect." };
    record.salt = randomHex(16);
    record.hash = await hashPassword(next, record.salt);
    return { ok: true };
  }
  const grant = await passwordGrant(customer.email, current);
  if (!grant.ok)
    return grant.status === 429
      ? { ok: false, status: 429, error: "Too many attempts. Please wait a few minutes and try again." }
      : { ok: false, status: 401, error: "Current password is incorrect." };
  // passwordGrant rotated the session cookies; use the fresh token.
  const accessToken = (await cookies()).get(DS_ACCESS_COOKIE)?.value;
  if (!accessToken)
    return { ok: false, status: 502, error: "Could not change your password. Please try again." };
  try {
    const r = await gotrue("user", { method: "PUT", accessToken, body: { password: next } });
    if (r.status >= 200 && r.status < 300) return { ok: true };
    console.error(`[customer-auth] password change failed (${r.status})`);
    return { ok: false, status: 502, error: "Could not change your password. Please try again." };
  } catch {
    return { ok: false, status: 502, error: "Could not reach the account service. Please try again." };
  }
}

/** Verify the signed-in customer's account password (PIN reset). */
export async function verifyCustomerPassword(password: unknown): Promise<boolean> {
  const pw = typeof password === "string" ? password : "";
  if (!pw || pw.length > 128) return false;
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return false;
  if (isDemoAuth()) {
    const record = demoAuth.users.get(customer.email);
    if (!record) return false;
    return timingSafeEqualStr(await hashPassword(pw, record.salt), record.hash);
  }
  const grant = await passwordGrant(customer.email, pw);
  return grant.ok;
}

/**
 * Password recovery. Always reports success (never reveals whether an
 * account exists). Production sends Supabase Auth's recovery email,
 * linking back to /reset-password on this site. Demo mode has no
 * mailer, so it is a no-op success — the page says so honestly.
 */
export async function requestPasswordReset(emailInput: unknown): Promise<{ demo: boolean }> {
  const email = normalizeEmail(emailInput);
  if (isDemoAuth() || !isValidEmail(email)) return { demo: isDemoAuth() };
  const site = cleanEnv(process.env.NEXT_PUBLIC_SITE_URL).replace(/\/+$/, "");
  const redirect = site ? `?redirect_to=${encodeURIComponent(`${site}/reset-password`)}` : "";
  try {
    const r = await gotrue(`recover${redirect}`, { body: { email } });
    if (r.status < 200 || r.status >= 300)
      console.error(`[customer-auth] recover failed (${r.status})`);
  } catch (e) {
    console.error("[customer-auth] recover request failed:", e instanceof Error ? e.message : e);
  }
  return { demo: false };
}

/** Set a new password using the access token from a recovery email link. */
export async function resetPasswordWithToken(
  accessToken: unknown, password: unknown
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (typeof password !== "string" || password.length < 8)
    return { ok: false, status: 400, error: "Password must be at least 8 characters." };
  if (password.length > 128)
    return { ok: false, status: 400, error: "Password is too long (128 characters maximum)." };
  if (isDemoAuth())
    return { ok: false, status: 400, error: "Password reset is not available in demo mode." };
  if (typeof accessToken !== "string" || accessToken.length < 20)
    return { ok: false, status: 400, error: "This reset link is invalid or has expired. Request a new one." };
  try {
    const key = serviceKey();
    const res = await fetch(`${supabaseUrl()}/auth/v1/user`, {
      method: "PUT",
      headers: {
        apikey: key,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status >= 200 && res.status < 300) return { ok: true };
    return { ok: false, status: 400, error: "This reset link is invalid or has expired. Request a new one." };
  } catch {
    return { ok: false, status: 502, error: "Could not reach the account service. Please try again." };
  }
}
