# Digit Socialz — operations runbook

Last updated: 2026-12-20 (Batch 5, audit items 25–29).
Companion docs: `README.md` (product/setup), `CLOUDFLARE.md` (hosting/env).
This file is for the owner/admin. It contains **no secrets** — never add
keys, passwords, tokens or customer delivery details here.

## Current state (2026-12-20)

- Live on Cloudflare Workers (free) at https://digitsocialz.com.ng
  (root + www). Netlify is a backup only — commits carry `[skip netlify]`,
  never remove `keep_vars` from `wrangler.jsonc`.
- Paystack is still in **test mode**. Real sales start only after the
  launch steps at the bottom of this file.
- Live and proven: shop/wallet/PIN, data + airtime (MTN data via
  Vtyield, other networks/airtime via ClubKonnect), support tickets +
  Telegram support/admin bots, seller stores on subdomains, Boost
  (ReallySimpleSocial; one TikTok likes service test-delivered,
  558 orderable services on with automatic stability switch-off).
- Electricity, cable TV and exam PINs are **off** (hidden and blocked
  before any wallet debit) until tested and re-enabled in admin.
- Quick truth check anytime: `GET /api/health` (booleans only, no
  secrets). Key fields: `batch1Version`…`batch5Version`, `paystackMode`,
  `emailOk`, `walletReady`, `vtuReady`, `supportReady`,
  `supportLatestReady`, `adminAuditReady`, `perfIndexesReady`,
  `smmServicesOn`, `productCounts`.

## Database backup & restore (audit 28)

There was no written backup routine before this file. Do this:

1. **Check what Supabase already keeps:** Supabase dashboard → your
   project → **Database → Backups**. Note what is listed (daily
   backups / point-in-time recovery depend on plan). If the page
   shows no backups on the current plan, the manual export below is
   the only copy — treat it as required, not optional.
2. **Manual export (weekly, and before running any new SQL file):**
   Supabase dashboard → **SQL Editor** is for queries, not exports.
   For a full dump use the connection string from **Project Settings
   → Database** with `pg_dump` on a computer:
   `pg_dump "<connection string>" --no-owner --no-privileges -f digit-socialz-YYYYMMDD.sql`
   The connection string contains the database password — never paste
   it into chat, code or this repo. Alternatively export the critical
   tables from **Table Editor → Export** (CSV) if `pg_dump` is not
   available: `orders`, `order_items`, `deliveries`, `inventory_items`,
   `wallets`, `wallet_transactions`, `products`, `variants`,
   `support_tickets`, `support_messages`, `seller_stores`.
3. **Store exports safely:** keep at least the last 4 weekly exports
   somewhere that is **not** this repo and not only on one phone
   (e.g. a private cloud drive folder). Exports contain customer
   emails and delivered stock credentials — treat them like passwords.
4. **Restore drill (once, before launch):** create a *separate* free
   Supabase project, run the SQL files in the order listed below,
   restore the latest dump into it, and confirm row counts for orders
   and wallets match production. Never test a restore over the live
   project.
5. **Real restore:** stop taking orders first (turn services off in
   admin / put Paystack back to test keys), restore into a fresh
   project, point `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in
   Cloudflare at it, redeploy, check `/api/health`, then reopen.
   Auth users live in Supabase Auth — a database dump alone does not
   recreate logins, so prefer Supabase's own backup/restore when
   available and use dumps as the fallback.

## SQL files — what proves each one ran (audit 29)

All files in `supabase/` are idempotent (safe to re-run). Run them in
Supabase → SQL Editor. Health probes added in Batch 5:

| File | Purpose | Health proof |
|---|---|---|
| `schema.sql` | core store tables | `supabaseOk: true` |
| `wallet.sql` | wallet + ledger | `walletReady: true` |
| `vtu.sql` (+ `vtu-pricing-20261216.sql`) | data/airtime | `vtuReady: true` |
| `support.sql` (latest) | tickets, routing, Telegram, force-logout, dedupe | `supportReady` + `supportLatestReady: true` |
| `admin-audit.sql` | admin audit log | `adminAuditReady: true` |
| `admin-telegram.sql` | admin bot state | `adminTelegramReady: true` |
| `seller-stores.sql` | seller stores/plans | `sellerStoresReady: true` |
| `smm.sql` | Boost services/orders | `smmReady: true` |
| `transaction-pin.sql` | payment PIN | `pinReady: true` |
| `product-logo.sql` | product logos | admin logo upload works |
| `batch1-security.sql` | Batch 1 money/security | `batch1Version: 1` (code marker) |
| `perf-indexes.sql` | query indexes only | `perfIndexesReady` (needs next row) |
| `health-probes.sql` | read-only RPC so health can see indexes | `perfIndexesReady` becomes true/false instead of `null` |

`perfIndexesReady: null` means `health-probes.sql` has not been run
yet — unknown, not broken. Run it once, then health tells you plainly
whether `perf-indexes.sql` still needs running (`false`) or is done
(`true`). Same reading for `supportLatestReady` / `adminAuditReady`:
`false` = re-run that file once (safe), then re-check health.

## Support operations (audit 28)

- **Channels:** website ticket first (`/contact`, replies in account +
  email), WhatsApp backup only. Delivery is email + order page only,
  never WhatsApp.
- **Agents:** admin creates each agent with a Support ID in
  `/ds-control`. One linked Telegram per agent; new-device sign-in
  needs the Telegram code. Agents see only assigned + unassigned
  tickets; admin sees all chats, internal notes and the audit log.
- **Fair routing:** new tickets auto-assign to the online, linked
  agent with the least work. Agents must use `/online` / `/offline`
  honestly — offline agents receive nothing, and a ticket with no
  agent reply for 15 minutes escalates/reassigns automatically.
  Check the workload report in admin weekly so salaried agents share
  work fairly.
- **Daily checks:** unassigned/escalated tickets, tickets awaiting
  agent reply, support bot linked (`telegramConfigured` +
  `supportLatestReady` in health).
- **Agent tools:** read-only order/VTU lookup, resend delivery email,
  requery stuck VTU. Agents never see delivery credentials, wallet
  balances, provider cost or profit, and cannot refund manually —
  refunds are automatic (wallet) or admin-handled.
- **When someone leaves:** deactivate the agent in admin, unlink
  Telegram, and force-logout (needs latest `support.sql` —
  `supportLatestReady: true`). Rotate anything they knew.
- **Provider float alerts:** if Vtyield/ClubKonnect/ReallySimpleSocial
  float runs out, customers see a short "busy, try again shortly"
  message and admin + linked agents get an instant Telegram alert
  naming the amount needed. Fund the provider, then tell affected
  customers to retry. Keep float topped up *before* it empties —
  check balances in admin/provider dashboards weekly and before any
  promotion.

## Email operations (audit 27)

- Provider: Brevo (`BREVO_API_KEY` + `EMAIL_FROM` in Cloudflare;
  Resend is the fallback code path). Health shows `emailOk` and
  `emailSenderVerified` — both should be `true`.
- **Failure alerts (Batch 5):** if a delivery or support email fails
  to send in production, admin gets a Telegram alert (plus
  `ADMIN_ALERT_EMAIL` if set), throttled to one per kind/provider per
  10 minutes. The customer still has the order page/ticket. On an
  alert: check Brevo sender status and remaining quota, check
  `EMAIL_FROM`, then resend from support/admin if needed.
- **Quota:** Brevo free sending is capped (check the exact remaining
  quota in the Brevo dashboard — it is shared by delivery, ticket and
  alert mail). Watch it during launch week; a paid tier or verified
  domain sender is a launch decision, not an emergency fix.
- **Deliverability (owner dashboard steps):** verify the sending
  domain in Brevo (Senders & IP → Domains) and add the DKIM/DMARC
  DNS records it shows in Cloudflare DNS, then set `EMAIL_FROM` to an
  address on the domain. Until then mail may come from a rewritten
  sender and land in spam more often. Test with a real inbox after
  any change.
- Copy rule: emails are ticket-first; WhatsApp appears only as
  "WhatsApp backup".

## SEO operations (audit 25–26)

- Sitemap: https://digitsocialz.com.ng/sitemap.xml — public pages
  only, fixed honest `lastModified` dates (update the date in
  `src/app/sitemap.ts` when a page's content materially changes).
  Every public page carries its own canonical (`/sell` was fixed in
  Batch 5 — it previously inherited the homepage canonical).
- Search Console ownership + sitemap submission were completed
  2026-12-18 — do not redo setup. **Due 2026-12-21:** check Search
  Console → Pages/Indexing (and a `site:digitsocialz.com.ng` search)
  and record whether pages are indexed. Search Console is the
  authoritative source; a plain web search showing nothing yet is
  not proof of a problem for a days-old domain.
- Shop/product/account/admin pages are intentionally behind sign-in /
  noindex. Do not add them to the sitemap.
- The words banned from visitor-visible copy stay banned in titles,
  metadata and emails too — check before publishing new pages.

## Deploy & rollback

- Deploy = push to GitHub `main` with `[skip netlify]` in the commit
  message; Cloudflare builds and deploys automatically. Verify after
  every deploy: `/api/health` version markers, home, `/sell`,
  `/sitemap.xml`, and one signed-in flow on a phone (fresh tab,
  dark + light).
- Checkpoint before each batch: tarball in `~/workspace/backups/`
  (`digital-store-before-<batch>-<date>.tar.gz`, excluding
  `node_modules`/`.next`/`.open-next`).
- Rollback: redeploy the previous commit in Cloudflare (Workers &
  Pages → digit-socialz → Deployments → rollback), or push the
  checkpoint contents. Env vars/secrets live in Cloudflare, not in
  code — a rollback never needs secret values re-entered.
- Never remove `keep_vars` from `wrangler.jsonc` (deploys would wipe
  dashboard plain-text variables).

## Owner-only dashboard actions (cannot be done from code)

1. Top up provider float (ReallySimpleSocial first — it was under
   ₦40 on 2026-12-20; also Vtyield and ClubKonnect) and confirm
   balances before real customer volume.
2. Run `supabase/health-probes.sql` once, check `/api/health`
   (`perfIndexesReady`, `supportLatestReady`, `adminAuditReady`),
   and re-run any file health reports as `false`.
3. Confirm Supabase backups (Database → Backups) and do the first
   manual export + restore drill above.
4. Brevo: verify domain sender + DKIM/DMARC in Cloudflare DNS;
   confirm remaining email quota.
5. Domain: confirm auto-renewal is ON at WhoGoHost (renewal around
   2027-12-16).
6. Paystack profile: confirm industry/category/description and payout
   bank. **Live keys + live webhook only at launch**, together with
   `PAYSTACK_EXPECTED_MODE=live`, after real catalogue/stock are in
   and test/placeholder products are deleted.
7. Search Console indexing check on 2026-12-21.
8. Phone confirmation (fresh tab, signed in/out, dark/light) after
   each design-affecting batch.
