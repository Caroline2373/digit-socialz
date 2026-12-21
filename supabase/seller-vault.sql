-- Digit Socialz — seller stock vault + disputes. Idempotent.
-- Run in Supabase SQL Editor. Until run, vault stock safely errors
-- (setup pending) and manual products keep working.
-- Stock units are AES-GCM ciphertext only (server-side key derived
-- from existing server secrets, or SELLER_VAULT_KEY if set BEFORE
-- first use). Plaintext logins/links never reach the database.
alter table public.seller_products add column if not exists delivery_type text not null default 'manual';
alter table public.seller_products drop constraint if exists seller_products_delivery_type_check;
alter table public.seller_products add constraint seller_products_delivery_type_check
  check (delivery_type in ('manual','vault'));
alter table public.seller_orders add column if not exists dispute_status text not null default '';
alter table public.seller_orders add column if not exists dispute_reason text not null default '';
alter table public.seller_orders add column if not exists delivered_at timestamptz;

create table if not exists public.seller_stock_units (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  product_id uuid not null references public.seller_products(id) on delete cascade,
  ciphertext text not null,
  fingerprint text not null,
  status text not null default 'available'
    check (status in ('available','delivered','burned')),
  order_id uuid references public.seller_orders(id) on delete set null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (product_id, fingerprint)
);
create index if not exists seller_stock_units_avail_idx
  on public.seller_stock_units (product_id, status, created_at);
create index if not exists seller_stock_units_order_idx
  on public.seller_stock_units (order_id) where order_id is not null;
alter table public.seller_stock_units enable row level security;
revoke all on public.seller_stock_units from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.seller_stock_units to service_role;
grant all on public.seller_products, public.seller_orders to service_role;
notify pgrst, 'reload schema';
