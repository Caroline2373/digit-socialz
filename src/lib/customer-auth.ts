import crypto from "crypto";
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
 * Demo mode (Supabase env absent): accounts live in an in-memory map
 * on globalThis (salted scrypt password hashes only — never plaintext)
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
  email: string;
  name?: string;
  phone?: string;
}

export type AuthResult =
  | { ok: true; user: Customer; needsConfirmation?: false }
  | { ok: true; user?: Customer; needsConfirmation: true }
  | { ok: false; error: string; status: number };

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
  opts: { method?: "GET" | "POST"; body?: unknown; accessToken?: string } = {}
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

function customerFromGoTrueUser(
  user: any, fallbackEmail: string, fallbackName?: string, fallbackPhone?: string
): Customer {
  const email = normalizeEmail(user?.email) || fallbackEmail;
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
  const name = metaName || fallbackName?.trim() || undefined;
  const phone = metaPhone || fallbackPhone?.trim() || undefined;
  return { email, ...(name ? { name } : {}), ...(phone ? { phone } : {}) };
}

/** Normalise a Nigerian phone number to +234… form ("" when invalid). */
export function normalizePhone(v: unknown): string {
  if (typeof v !== "string") return "";
  const digits = v.replace(/[^\d+]/g, "");
  if (/^\+234\d{10}$/.test(digits)) return digits;
  if (/^234\d{10}$/.test(digits)) return `+${digits}`;
  if (/^0\d{10}$/.test(digits)) return `+234${digits.slice(1)}`;
  if (/^\d{10}$/.test(digits)) return `+234${digits}`;
  return "";
}

/** Map a GoTrue signup failure to a friendly, non-leaky message. */
function signupError(status: number, json: any): AuthResult {
  const msg = gotrueErrorMessage(json).toLowerCase();
  console.error(`[customer-auth] signup failed (${status}): ${gotrueErrorMessage(json) || "unknown"}`);
  if (status === 429 || msg.includes("rate limit"))
    return { ok: false, status: 429, error: "Too many attempts. Please wait a few minutes and try again." };
  if (msg.includes("already registered") || msg.includes("already exists"))
    return { ok: false, status: 409, error: "An account with this email may already exist. Try logging in instead." };
  if (msg.includes("password"))
    return { ok: false, status: 400, error: "That password was not accepted. Use at least 8 characters and try again." };
  if (msg.includes("email") && (msg.includes("invalid") || msg.includes("format")))
    return { ok: false, status: 400, error: "Enter a valid email address." };
  if (msg.includes("confirmation") || msg.includes("sending") || msg.includes("smtp") || msg.includes("email rate"))
    return { ok: false, status: 502, error: "We could not send the confirmation email. Please wait a few minutes and try again, or message support on WhatsApp." };
  if (msg.includes("not authorized") || msg.includes("unauthorized") || status === 401 || status === 403 && msg.includes("api"))
    return { ok: false, status: 502, error: "Account sign-up is temporarily unavailable. Please try again later or message support on WhatsApp." };
  if (msg.includes("signups not allowed") || msg.includes("signup is disabled"))
    return { ok: false, status: 403, error: "Account sign-up is currently unavailable. Please try again later." };
  return { ok: false, status: 400, error: "Could not create your account. Please check your details and try again." };
}

async function supabaseSignup(name: string, email: string, password: string, phone: string): Promise<AuthResult> {
  let r: GoTrueResponse;
  try {
    r = await gotrue("signup", {
      body: { email, password, data: { ...(name ? { full_name: name } : {}), ...(phone ? { phone } : {}) } },
    });
  } catch (e) {
    console.error("[customer-auth] signup request failed:", e instanceof Error ? e.message : e);
    return { ok: false, status: 502, error: "Could not reach the account service. Please try again in a moment." };
  }
  if (r.status < 200 || r.status >= 300) return signupError(r.status, r.json);

  // Shapes: {access_token, refresh_token, expires_in, user} when a
  // session is issued immediately (email confirmation OFF), or the
  // bare user object / {user: {...}} with no session when the customer
  // must confirm their email first (confirmation ON).
  const user = r.json?.user ?? (r.json?.id || r.json?.email ? r.json : null);
  const customer = customerFromGoTrueUser(user, email, name || undefined, phone || undefined);
  if (r.json?.access_token && r.json?.refresh_token) {
    await setSessionCookies(r.json, customer.email);
    return { ok: true, user: customer };
  }
  return { ok: true, user: customer, needsConfirmation: true };
}

async function supabaseLogin(email: string, password: string): Promise<AuthResult> {
  let r: GoTrueResponse;
  try {
    r = await gotrue("token?grant_type=password", { body: { email, password } });
  } catch (e) {
    console.error("[customer-auth] login request failed:", e instanceof Error ? e.message : e);
    return { ok: false, status: 502, error: "Could not reach the account service. Please try again in a moment." };
  }
  if (r.status >= 200 && r.status < 300 && r.json?.access_token && r.json?.refresh_token) {
    const customer = customerFromGoTrueUser(r.json.user, email);
    await setSessionCookies(r.json, customer.email);
    return { ok: true, user: customer };
  }
  const msg = gotrueErrorMessage(r.json).toLowerCase();
  if (r.status === 429 || msg.includes("rate limit"))
    return { ok: false, status: 429, error: "Too many attempts. Please wait a few minutes and try again." };
  if (msg.includes("email not confirmed") || msg.includes("not confirmed"))
    return {
      ok: false, status: 403,
      error: "Please confirm your email first — check your inbox (and spam folder) for the confirmation link, then log in.",
    };
  // Generic on purpose: never reveal whether the email exists.
  return { ok: false, status: 401, error: "Invalid email or password." };
}

async function validateAccessToken(accessToken: string): Promise<Customer | null> {
  try {
    const r = await gotrue("user", { method: "GET", accessToken });
    if (r.status >= 200 && r.status < 300 && r.json?.email)
      return customerFromGoTrueUser(r.json, normalizeEmail(r.json.email));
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
      if (!customer.email) return null;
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
 * Passwords are stored only as salted scrypt hashes.
 * ============================================================ */

interface DemoAuthDB {
  users: Map<string, { name?: string; phone?: string; salt: string; hash: string }>;
  sessions: Map<string, string>; // token -> email
}

const g = globalThis as unknown as { __demoAuthDb?: DemoAuthDB };
const demoAuth: DemoAuthDB = (g.__demoAuthDb ??= { users: new Map(), sessions: new Map() });

const hashPassword = (password: string, salt: string) =>
  crypto.scryptSync(password, salt, 64).toString("hex");

async function demoSignup(name: string, email: string, password: string, phone: string): Promise<AuthResult> {
  if (demoAuth.users.has(email))
    return { ok: false, status: 409, error: "An account with this email may already exist. Try logging in instead." };
  const salt = crypto.randomBytes(16).toString("hex");
  demoAuth.users.set(email, {
    ...(name ? { name } : {}),
    ...(phone ? { phone } : {}),
    salt,
    hash: hashPassword(password, salt),
  });
  const token = crypto.randomBytes(32).toString("hex");
  demoAuth.sessions.set(token, email);
  await setDemoCookies(token, email);
  return { ok: true, user: { email, ...(name ? { name } : {}), ...(phone ? { phone } : {}) } };
}

async function demoLogin(email: string, password: string): Promise<AuthResult> {
  const record = demoAuth.users.get(email);
  // Hash even when the user does not exist so timing does not reveal it.
  const candidate = Buffer.from(hashPassword(password, record?.salt ?? "demo-dummy-salt"), "hex");
  const expected = Buffer.from(record?.hash ?? "0".repeat(128), "hex");
  const match =
    Boolean(record) &&
    candidate.length === expected.length &&
    crypto.timingSafeEqual(candidate, expected);
  if (!match || !record) return { ok: false, status: 401, error: "Invalid email or password." };
  const token = crypto.randomBytes(32).toString("hex");
  demoAuth.sessions.set(token, email);
  await setDemoCookies(token, email);
  return { ok: true, user: { email, ...(record.name ? { name: record.name } : {}), ...(record.phone ? { phone: record.phone } : {}) } };
}

function demoCurrentCustomer(token: string | undefined): Customer | null {
  if (!token) return null;
  const email = demoAuth.sessions.get(token);
  if (!email) return null;
  const record = demoAuth.users.get(email);
  if (!record) return null;
  return { email, ...(record.name ? { name: record.name } : {}), ...(record.phone ? { phone: record.phone } : {}) };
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
    return { ok: false, status: 400, error: "Enter a valid Nigerian phone number (e.g. 0803 123 4567)." };
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  if (!isValidEmail(email))
    return { ok: false, status: 400, error: "Enter a valid email address." };
  if (password.length < 8)
    return { ok: false, status: 400, error: "Password must be at least 8 characters." };
  if (password.length > 128)
    return { ok: false, status: 400, error: "Password is too long (128 characters maximum)." };
  return isDemoAuth() ? demoSignup(name, email, password, phone) : supabaseSignup(name, email, password, phone);
}

export async function loginCustomer(input: {
  email?: unknown; password?: unknown;
}): Promise<AuthResult> {
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  if (!isValidEmail(email) || !password || password.length > 128)
    return { ok: false, status: 401, error: "Invalid email or password." };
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
