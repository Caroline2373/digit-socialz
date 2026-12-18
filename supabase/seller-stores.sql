-- Digit Socialz — Store Builder (seller stores), idempotent.
-- Run ONCE in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to re-run. App degrades gracefully before this is run:
-- seller pages show "setup pending", main shop is unaffected.
-- RLS on with no public policies: only the server service-role key
-- (which bypasses RLS) can read/write. Never expose that key.

create table if not exists public.seller_stores (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  owner_email text not null,
  slug text not null,
  name text not null,
  tagline text not null default '',
  description text not null default '',
  whatsapp text not null default '',
  logo_url text not null default '',
  colour text not null default '#f97316',
  plan text not null default 'free' check (plan in ('free','pro','premium')),
  plan_expires_at timestamptz,
  status text not null default 'pending' check (status in ('pending','active','rejected','suspended')),
  custom_domain text not null default '',
  priority_support boolean not null default false,
  paystack_subaccount text not null default '',
  terms_accepted_at timestamptz,
  view_count bigint not null default 0,
  order_click_count bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists seller_stores_slug_idx on public.seller_stores (lower(slug));
create unique index if not exists seller_stores_owner_idx on public.seller_stores (owner_user_id);
create unique index if not exists seller_stores_domain_idx
  on public.seller_stores (lower(custom_domain)) where custom_domain <> '';

-- Admin approval + required application info (sellerStoreVersion 4).
-- Idempotent: safe to re-run. Existing stores created before approval
-- existed are moved to pending (never deleted) until admin approves;
-- approved stores carry reviewed_at, so re-running never un-approves.
alter table public.seller_stores add column if not exists full_name text not null default '';
alter table public.seller_stores add column if not exists phone text not null default '';
alter table public.seller_stores add column if not exists category text not null default '';
alter table public.seller_stores add column if not exists sample_info text not null default '';
alter table public.seller_stores add column if not exists bank_name text not null default '';
alter table public.seller_stores add column if not exists bank_account_name text not null default '';
alter table public.seller_stores add column if not exists bank_account_number text not null default '';
alter table public.seller_stores add column if not exists application_submitted_at timestamptz;
alter table public.seller_stores add column if not exists reviewed_at timestamptz;
alter table public.seller_stores add column if not exists rejection_reason text not null default '';
alter table public.seller_stores drop constraint if exists seller_stores_status_check;
alter table public.seller_stores add constraint seller_stores_status_check
  check (status in ('pending','active','rejected','suspended'));
update public.seller_stores set status = 'pending'
  where status = 'active' and application_submitted_at is null and reviewed_at is null;
create index if not exists seller_stores_status_idx
  on public.seller_stores (status, created_at desc);

create table if not exists public.seller_products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  name text not null,
  description text not null default '',
  price_kobo bigint not null check (price_kobo >= 0),
  stock integer,
  image_url text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists seller_products_store_idx
  on public.seller_products (store_id, active, created_at desc);

create table if not exists public.seller_orders (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  product_id uuid references public.seller_products(id) on delete set null,
  product_name text not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price_kobo bigint not null,
  total_kobo bigint not null,
  platform_fee_kobo bigint not null default 0,
  seller_amount_kobo bigint not null default 0,
  customer_name text not null default '',
  customer_email text not null default '',
  customer_phone text not null default '',
  status text not null default 'manual_pending'
    check (status in ('manual_pending','pending_payment','paid','fulfilled','cancelled')),
  payment_reference text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists seller_orders_store_idx
  on public.seller_orders (store_id, created_at desc);
create unique index if not exists seller_orders_payref_idx
  on public.seller_orders (payment_reference) where payment_reference <> '';

create table if not exists public.seller_plan_payments (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  plan text not null check (plan in ('pro','premium')),
  amount_kobo bigint not null,
  method text not null default 'wallet' check (method in ('wallet','paystack')),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.seller_stores enable row level security;
alter table public.seller_products enable row level security;
alter table public.seller_orders enable row level security;
alter table public.seller_plan_payments enable row level security;

create or replace function public.seller_store_counter(p_store uuid, p_kind text)
returns void language sql security definer set search_path = public as $$
  update public.seller_stores
     set view_count = view_count + (case when p_kind='view' then 1 else 0 end),
         order_click_count = order_click_count + (case when p_kind='order' then 1 else 0 end)
   where id = p_store;
$$;
revoke all on function public.seller_store_counter(uuid,text) from public, anon, authenticated;

-- Server-role grants (missing in first version: sb_secret_ keys do not
-- always auto-grant, which showed as permission denied / 42501 and
-- sellerStoresReady:false even after the tables were created).
revoke all on public.seller_stores, public.seller_products,
  public.seller_orders, public.seller_plan_payments from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.seller_stores, public.seller_products,
  public.seller_orders, public.seller_plan_payments to service_role;
grant execute on function public.seller_store_counter(uuid,text) to service_role;

-- Make PostgREST pick up the new tables immediately.
notify pgrst, 'reload schema';
