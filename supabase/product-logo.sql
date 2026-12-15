-- ============================================================
-- Digit Socialz — product logos (idempotent)
-- Run ONCE in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run.
--
-- What this adds:
--  * products.logo_url — public URL of the admin-uploaded product
--    logo (Supabase Storage bucket "product-logos"). The bucket is
--    created automatically by the app on first upload via the
--    Storage API; this file also creates it in SQL so the setup is
--    complete even before the first upload.
--  * order_items.product_logo_url — logo snapshot taken at purchase
--    time, so order history keeps its logo even if the product is
--    later edited or deleted.
--
-- The app works BEFORE this file is run: catalog reads ignore the
-- missing columns and product/order writes retry without them
-- (logos uploaded in that window are not persisted). Run this file,
-- then upload/save the logo again in /admin.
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
