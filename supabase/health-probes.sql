-- ============================================================
-- Digit Socialz — health probes RPC (optional, idempotent)
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run. Read-only: creates one function, changes no data.
--
-- Why: /api/health can probe tables/columns over PostgREST, but
-- it cannot see INDEXES that way, so supabase/perf-indexes.sql
-- could not be confirmed from health. This function returns
-- booleans only (no data, no secrets):
--   perf_indexes_ready  — every index from perf-indexes.sql exists
--   support_latest_ready — newest support.sql columns/tables exist
--   admin_audit_ready    — admin_audit_log exists
-- Until this file is run, health reports perfIndexesReady: null
-- (unknown) instead of guessing. After running it, health shows
-- true/false and you know whether perf-indexes.sql still needs
-- running. The app works identically before and after.
-- ============================================================

create or replace function public.ds_health_probes()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'perf_indexes_ready', (
      select count(*) = 15
      from pg_indexes
      where schemaname = 'public'
        and indexname in (
          'products_active_position_idx',
          'variants_product_position_idx',
          'orders_created_at_idx',
          'orders_email_lower_created_idx',
          'orders_status_created_idx',
          'order_items_order_position_idx',
          'order_items_variant_idx',
          'deliveries_variant_idx',
          'deliveries_order_delivered_idx',
          'inventory_variant_status_created_idx',
          'inventory_status_idx',
          'inventory_order_idx',
          'wallet_transactions_user_created_idx',
          'wallet_transactions_order_code_idx',
          'orders_user_id_idx'
        )
    ),
    'support_latest_ready', (
      to_regclass('public.support_telegram_updates') is not null
      and to_regclass('public.support_telegram_messages') is not null
      and exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'support_agents'
                     and column_name = 'session_version')
      and exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'support_agents'
                     and column_name = 'is_online')
      and exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'support_tickets'
                     and column_name = 'escalated_at')
      and exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'support_tickets'
                     and column_name = 'customer_last_read_at')
    ),
    'admin_audit_ready', to_regclass('public.admin_audit_log') is not null
  );
$$;

-- Service-role only: anon/authenticated/public can neither call
-- it nor learn anything from it. The server health route calls
-- it with the service key (which bypasses RLS).
revoke all on function public.ds_health_probes() from public, anon, authenticated;
grant execute on function public.ds_health_probes() to service_role;
