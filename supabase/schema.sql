-- ============================================================
-- Digit Socialz — production database schema (Supabase/Postgres)
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- (Safe to re-run; written for a fresh project.)
-- Then put SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in Netlify env
-- vars and redeploy — the app switches from demo to this database
-- automatically, no code change needed. On first request it seeds
-- the example catalog (products only, NO stock) exactly once; the
-- admin can edit/delete them in /admin and they never come back.
--
-- Design notes
-- * Money is stored in kobo (integer) to match Paystack exactly.
-- * inventory_items.secret holds the account/code to deliver.
--   It must NEVER be readable by anonymous/authenticated clients:
--   RLS is enabled with NO public policies on inventory/orders/
--   deliveries/store_meta, so only the service-role key
--   (server-side) can touch them. Products/variants are public
--   read-only; there are deliberately NO public write policies, so
--   shoppers can read active products but can never change prices.
--   Admin CRUD goes through server-side API routes with the
--   service-role key. Mapping: Product fields -> same-named columns
--   (sales -> sales_count, warrantyDays -> warranty_days,
--   deliveryNote -> delivery_note); Variant.id -> sku,
--   priceNgn -> price_kobo (= priceNgn*100),
--   compareAtNgn -> compare_at_kobo.
-- * order_items/deliveries carry name/sku snapshots and their
--   variant FKs are ON DELETE SET NULL, so editing/deleting a
--   product or plan never breaks past order history or deliveries.
-- * Delivery is email + order page ONLY (deliveries.channel =
--   'email'/'web'). WhatsApp 09017020999 is support contact only.
-- * Atomic allocation: fulfill_order() locks the order row, then
--   one available inventory row per unit with
--   SELECT ... FOR UPDATE SKIP LOCKED, inside one transaction —
--   two buyers paying at the same second can never receive the
--   same account, and re-calling it is idempotent.
-- ============================================================

create extension if not exists pgcrypto;

create table if not exists products (
  id            uuid primary key default gen_random_uuid(),
  slug          text unique not null,
  name          text not null,
  category      text not null,
  tagline       text,
  description   text,
  features      jsonb not null default '[]',
  emoji         text,
  gradient      text,
  badge         text,
  rating        numeric(2,1) default 5.0,
  sales_count   integer not null default 0,
  warranty_days integer not null default 30,
  delivery_note text,
  active        boolean not null default true,
  featured      boolean not null default false,
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists variants (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references products(id) on delete cascade,
  sku             text unique not null,          -- e.g. 'capcut-pro-1m'
  label           text not null,                 -- '1 Month'
  duration_days   integer not null,
  price_kobo      integer not null check (price_kobo >= 0),
  compare_at_kobo integer,
  active          boolean not null default true,
  position        integer not null default 0,
  updated_at      timestamptz not null default now()
);

create table if not exists orders (
  id              uuid primary key default gen_random_uuid(),
  order_code      text unique not null,         -- 'ORD-XXXXXX' shown to buyer
  reference       text unique not null,         -- Paystack reference
  customer_name   text not null,
  email           text not null,
  whatsapp        text not null,
  total_kobo      integer not null,
  status          text not null default 'pending_payment'
                  check (status in ('pending_payment','paid','delivered','failed','refunded')),
  created_at      timestamptz not null default now(),
  paid_at         timestamptz
);

create table if not exists inventory_items (
  id          uuid primary key default gen_random_uuid(),
  variant_id  uuid not null references variants(id) on delete cascade,
  secret      text not null,                    -- account details / code
  status      text not null default 'available'
              check (status in ('available','reserved','sold')),
  order_id    uuid references orders(id) on delete set null,
  created_at  timestamptz not null default now(),
  sold_at     timestamptz
);
create index if not exists inventory_available_idx
  on inventory_items (variant_id) where status = 'available';

create table if not exists order_items (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references orders(id) on delete cascade,
  variant_id      uuid references variants(id) on delete set null,
  variant_sku     text,                          -- snapshot at purchase
  product_slug    text,                          -- snapshot at purchase
  product_name    text,                          -- snapshot at purchase
  variant_label   text,                          -- snapshot at purchase
  qty             integer not null check (qty > 0),
  unit_price_kobo integer not null,
  position        integer not null default 0
);

create table if not exists deliveries (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references orders(id) on delete cascade,
  variant_id        uuid references variants(id) on delete set null,
  variant_sku       text,                        -- snapshot at delivery
  inventory_item_id uuid unique references inventory_items(id) on delete set null,
  secret_snapshot   text not null,
  channel           text not null default 'email'
                    check (channel in ('email','web')),
  delivered_at      timestamptz not null default now()
);

-- One-time flags (e.g. catalog_seeded so example products seed once
-- and never return after the admin deletes them).
create table if not exists store_meta (
  key   text primary key,
  value text
);

-- For databases created from an earlier version of this file:
alter table products    add column if not exists featured boolean not null default false;
alter table products    add column if not exists position integer not null default 0;
alter table products    add column if not exists updated_at timestamptz not null default now();
alter table variants    add column if not exists position integer not null default 0;
alter table variants    add column if not exists updated_at timestamptz not null default now();
alter table order_items add column if not exists variant_sku text;
alter table order_items add column if not exists product_slug text;
alter table order_items add column if not exists product_name text;
alter table order_items add column if not exists variant_label text;
alter table order_items add column if not exists position integer not null default 0;
alter table deliveries  add column if not exists variant_sku text;

-- ---------- Row Level Security ----------
alter table products        enable row level security;
alter table variants        enable row level security;
alter table inventory_items enable row level security;
alter table orders          enable row level security;
alter table order_items     enable row level security;
alter table deliveries      enable row level security;
alter table store_meta      enable row level security;

-- Public catalog: read-only for everyone.
drop policy if exists "public read products" on products;
create policy "public read products" on products for select using (active);
drop policy if exists "public read variants" on variants;
create policy "public read variants" on variants for select using (active);

-- inventory_items / orders / order_items / deliveries / store_meta:
-- intentionally NO policies. Only the service-role key (used
-- exclusively in server-side API routes) can access them.
-- Never expose SUPABASE_SERVICE_ROLE_KEY to the browser.

-- ---------- Atomic allocation + fulfillment ----------
-- Called by the server after Paystack verification / webhook.
-- Safe to call repeatedly and concurrently: the order row lock
-- serializes duplicate calls, and already-delivered orders return
-- their existing deliveries without allocating new stock.
create or replace function fulfill_order(p_order_id uuid)
returns setof deliveries
language plpgsql
security definer
set search_path = public
as $$
declare
  item record;
  inv  inventory_items%rowtype;
  v_sku text;
  n    integer;
begin
  -- Serialize concurrent fulfillment attempts for this order
  -- (verify endpoint + webhook can race each other).
  perform 1 from orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND %', p_order_id;
  end if;

  -- Idempotency: if deliveries already exist, return them.
  if exists (select 1 from deliveries where order_id = p_order_id) then
    return query select * from deliveries where order_id = p_order_id
                 order by delivered_at;
    return;
  end if;

  for item in select * from order_items where order_id = p_order_id
              order by position loop
    select sku into v_sku from variants where id = item.variant_id;
    for n in 1..item.qty loop
      -- Lock exactly one available item; SKIP LOCKED means a
      -- concurrent fulfillment grabs a different row instead
      -- of blocking or double-selling this one.
      select * into inv
        from inventory_items
       where variant_id = item.variant_id and status = 'available'
       order by created_at
       limit 1
       for update skip locked;

      if not found then
        raise exception 'OUT_OF_STOCK variant %', item.variant_id;
      end if;

      update inventory_items
         set status = 'sold', order_id = p_order_id, sold_at = now()
       where id = inv.id;

      insert into deliveries (order_id, variant_id, variant_sku,
                              inventory_item_id, secret_snapshot, channel)
      values (p_order_id, item.variant_id, coalesce(v_sku, item.variant_sku),
              inv.id, inv.secret, 'email');
    end loop;
  end loop;

  update orders set status = 'delivered', paid_at = coalesce(paid_at, now())
   where id = p_order_id;

  return query select * from deliveries where order_id = p_order_id
               order by delivered_at;
end;
$$;

-- Available stock per plan sku (one query for shop/admin pages;
-- returns counts only, never secrets).
create or replace function stock_counts()
returns table (sku text, available integer)
language sql stable security definer set search_path = public as $$
  select v.sku, count(i.id)::integer
    from variants v
    left join inventory_items i
      on i.variant_id = v.id and i.status = 'available'
   group by v.sku;
$$;

-- Admin dashboard totals in one query.
create or replace function admin_stats()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total_orders',     (select count(*) from orders),
    'delivered_orders', (select count(*) from orders where status = 'delivered'),
    'revenue_kobo',     (select coalesce(sum(total_kobo), 0) from orders
                          where status in ('paid','delivered')),
    'available_stock',  (select count(*) from inventory_items where status = 'available'),
    'sold_stock',       (select count(*) from inventory_items where status = 'sold'),
    'total_products',   (select count(*) from products),
    'active_products',  (select count(*) from products where active)
  );
$$;

-- Server-only functions: revoke direct execution from public roles;
-- the service role (used by the app server) bypasses this.
revoke all on function fulfill_order(uuid) from public, anon, authenticated;
revoke all on function stock_counts()      from public, anon, authenticated;
revoke all on function admin_stats()       from public, anon, authenticated;

-- Table/function privileges for the server role. Newer Supabase projects
-- (sb_secret_ keys) do not always auto-grant these to service_role, which
-- shows up as "permission denied for table ..." (42501) from PostgREST.
-- RLS stays enabled; service_role bypasses RLS but still needs grants.
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public
  grant all privileges on tables to service_role;
alter default privileges in schema public
  grant all privileges on sequences to service_role;
