-- Digit Socialz SMS verification (AcctGlobe API)
-- Run once in Supabase SQL Editor. Idempotent; safe to re-run.
-- SMS stays hidden/off (section default OFF + settings enabled=false)
-- until SQL is run, catalog sync is checked, and one cheapest test
-- order proves number + code + cancel/refund.
create table if not exists public.sms_catalog_options (
  option_key text primary key,
  service_id text not null,
  price_option_id text not null,
  service_name text not null,
  country_code text not null default '',
  country_name text not null default '',
  cost_kobo bigint not null check (cost_kobo > 0),
  currency text not null default 'NGN',
  available boolean not null default true,
  raw jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.sms_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key text unique,
  user_id uuid not null,
  email text not null,
  service_id text not null,
  price_option_id text not null,
  service_name text not null,
  country_code text not null default '',
  country_name text not null default '',
  amount_kobo bigint not null check (amount_kobo > 0),
  cost_kobo bigint not null default 0 check (cost_kobo >= 0),
  refunded_kobo bigint not null default 0 check (refunded_kobo >= 0),
  status text not null default 'pending'
    check (status in ('pending','waiting_code','completed','cancelling','cancelled','expired','failed','refunded','pending_review')),
  provider_order_id text,
  phone_number text,
  sms_code text,
  sms_text text,
  expires_at timestamptz,
  message text,
  provider_raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sms_orders_user_idx on public.sms_orders(user_id, created_at desc);
create index if not exists sms_orders_created_idx on public.sms_orders(created_at desc);
create index if not exists sms_orders_status_idx on public.sms_orders(status, created_at desc);
create index if not exists sms_catalog_country_idx on public.sms_catalog_options(country_code, available);
alter table public.sms_catalog_options enable row level security;
alter table public.sms_orders enable row level security;
revoke all on public.sms_catalog_options, public.sms_orders from anon, authenticated;
grant all on public.sms_catalog_options, public.sms_orders to service_role;
-- Settings live in existing smm_settings key/value table (service-role only).
insert into public.smm_settings(key, value) values
  ('sms', '{"enabled":false,"markupPercent":45,"pricingVersion":2,"markupFixedKobo":0,"minPriceKobo":0}'::jsonb)
on conflict (key) do nothing;
notify pgrst, 'reload schema';
