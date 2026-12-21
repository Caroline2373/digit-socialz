-- Digit Socialz — seller earnings ledger (idempotent).
-- Run ONCE in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to re-run. Online seller orders are paid into the Digit
-- Socialz Paystack account; each paid order records exactly one
-- ledger row: gross, platform fee, and the amount owed to the
-- seller. Admin pays sellers out from this ledger (status owed ->
-- paid). Until this runs, amounts stay on seller_orders and the
-- app keeps working; health reports sellerEarningsReady:false.

create table if not exists public.seller_earnings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.seller_orders(id) on delete cascade,
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  order_ref text not null,
  gross_kobo bigint not null,
  platform_fee_kobo bigint not null default 0,
  seller_amount_kobo bigint not null,
  status text not null default 'owed' check (status in ('owed','paid','reversed')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists seller_earnings_store_idx
  on public.seller_earnings (store_id, status, created_at desc);

-- Backfill: every already-paid online order gets its ledger row.
insert into public.seller_earnings
  (order_id, store_id, order_ref, gross_kobo, platform_fee_kobo, seller_amount_kobo, status)
select id, store_id, ref, total_kobo, platform_fee_kobo, seller_amount_kobo, 'owed'
from public.seller_orders
where status in ('paid','fulfilled')
  and payment_reference <> '' and payment_reference not like 'offline_%'
on conflict (order_id) do nothing;

alter table public.seller_earnings enable row level security;
revoke all on public.seller_earnings from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.seller_earnings to service_role;
notify pgrst, 'reload schema';
