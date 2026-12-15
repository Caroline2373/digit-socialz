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
