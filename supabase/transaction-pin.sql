-- Digit Socialz 4-digit transaction PIN (required for every payment)
-- Run once in Supabase SQL Editor. Idempotent; safe to re-run.
-- Only a salted PBKDF2 hash is stored — nobody, including admin,
-- can read a customer's PIN. Until this runs, payments fail
-- closed with a "PIN being set up" message (nothing charged).
create table if not exists public.transaction_pins (
  user_id uuid primary key,
  email text not null default '',
  pin_hash text not null,
  salt text not null,
  iterations integer not null default 100000,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.transaction_pins enable row level security;
revoke all on public.transaction_pins from anon, authenticated;
grant all on public.transaction_pins to service_role;
notify pgrst, 'reload schema';
