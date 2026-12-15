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
