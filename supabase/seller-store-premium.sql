-- Digit Socialz — seller premium rebuild + ₦1,000 creation fee.
-- Idempotent, safe to re-run. Run in Supabase SQL Editor.
-- Existing approved stores are grandfathered (no retro charge).
alter table public.seller_stores add column if not exists creation_fee_paid_at timestamptz;
alter table public.seller_stores add column if not exists creation_fee_ref text not null default '';
alter table public.seller_stores add column if not exists creation_fee_method text not null default '';
alter table public.seller_stores add column if not exists creation_fee_grandfathered boolean not null default false;
update public.seller_stores set creation_fee_grandfathered = true
  where status in ('active','suspended') and creation_fee_paid_at is null
    and coalesce(reviewed_at, created_at) < timestamptz '2026-12-21 00:00:00+01';
alter table public.seller_plan_payments drop constraint if exists seller_plan_payments_plan_check;
alter table public.seller_plan_payments add constraint seller_plan_payments_plan_check
  check (plan in ('pro','premium','creation'));
create index if not exists seller_products_store_created_idx
  on public.seller_products (store_id, created_at);
grant all on public.seller_stores, public.seller_plan_payments to service_role;
notify pgrst, 'reload schema';
