-- Digit Socialz VTU (data/airtime/electricity/cable/exam pins)
-- Run once in Supabase SQL Editor. Idempotent; safe to re-run.
create table if not exists public.vtu_plans (
  id text primary key,
  service text not null check (service in ('data','airtime','electricity','cable','exam')),
  provider text not null,
  provider_label text not null,
  name text not null,
  provider_code text not null default '',
  cost_kobo bigint not null default 0 check (cost_kobo >= 0),
  price_kobo bigint not null check (price_kobo > 0),
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.vtu_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.vtu_transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid not null,
  email text not null,
  service text not null,
  provider text not null,
  plan_id text,
  plan_name text not null,
  recipient text not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  cost_kobo bigint not null default 0,
  status text not null default 'pending'
    check (status in ('pending','successful','failed','refunded','pending_review')),
  provider_reference text,
  delivery text,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vtu_txn_user_idx on public.vtu_transactions(user_id, created_at desc);
create index if not exists vtu_txn_created_idx on public.vtu_transactions(created_at desc);
alter table public.vtu_plans enable row level security;
alter table public.vtu_settings enable row level security;
alter table public.vtu_transactions enable row level security;
-- Service-role only (server bypasses RLS); no anon/authenticated policies.
revoke all on public.vtu_plans, public.vtu_settings, public.vtu_transactions from anon, authenticated;
grant all on public.vtu_plans, public.vtu_settings, public.vtu_transactions to service_role;

insert into public.vtu_settings(key, value) values
  ('services', '{"data":true,"airtime":true,"electricity":true,"cable":true,"exam":false,"airtimeMarkupPercent":0,"electricityFeeKobo":10000}'::jsonb)
on conflict (key) do nothing;

-- Starter plans (admin-editable in /ds-control). Data costs/selling
-- prices set from owner-confirmed ClubKonnect API rates 2026-12-16
-- (MTN 1GB 410/550, Glo 322/450, Airtel 477.50/600, 9mobile 492/620;
-- larger sizes scaled proportionally). Existing rows are NOT
-- overwritten on re-run; see vtu-pricing-20261216.sql for the
-- one-time update of already-seeded rows.
insert into public.vtu_plans(id,service,provider,provider_label,name,provider_code,cost_kobo,price_kobo,sort_order) values
 ('mtn-data-1gb','data','mtn','MTN','1GB · 30 days','mtn-sme-1gb',41000,55000,1),
 ('mtn-data-2gb','data','mtn','MTN','2GB · 30 days','mtn-sme-2gb',82000,110000,2),
 ('mtn-data-5gb','data','mtn','MTN','5GB · 30 days','mtn-sme-5gb',205000,275000,3),
 ('airtel-data-1gb','data','airtel','Airtel','1GB · 30 days','airtel-cg-1gb',47750,60000,1),
 ('airtel-data-2gb','data','airtel','Airtel','2GB · 30 days','airtel-cg-2gb',95500,120000,2),
 ('glo-data-1gb','data','glo','Glo','1GB · 30 days','glo-cg-1gb',32200,45000,1),
 ('glo-data-3gb','data','glo','Glo','3GB · 30 days','glo-cg-3gb',96600,135000,2),
 ('9mobile-data-1gb','data','9mobile','9mobile','1GB · 30 days','9mobile-cg-1gb',49200,62000,1),
 ('dstv-padi','cable','dstv','DStv','Padi','dstv-padi',439600,450000,1),
 ('gotv-smallie','cable','gotv','GOtv','Smallie','gotv-smallie',189800,195000,1),
 ('startimes-nova','cable','startimes','StarTimes','Nova','startimes-nova',208950,215000,1),
 ('waec-pin','exam','waec','WAEC','Result checker PIN','waec-result',360000,400000,1),
 ('neco-pin','exam','neco','NECO','Result checker PIN','neco-result',360000,400000,1),
 ('nabteb-pin','exam','nabteb','NABTEB','Result checker PIN','nabteb-result',360000,400000,1)
on conflict (id) do nothing;
