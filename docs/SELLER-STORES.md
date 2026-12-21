# Seller stores (premium rebuild, sellerStoreVersion 10)

- Plans: Free 5 products; Pro ₦3,000/30 days, 20 products; Max
  (DB plan `premium`) ₦7,500/30 days, unlimited, custom domain.
  One-off payment (wallet/Paystack + PIN), no auto-renew.
- One-time ₦1,000 store creation fee after application, before
  approval/opening, shown on /sell, application and dashboard.
  Wallet/Paystack + PIN, idempotent by reference, webhook safety
  net, reversal marks fee unpaid. Existing approved stores are
  grandfathered — no retro charge.
- Server enforces product limits on create and re-show. Expiry:
  7-day grace at plan limit, then effective Free and excess live
  products hidden publicly (oldest first kept), never deleted.
- Seller dashboard: usage, sales, stock/hide/show, orders,
  settings, plans, fee payment. Storefront: premium hero,
  search/sort, quantity/total, stock states, policies footer.
- SQL: run `supabase/seller-store-premium.sql` once (idempotent)
  before collecting creation fees.
