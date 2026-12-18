-- Digit Socialz admin Telegram bot (separate from support bot).
-- Idempotent: safe to re-run. Service-role only; no public policies.
-- Stores ONLY the linked admin chat, alert switch, hashed one-time
-- link code, pending activation/confirmation state and update dedupe.
-- Never stores bot token, admin password or authenticator codes.

create table if not exists public.admin_telegram_state (
  id integer primary key check (id = 1),
  chat_id text,
  username text,
  linked_at timestamptz,
  alerts_enabled boolean not null default true,
  link_code_hash text,
  link_code_expires_at timestamptz,
  pending_chat_id text,
  pending_username text,
  pending_step text,
  pending_expires_at timestamptz,
  pending_attempts integer not null default 0,
  pending_action jsonb,
  pending_action_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.admin_telegram_state (id) values (1)
on conflict (id) do nothing;

create table if not exists public.admin_telegram_updates (
  update_id bigint primary key,
  created_at timestamptz not null default now()
);

alter table public.admin_telegram_state enable row level security;
alter table public.admin_telegram_updates enable row level security;

revoke all on public.admin_telegram_state from anon, authenticated;
revoke all on public.admin_telegram_updates from anon, authenticated;
grant all on public.admin_telegram_state to service_role;
grant all on public.admin_telegram_updates to service_role;

notify pgrst, 'reload schema';
