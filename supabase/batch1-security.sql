-- Digit Socialz — Batch 1 money/security (2026-12-20). Idempotent:
-- safe to re-run. Run ONCE in Supabase Dashboard -> SQL Editor ->
-- New query -> paste -> Run. The app works before this runs (safe
-- fallbacks); this makes PIN lockout fully atomic and records
-- Paystack disputes/refund events.
--
-- 1) Atomic PIN failed-attempt counting: parallel wrong guesses
--    each increment under a row lock, so the 5-try lock cannot be
--    raced. Returns {failed_attempts, locked}.
create or replace function public.pin_record_failure(
  p_user_id uuid, p_max_fails integer default 5, p_lock_seconds integer default 900)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_fails integer;
  v_locked boolean;
begin
  update public.transaction_pins
     set failed_attempts = failed_attempts + 1,
         updated_at = now()
   where user_id = p_user_id
   returning failed_attempts into v_fails;
  if v_fails is null then
    return jsonb_build_object('failed_attempts', 0, 'locked', false);
  end if;
  v_locked := v_fails >= greatest(p_max_fails, 1);
  if v_locked then
    update public.transaction_pins
       set failed_attempts = 0,
           locked_until = now() + make_interval(secs => greatest(p_lock_seconds, 60)),
           updated_at = now()
     where user_id = p_user_id;
  end if;
  return jsonb_build_object('failed_attempts', v_fails, 'locked', v_locked);
end $$;
revoke all on function public.pin_record_failure(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.pin_record_failure(uuid, integer, integer)
  to service_role;

-- 2) Paystack dispute / chargeback / refund event log (one row per
--    reference+event; webhook upserts, so retries never duplicate).
create table if not exists public.paystack_disputes (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  event text not null,
  status text not null default '',
  amount_kobo bigint,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reference, event)
);
alter table public.paystack_disputes enable row level security;
revoke all on public.paystack_disputes from anon, authenticated;
grant all on public.paystack_disputes to service_role;

-- 3) Seller stock: never negative (app decrements with a
--    compare-and-swap; this is the database backstop).
alter table public.seller_products
  drop constraint if exists seller_products_stock_nonneg;
alter table public.seller_products
  add constraint seller_products_stock_nonneg
  check (stock is null or stock >= 0);

-- 4) Seller plan payments: one paid row per reference is already
--    unique; index lookups by store for dispute handling.
create index if not exists seller_plan_payments_store_idx
  on public.seller_plan_payments (store_id, created_at desc);

notify pgrst, 'reload schema';
