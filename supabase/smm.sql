-- Digit Socialz SMM / Boost (ReallySimpleSocial Perfect Panel API v2)
-- Run once in Supabase SQL Editor. Idempotent; safe to re-run.
-- SMM stays OFF until env SMM_ENABLED=true AND admin enables it
-- AND provider key + FX rate are set and a test order proves it.
create table if not exists public.smm_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.smm_services (
  provider_service_id text primary key,
  name text not null,
  category text not null default '',
  platform text not null default 'other',
  service_type text not null default 'Default',
  rate numeric not null default 0 check (rate >= 0),
  min_qty bigint not null default 1 check (min_qty >= 1),
  max_qty bigint not null default 100000 check (max_qty >= min_qty),
  refill boolean not null default false,
  cancel boolean not null default false,
  active boolean not null default false,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.smm_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key text unique,
  user_id uuid not null,
  email text not null,
  provider_service_id text not null,
  service_name text not null,
  platform text not null default 'other',
  link text not null,
  quantity bigint not null check (quantity > 0),
  amount_kobo bigint not null check (amount_kobo > 0),
  cost_kobo bigint not null default 0 check (cost_kobo >= 0),
  refunded_kobo bigint not null default 0 check (refunded_kobo >= 0),
  status text not null default 'pending'
    check (status in ('pending','processing','cancelling','completed','partial','cancelled','failed','refunded','pending_review')),
  provider_order_id text,
  start_count bigint,
  remains bigint,
  provider_charge text,
  provider_currency text,
  refill_id text,
  refill_status text,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Existing installs: allow 'cancelling' (added 2026-12-19; the app
-- also works without this via a virtual status, so re-running is
-- optional, but keep the constraint truthful).
alter table public.smm_orders drop constraint if exists smm_orders_status_check;
alter table public.smm_orders add constraint smm_orders_status_check
  check (status in ('pending','processing','cancelling','completed','partial','cancelled','failed','refunded','pending_review'));
create index if not exists smm_orders_user_idx on public.smm_orders(user_id, created_at desc);
create index if not exists smm_orders_created_idx on public.smm_orders(created_at desc);
create index if not exists smm_orders_status_idx on public.smm_orders(status, created_at desc);
create index if not exists smm_services_platform_idx on public.smm_services(platform, active);
alter table public.smm_settings enable row level security;
alter table public.smm_services enable row level security;
alter table public.smm_orders enable row level security;
revoke all on public.smm_settings, public.smm_services, public.smm_orders from anon, authenticated;
grant all on public.smm_settings, public.smm_services, public.smm_orders to service_role;
insert into public.smm_settings(key, value) values
  ('main', '{"enabled":false,"markupPercent":50,"markupFixedKobo":0,"fxNgnPerUnit":0,"providerCurrency":"","platforms":{"instagram":true,"tiktok":true,"youtube":true,"x":true,"facebook":true,"telegram":true}}'::jsonb)
on conflict (key) do nothing;
notify pgrst, 'reload schema';
