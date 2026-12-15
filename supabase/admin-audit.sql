-- ============================================================
-- Digit Socialz — admin audit log (idempotent)
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run.
--
-- Records admin logins (success/failure, incl. two-factor),
-- logouts, product create/update/delete, stock additions and
-- product-logo upload/remove. IP addresses are stored only as
-- SHA-256 hashes. Details never contain secrets (no stock
-- credentials, passwords or codes).
--
-- The app works BEFORE this file is run: audit writes silently
-- no-op and the dashboard shows a "run the SQL" note instead of
-- the log. Nothing else depends on this table.
-- ============================================================

create table if not exists admin_audit_log (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  action     text not null,
  details    text not null default '',
  ip_hash    text not null default ''
);

create index if not exists admin_audit_log_created_at_idx
  on admin_audit_log (created_at desc);

-- Service-role only: RLS on with NO policies means anon/authenticated
-- keys can neither read nor write; the server-side service key
-- (which bypasses RLS) is the only path in or out.
alter table admin_audit_log enable row level security;

revoke all on table admin_audit_log from anon, authenticated;
grant all on table admin_audit_log to service_role;
