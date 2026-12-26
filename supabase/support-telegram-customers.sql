-- Digit Socialz: customer Telegram support on the existing
-- @digitsocialzsupport_bot. Idempotent: safe to re-run.
-- Run once in Supabase SQL Editor. Service-role only (RLS on,
-- no policies), same pattern as support.sql.

create table if not exists public.support_telegram_customers (
  chat_id text primary key,
  telegram_user_id text,
  username text,
  display_name text not null default '',
  email text,
  active_ticket_ref text references public.support_tickets(ref) on delete set null,
  state text not null default 'idle'
    check (state in ('idle','awaiting_email','awaiting_message','chatting')),
  pending_context text not null default '',
  blocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.support_tickets
  add column if not exists source text not null default 'web',
  add column if not exists customer_telegram_chat_id text;

create index if not exists support_tickets_telegram_chat_idx
  on public.support_tickets (customer_telegram_chat_id)
  where customer_telegram_chat_id is not null;

alter table public.support_telegram_customers enable row level security;
-- No policies: only the server (service role) can read/write.
-- Grants are still required: service_role bypasses RLS but NOT
-- table privileges, and sb_secret_ keys do not auto-grant them
-- (missing grant = 42501 permission denied in /api/health,
-- telegramCustomersErrorCode). Same pattern as support.sql.
revoke all on public.support_telegram_customers from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.support_telegram_customers to service_role;

-- Force PostgREST to reload its schema cache so the new table /
-- columns are visible to the API immediately (otherwise
-- telegramCustomersReady can stay false with PGRST205).
notify pgrst, 'reload schema';
