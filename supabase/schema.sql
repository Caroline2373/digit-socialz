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

-- ============================================================
-- WALLET (appended; identical to supabase/wallet.sql, which is the
-- standalone one-time migration for existing databases)
-- ============================================================
-- ============================================================
-- Digit Socialz — customer wallet migration
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run (idempotent). Until this is run, the app degrades
-- gracefully: wallet pages show "being set up", the wallet checkout
-- option is disabled, and Paystack checkout keeps working as before.
--
-- Design notes
-- * One wallet per customer account. wallets.user_id is the Supabase
--   Auth user id (uuid). Deliberately NO foreign key to auth.users:
--   the server talks to the DB with the service-role key only, and a
--   hard FK would make account deletion / data fixes brittle. The
--   app only ever passes the authenticated customer's own uid.
-- * Money is integer kobo (100 kobo = ₦1), matching Paystack.
--   wallet_transactions.amount_kobo is SIGNED (+ credit, - debit);
--   balance_after_kobo records the balance after a successful
--   transaction and stays NULL for pending/failed ones.
-- * reference is UNIQUE and is the idempotency key for every money
--   movement: deposit = 'wdep_…', wallet order payment = the order
--   reference, automatic refund = 'refund_<order reference>'.
--   Retrying a credit/debit with the same reference returns the
--   existing transaction and never moves money twice.
-- * All balance changes go through the wallet_credit / wallet_debit
--   RPCs below: advisory lock on the reference + row lock on the
--   wallet, inside one transaction. Balances can never go negative
--   (check constraint + debit guard raising INSUFFICIENT_BALANCE).
-- * RLS is enabled with NO policies: anonymous/authenticated clients
--   can never read or write wallets; only the service-role key
--   (server-side API routes) can. Never expose that key.
-- * orders gains user_id (account that placed the order; NULL on
--   legacy guest orders) and payment_method ('paystack' | 'wallet').
-- ============================================================

create extension if not exists pgcrypto;

create table if not exists wallets (
  user_id      uuid primary key,              -- Supabase Auth uid
  email        text,
  balance_kobo bigint not null default 0 check (balance_kobo >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists wallet_transactions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references wallets(user_id),
  type               text not null
                     check (type in ('deposit','payment','refund','adjustment')),
  amount_kobo        bigint not null check (amount_kobo <> 0),  -- signed
  balance_after_kobo bigint check (balance_after_kobo is null or balance_after_kobo >= 0),
  status             text not null default 'pending'
                     check (status in ('pending','successful','failed')),
  reference          text unique not null,    -- idempotency key
  order_code         text,                    -- 'ORD-XXXXXX' when tied to an order
  description        text,
  metadata           jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists wallet_transactions_user_created_idx
  on wallet_transactions (user_id, created_at desc);
create index if not exists wallet_transactions_order_code_idx
  on wallet_transactions (order_code) where order_code is not null;
create index if not exists wallets_email_idx on wallets (email);

-- Orders: link to the account + record how it was paid.
alter table orders add column if not exists user_id uuid;
alter table orders add column if not exists payment_method text not null default 'paystack';
do $$
begin
  alter table orders
    add constraint orders_payment_method_check
    check (payment_method in ('paystack','wallet'));
exception
  when duplicate_object then null;
end $$;
create index if not exists orders_user_id_idx
  on orders (user_id, created_at desc) where user_id is not null;

-- ---------- Row Level Security ----------
alter table wallets             enable row level security;
alter table wallet_transactions enable row level security;
-- Intentionally NO policies (see header): service-role only.

-- ---------- Internal: transaction -> jsonb payload ----------
create or replace function wallet_txn_payload(
  p_txn wallet_transactions,
  p_balance_kobo bigint,
  p_already_applied boolean
)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', p_txn.id,
    'user_id', p_txn.user_id,
    'type', p_txn.type,
    'amount_kobo', p_txn.amount_kobo,
    'balance_after_kobo', p_txn.balance_after_kobo,
    'status', p_txn.status,
    'reference', p_txn.reference,
    'order_code', p_txn.order_code,
    'description', p_txn.description,
    'metadata', p_txn.metadata,
    'created_at', p_txn.created_at,
    'updated_at', p_txn.updated_at,
    'balance_kobo', p_balance_kobo,
    'already_applied', p_already_applied
  );
$$;

-- ---------- Create a pending deposit (before Paystack initialize) ----------
-- Idempotent by reference: re-calling with the same reference/owner/
-- amount returns the existing row; a mismatched reuse is an error.
create or replace function wallet_create_pending_deposit(
  p_user_id uuid,
  p_email text,
  p_amount_kobo bigint,
  p_reference text,
  p_description text default 'Wallet deposit',
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet wallets%rowtype;
  v_txn    wallet_transactions%rowtype;
begin
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'WALLET_INVALID_AMOUNT';
  end if;
  if p_reference is null or length(trim(p_reference)) = 0 then
    raise exception 'WALLET_INVALID_REFERENCE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_reference, 0));

  insert into wallets (user_id, email) values (p_user_id, nullif(trim(p_email), ''))
  on conflict (user_id) do nothing;
  select * into v_wallet from wallets where user_id = p_user_id for update;

  select * into v_txn from wallet_transactions where reference = p_reference for update;
  if found then
    if v_txn.user_id <> p_user_id or v_txn.type <> 'deposit'
       or v_txn.amount_kobo <> p_amount_kobo then
      raise exception 'WALLET_REFERENCE_CONFLICT %', p_reference;
    end if;
    return wallet_txn_payload(v_txn, v_wallet.balance_kobo, v_txn.status = 'successful');
  end if;

  insert into wallet_transactions
    (user_id, type, amount_kobo, balance_after_kobo, status, reference,
     order_code, description, metadata)
  values
    (p_user_id, 'deposit', p_amount_kobo, null, 'pending', p_reference,
     null, p_description, coalesce(p_metadata, '{}'::jsonb))
  returning * into v_txn;

  return wallet_txn_payload(v_txn, v_wallet.balance_kobo, false);
end;
$$;

-- ---------- Credit a wallet (deposit / refund / adjustment) ----------
-- Atomic + idempotent by reference. A pending (or previously failed)
-- transaction with this reference is completed exactly once; an
-- already-successful one is returned unchanged.
create or replace function wallet_credit(
  p_user_id uuid,
  p_email text,
  p_amount_kobo bigint,
  p_reference text,
  p_type text default 'deposit',
  p_order_code text default null,
  p_description text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet wallets%rowtype;
  v_txn    wallet_transactions%rowtype;
  v_found  boolean;
begin
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'WALLET_INVALID_AMOUNT';
  end if;
  if p_type not in ('deposit','refund','adjustment') then
    raise exception 'WALLET_INVALID_TYPE %', p_type;
  end if;
  if p_reference is null or length(trim(p_reference)) = 0 then
    raise exception 'WALLET_INVALID_REFERENCE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_reference, 0));

  insert into wallets (user_id, email) values (p_user_id, nullif(trim(p_email), ''))
  on conflict (user_id) do nothing;
  select * into v_wallet from wallets where user_id = p_user_id for update;

  select * into v_txn from wallet_transactions where reference = p_reference for update;
  v_found := found;
  if v_found then
    if v_txn.user_id <> p_user_id or v_txn.type <> p_type
       or v_txn.amount_kobo <> p_amount_kobo
       or (v_txn.order_code is not null and p_order_code is not null
           and v_txn.order_code <> p_order_code) then
      raise exception 'WALLET_REFERENCE_CONFLICT %', p_reference;
    end if;
    if v_txn.status = 'successful' then
      return wallet_txn_payload(v_txn, v_wallet.balance_kobo, true);
    end if;
  end if;

  update wallets
     set balance_kobo = balance_kobo + p_amount_kobo,
         email = coalesce(nullif(trim(p_email), ''), email),
         updated_at = now()
   where user_id = p_user_id
  returning * into v_wallet;

  if v_found then
    update wallet_transactions
       set status = 'successful',
           balance_after_kobo = v_wallet.balance_kobo,
           order_code = coalesce(p_order_code, order_code),
           description = coalesce(p_description, description),
           metadata = coalesce(metadata, '{}'::jsonb) || coalesce(p_metadata, '{}'::jsonb),
           updated_at = now()
     where id = v_txn.id
    returning * into v_txn;
  else
    insert into wallet_transactions
      (user_id, type, amount_kobo, balance_after_kobo, status, reference,
       order_code, description, metadata)
    values
      (p_user_id, p_type, p_amount_kobo, v_wallet.balance_kobo, 'successful',
       p_reference, p_order_code, p_description, coalesce(p_metadata, '{}'::jsonb))
    returning * into v_txn;
  end if;

  return wallet_txn_payload(v_txn, v_wallet.balance_kobo, false);
end;
$$;

-- ---------- Debit a wallet (order payment / adjustment) ----------
-- Atomic + idempotent by reference. Raises INSUFFICIENT_BALANCE
-- (with the current balance in the message) instead of ever letting
-- the balance go negative; in that case nothing is recorded.
create or replace function wallet_debit(
  p_user_id uuid,
  p_email text,
  p_amount_kobo bigint,
  p_reference text,
  p_type text default 'payment',
  p_order_code text default null,
  p_description text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet wallets%rowtype;
  v_txn    wallet_transactions%rowtype;
  v_found  boolean;
begin
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'WALLET_INVALID_AMOUNT';
  end if;
  if p_type not in ('payment','adjustment') then
    raise exception 'WALLET_INVALID_TYPE %', p_type;
  end if;
  if p_reference is null or length(trim(p_reference)) = 0 then
    raise exception 'WALLET_INVALID_REFERENCE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_reference, 0));

  insert into wallets (user_id, email) values (p_user_id, nullif(trim(p_email), ''))
  on conflict (user_id) do nothing;
  select * into v_wallet from wallets where user_id = p_user_id for update;

  select * into v_txn from wallet_transactions where reference = p_reference for update;
  v_found := found;
  if v_found then
    if v_txn.user_id <> p_user_id or v_txn.type <> p_type
       or v_txn.amount_kobo <> -p_amount_kobo
       or (v_txn.order_code is not null and p_order_code is not null
           and v_txn.order_code <> p_order_code) then
      raise exception 'WALLET_REFERENCE_CONFLICT %', p_reference;
    end if;
    if v_txn.status = 'successful' then
      return wallet_txn_payload(v_txn, v_wallet.balance_kobo, true);
    end if;
  end if;

  if v_wallet.balance_kobo < p_amount_kobo then
    raise exception 'INSUFFICIENT_BALANCE balance_kobo=% required_kobo=%',
      v_wallet.balance_kobo, p_amount_kobo;
  end if;

  update wallets
     set balance_kobo = balance_kobo - p_amount_kobo,
         email = coalesce(nullif(trim(p_email), ''), email),
         updated_at = now()
   where user_id = p_user_id
  returning * into v_wallet;

  if v_found then
    update wallet_transactions
       set status = 'successful',
           balance_after_kobo = v_wallet.balance_kobo,
           order_code = coalesce(p_order_code, order_code),
           description = coalesce(p_description, description),
           metadata = coalesce(metadata, '{}'::jsonb) || coalesce(p_metadata, '{}'::jsonb),
           updated_at = now()
     where id = v_txn.id
    returning * into v_txn;
  else
    insert into wallet_transactions
      (user_id, type, amount_kobo, balance_after_kobo, status, reference,
       order_code, description, metadata)
    values
      (p_user_id, p_type, -p_amount_kobo, v_wallet.balance_kobo, 'successful',
       p_reference, p_order_code, p_description, coalesce(p_metadata, '{}'::jsonb))
    returning * into v_txn;
  end if;

  return wallet_txn_payload(v_txn, v_wallet.balance_kobo, false);
end;
$$;

-- ---------- Mark a pending transaction failed ----------
-- Only pending rows move; a successful transaction is returned as-is
-- (money already moved — never rewrite it to failed).
create or replace function wallet_mark_failed(
  p_reference text,
  p_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn     wallet_transactions%rowtype;
  v_balance bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_reference, 0));
  select * into v_txn from wallet_transactions where reference = p_reference for update;
  if not found then
    return jsonb_build_object('found', false, 'reference', p_reference);
  end if;
  if p_user_id is not null and v_txn.user_id <> p_user_id then
    raise exception 'WALLET_REFERENCE_CONFLICT %', p_reference;
  end if;
  if v_txn.status = 'pending' then
    update wallet_transactions
       set status = 'failed', updated_at = now()
     where id = v_txn.id
    returning * into v_txn;
  end if;
  select balance_kobo into v_balance from wallets where user_id = v_txn.user_id;
  return wallet_txn_payload(v_txn, coalesce(v_balance, 0), v_txn.status = 'successful')
         || jsonb_build_object('found', true);
end;
$$;

-- Server-only: no direct execution or table access for public roles.
revoke all on function wallet_txn_payload(wallet_transactions, bigint, boolean)
  from public, anon, authenticated;
revoke all on function wallet_create_pending_deposit(uuid, text, bigint, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function wallet_credit(uuid, text, bigint, text, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function wallet_debit(uuid, text, bigint, text, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function wallet_mark_failed(text, uuid)
  from public, anon, authenticated;
revoke all on table wallets, wallet_transactions from public, anon, authenticated;

grant usage on schema public to service_role;
grant all privileges on table wallets, wallet_transactions to service_role;
grant execute on function wallet_create_pending_deposit(uuid, text, bigint, text, text, jsonb)
  to service_role;
grant execute on function wallet_credit(uuid, text, bigint, text, text, text, text, jsonb)
  to service_role;
grant execute on function wallet_debit(uuid, text, bigint, text, text, text, text, jsonb)
  to service_role;
grant execute on function wallet_mark_failed(text, uuid) to service_role;

-- ============================================================
-- PERFORMANCE INDEXES (appended; identical to
-- supabase/perf-indexes.sql, the standalone idempotent file to
-- run on an existing database)
-- ============================================================
-- Digit Socialz — performance indexes (optional, idempotent)
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run. The app works identically before and after this
-- file: these are plain indexes only, no schema/behaviour change.
-- Tables are small today, so the (brief) write lock of a normal
-- CREATE INDEX is fine; no CONCURRENTLY needed.
--
-- Every index below is justified by an actual query in the code
-- (cited inline). Deliberately NOT added:
--  * products(category) / products(featured): category/featured
--    filtering happens client-side after the whole (small,
--    admin-managed) catalog is loaded; no SQL query filters on them.
--  * products(slug), variants(sku), orders(order_code),
--    orders(reference), wallet_transactions(reference),
--    wallets(user_id): already UNIQUE / PRIMARY KEY, i.e. indexed.
--  * wallet_transactions(user_id, created_at desc),
--    wallet_transactions(order_code), orders(user_id, created_at
--    desc): already created by supabase/wallet.sql (re-stated at
--    the bottom, guarded, so this file is self-contained).
-- ============================================================

-- Catalog reads: sbCatalog() in src/lib/store.ts filters
-- active = true and orders by position, created_at on every
-- home/shop/product/API load.
create index if not exists products_active_position_idx
  on products (active, position, created_at);

-- Embedded variants(*) join in sbCatalog()/sbProductRow() and the
-- variant cascade when a product is deleted. FK columns are not
-- auto-indexed in Postgres.
create index if not exists variants_product_position_idx
  on variants (product_id, position);

-- Admin order list: listOrders() orders by created_at desc.
create index if not exists orders_created_at_idx
  on orders (created_at desc);

-- Order history by account email (legacy guest orders):
-- listOrdersByEmail()/listOrdersForCustomer() match email
-- case-insensitively (ilike, no wildcards) + order by created_at
-- desc. createOrder() stores emails lowercased, so lower(email)
-- is the exact-match key this supports.
create index if not exists orders_email_lower_created_idx
  on orders (lower(email), created_at desc);

-- admin_stats() RPC: delivered count + revenue sum filter on
-- status; including total_kobo lets the sum be index-only.
create index if not exists orders_status_created_idx
  on orders (status, created_at desc) include (total_kobo);

-- Embedded order_items(*) on EVERY order read (sbOrderRow,
-- listOrders, listOrdersForCustomer) + cascade on order delete.
create index if not exists order_items_order_position_idx
  on order_items (order_id, position);

-- Variant delete sets order_items.variant_id / deliveries.variant_id
-- to NULL (ON DELETE SET NULL) — without these, deleting a plan
-- seq-scans order history. Partial: most rows keep their variant.
create index if not exists order_items_variant_idx
  on order_items (variant_id) where variant_id is not null;
create index if not exists deliveries_variant_idx
  on deliveries (variant_id) where variant_id is not null;

-- deliveriesForOrder() + fulfill_order()'s idempotency check and
-- return query filter/order by (order_id, delivered_at).
create index if not exists deliveries_order_delivered_idx
  on deliveries (order_id, delivered_at);

-- fulfill_order() allocation: variant_id + status='available'
-- ordered by created_at (FIFO); stock_counts() joins on
-- variant_id + status; admin_stats() counts by status; plan
-- removal deletes available rows by variant. Superset of the
-- original partial inventory_available_idx (kept, harmless).
create index if not exists inventory_variant_status_created_idx
  on inventory_items (variant_id, status, created_at);
create index if not exists inventory_status_idx
  on inventory_items (status);

-- Order delete sets inventory_items.order_id to NULL.
create index if not exists inventory_order_idx
  on inventory_items (order_id) where order_id is not null;

-- Wallet indexes (already in wallet.sql). Guarded so this file
-- also runs cleanly on a database where wallet.sql has not been
-- run yet — those statements are simply skipped there.
do $$
begin
  if to_regclass('public.wallet_transactions') is not null then
    execute 'create index if not exists wallet_transactions_user_created_idx
               on wallet_transactions (user_id, created_at desc)';
    execute 'create index if not exists wallet_transactions_order_code_idx
               on wallet_transactions (order_code) where order_code is not null';
  end if;
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'orders'
       and column_name = 'user_id'
  ) then
    execute 'create index if not exists orders_user_id_idx
               on orders (user_id, created_at desc) where user_id is not null';
  end if;
end $$;

-- ============================================================
-- Product logos (same as supabase/product-logo.sql; idempotent).
-- App works before this runs: writes retry without logo columns.
-- ============================================================

alter table products    add column if not exists logo_url text;
alter table order_items add column if not exists product_logo_url text;

-- Public bucket for product logos. Public read is intended: logos
-- are storefront artwork. Writes only happen server-side with the
-- service-role key (admin upload endpoint), which bypasses RLS;
-- no public write policies are created here.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-logos',
  'product-logos',
  true,
  307200, -- 300KB cap; the admin uploader compresses to ~200KB
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
