# ⚡ Digit Socialz — Full Automated Sales Website

A mobile-first, dark premium storefront for selling AI tools, CapCut editing
accounts and other digital products priced in naira, with **fully automated
delivery**: customer pays → payment is verified → one stock item is allocated
atomically → account details are **delivered to the customer's email and
shown on their order page**. Built with Next.js (App Router, TypeScript) +
Tailwind CSS, hosted on **Cloudflare Workers** (free) at
https://digitsocialz.com.ng since 2026-12-16. Netlify is kept only as
a backup — commits carry `[skip netlify]` (see `CLOUDFLARE.md`).
Operations (backups, support, email, SEO, SQL inventory):
`docs/OPS-RUNBOOK.md`.

**Confirmed store details**
- Store name: **Digit Socialz**
- WhatsApp **support** number: **09017020999** (wa.me/2349017020999) —
  support contact only, **never a delivery channel**
- Delivery: **email + order page only**
- Payments: **Paystack** (owner already has an account)
- Products & prices: **entered and changed anytime by the admin** in
  `/ds-control` — nothing is hardcoded
- Hosting: **Cloudflare Workers** via `@opennextjs/cloudflare`
  (GitHub repo `Caroline2373/digit-socialz`, push to `main` deploys;
  Netlify backup only)

> **Current status (2026-12-20): live on Cloudflare, not yet
> launched for real sales.** Paystack is still in **test mode** and
> the catalogue still holds placeholder products. Live and proven:
> shop/wallet/transaction PIN, data + airtime (MTN data via Vtyield,
> other networks/airtime via ClubKonnect), support tickets with
> Telegram support/admin bots, seller stores on subdomains, and the
> Boost panel (ReallySimpleSocial). Electricity/cable/exam PINs are
> off until tested. Remaining launch work is owner dashboard steps
> only — see "Owner-only dashboard actions" in
> `docs/OPS-RUNBOOK.md` (provider float, real catalogue/stock,
> Paystack live keys + webhook last). `GET /api/health` reports the
> live version markers and schema probes.

---

## Run locally

```bash
cd digital-store
npm install
cp .env.example .env.local   # optional for demo; edit values as needed
npm run dev                  # http://localhost:3000
```

Try the full automation in demo mode:
1. Register / log in (browsing and ordering are members-only), then
   open the shop → pick **CapCut Pro → 1 Month → Buy Now**
2. Fill name/email/WhatsApp → **Pay** (demo mode simulates success)
3. You land on the order page with the delivered (demo) account details;
   the same delivery is emailed (logged to the server console in demo)
4. Copy the **Order ID**, then test **Track Order** with that ID + email
5. Visit **/ds-control** (demo password: `change-me-admin`) to manage
   products/prices, see the order, revenue, stock, and add real stock

Production build check: `npm run build && npm start`

## What's inside

| Route | What it does |
|---|---|
| `/` | Public front door: hero, categories, locked product preview (sign in to view prices), how-it-works, FAQ |
| `/shop` | **Sign-in required.** Search + category filter + sorting (live catalog) |
| `/product/[slug]` | **Sign-in required.** Plan/duration variants, live stock, warranty, Buy Now / Add to Bag |
| `/cart`, `/checkout` | **Sign-in required.** Bag, order summary, customer details, payment (live prices) |
| `/order/[id]` | Order success + delivered credentials (email must match) |
| `/track` | Order lookup by Order ID + email |
| `/ds-control` | Password-gated: **product/price manager**, stats, add-stock form, orders |
| `GET /api/products` | Live catalog (active products, stock counts) — **sign-in required (401 otherwise)** |
| `GET/POST /api/admin/products` | Admin: list all products / create product |
| `PUT/PATCH/DELETE /api/admin/products/[slug]` | Admin: edit product/plans/prices, toggle active/featured, delete |
| `POST /api/orders` | Create pending order — **sign-in required**, order email must match the account (prices from live catalog) |
| `POST /api/paystack/initialize` | Start Paystack checkout (demo flag when no key) |
| `POST /api/paystack/verify` | Verify payment → auto-deliver by email + order page (idempotent) |
| `POST /api/paystack/webhook` | Paystack webhook → auto-deliver even if tab closed |
| `POST /api/track`, `/api/admin/login`, `/api/admin/stock` | Tracking, admin login, add stock |

Key code:
- `src/lib/data.ts` — site config (Digit Socialz, WhatsApp support
  number) + **seed** example products only
- `src/lib/store.ts` — data store with two modes behind one async
  API: **Supabase** (production, when env vars are set) or in-memory
  **demo** (otherwise). Admin CRUD, orders, stock, atomic
  fulfillment (`fulfill_order()` RPC in Supabase mode)
- `src/lib/supabase.ts` — tiny server-only PostgREST client
  (service-role key; never reaches the browser)
- `src/components/ProductManager.tsx` — admin product/price editor UI
- `src/lib/payments.ts` — Paystack initialize/verify/webhook + demo mode
- `src/lib/notify.ts` — **email delivery only** (Brevo if
  `BREVO_API_KEY` set, else Resend if `RESEND_API_KEY` set, else
  console-log demo; no WhatsApp delivery)
- `supabase/schema.sql` — production DB schema, RLS, atomic `fulfill_order()` RPC

## Managing products & prices (admin)

Products and prices are **not hardcoded**. In **/ds-control → Products & prices**:

- **New product** — name, category (type a new one anytime), tagline,
  description, "what you get" list, product logo (below), badge, warranty days,
  delivery info, and one or more **plans** (label e.g. "1 Month",
  duration days, **price ₦**, optional crossed-out "was" price).
- **Edit** — change anything above, add/remove plans, change prices.
  The product link (`/product/<slug>`) stays fixed so shared links work.
- **Feature / Unfeature** — featured products lead the home page
  "Best sellers" section.
- **Deactivate / Activate** — hide a product from home/shop/product
  pages (and block purchase) without deleting it; plans can also be
  switched off individually in the editor.
- **Delete** — permanently removes the product and its unsold stock
  (sold order history is kept). Prefer Deactivate for temporary hides.
- **Stock** — each plan shows its live stock count (marked low when ≤ 2).
  New plans start at 0; load accounts with the **Add stock** form
  (one account per `---`-separated block). Removing a plan removes
  its unsold stock.

- **Product logo** — in the Add/Edit form, upload a PNG, JPG, WebP or
  SVG. It is centre-cropped square and compressed to about 200KB in
  the browser, stored in the public Supabase Storage bucket
  `product-logos` (created automatically on first upload), and shown
  on product cards/search, the product page, bag, checkout, purchases
  and orders. Replace or Remove it anytime; with no logo, shoppers
  see a round orange first-letter badge. One-time setup: run
  `supabase/product-logo.sql` in the Supabase SQL Editor (idempotent;
  also appended to `supabase/schema.sql`). The app works before that
  SQL runs — product saves still succeed, the logo just is not
  persisted until the SQL is run and the product is saved again.
  In demo mode the logo is kept in memory as a data URL.

Every change reflects **immediately** on the home page, shop, product
pages, cart and checkout, and new orders always charge the current
admin price. With Supabase connected (below) edits are **permanent**;
in demo mode they live in server memory and reset on restart. The
The /ds-control header always shows which mode you're in.

## Admin security

The dashboard lives at **`/ds-control`** (the old `/admin` address
returns 404 and nothing on the public site links to it). Layers:

- **Password** — `ADMIN_PASSWORD` (strong + unique; admin is
  disabled in production until it is set). Login is rate-limited
  and protected by Turnstile when the Turnstile keys are set.
- **Two-factor (TOTP)** — sign in once with the password and the
  dashboard shows a setup panel: add Digit Socialz to an
  authenticator app (tap the link or type the secret), test the
  6-digit code, then save the secret in the host as a secret named
  `ADMIN_TOTP_SECRET`. From then on, login needs password + code.
  Lost the authenticator? Clear `ADMIN_TOTP_SECRET` in the host to
  reset to password-only, then set it up again. Optional recovery
  codes: put comma-separated SHA-256 hashes of offline codes in
  `ADMIN_TOTP_RECOVERY_HASHES`; a recovery code can replace the
  6-digit code once (remove its hash after use).
- **Session** — httpOnly, SameSite=Strict, Secure cookie that
  expires by itself within 12 hours. Log out from the dashboard
  header.
- **Audit log** — run `supabase/admin-audit.sql` once in the
  Supabase SQL Editor; logins, product changes, stock additions
  and logo uploads are then recorded (IPs hashed) and shown at
  the bottom of the dashboard. Until then it silently no-ops.
- **Login alerts** — set `ADMIN_ALERT_EMAIL` to get an email
  (via the configured Brevo/Resend provider) on every successful
  admin login. Unset = no alerts.
- **Headers** — CSP (self + Turnstile/Paystack only),
  frame-ancestors 'none', nosniff, Referrer-Policy,
  Permissions-Policy and HSTS on every route.
- Also turn on 2FA for the Cloudflare, GitHub, Supabase and
  Paystack accounts themselves — those are the master keys.
  Cloudflare Access in front of `/ds-control` is a good extra
  door once the custom domain is connected.

## Delivery rules

- **Email + order page only.** After verified payment the account is
  emailed to the address entered at checkout and shown on
  `/order/[id]` (re-viewable via Track Order with order ID + email).
- **WhatsApp 09017020999 is support only** — questions, warranty
  replacements, order help. Nothing is delivered via WhatsApp, and
  the checkout form says so.

## Going live: Paystack (owner already has an account)

1. Log in at https://dashboard.paystack.com.
2. Go to **Settings → API Keys & Webhooks**.
3. Use the **Test / Live** toggle at the top of that page. Start with
   **Test**: copy the **Public Key** (`pk_test_…`) and **Secret Key**
   (`sk_test_…`). Later repeat with **Live** keys (`pk_live_…` /
   `sk_live_…`) — note live keys only appear after business activation.
4. Paste them into **Netlify → your site → Site configuration →
   Environment variables** (never into code, chat, or GitHub):
   - `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` = public key
   - `PAYSTACK_SECRET_KEY` = secret key
   Then **redeploy** (Deploys → Trigger deploy → Deploy site) so
   the new values take effect — Netlify env changes only apply to
   new deploys. The moment the secret key exists, real Paystack
   checkout turns on automatically.
5. Back in Paystack **Settings → API Keys & Webhooks**, set the
   **Webhook URL** to `https://YOUR-DOMAIN/api/paystack/webhook`
   (your `*.netlify.app` URL works). This guarantees email/order-page
   delivery even if the buyer closes the browser after paying.
6. Test end-to-end with Paystack's test card `4084 0840 8408 4081`,
   any future expiry, CVV `408`, PIN `0000`, OTP `123456`. Confirm the
   delivery email + order page, then swap in the live keys and update
   the webhook URL if the domain changes.

## Going live: Supabase (permanent database) — exact steps

The code is already done. You only create the project, run one SQL
file, and paste two values into Netlify. **Never paste the secret
key into chat, code, or GitHub — only into Netlify env vars
(step 4).**

1. Create a free project at https://supabase.com (pick a region close
   to your customers, e.g. EU West). Wait for it to finish provisioning.
2. In the Supabase dashboard: **SQL Editor → New query**, paste the
   entire contents of `supabase/schema.sql`, click **Run**. This
   creates `products`, `variants`, `inventory_items`, `orders`,
   `order_items`, `deliveries`, `store_meta`, enables row-level
   security (catalog public read-only; stock secrets/orders/admin
   writes are service-role-only, so only the server-side admin API
   can change products/prices), and installs the atomic
   `fulfill_order()` function (`SELECT … FOR UPDATE SKIP LOCKED`, so
   the same account can never be sold twice, even with simultaneous
   payments).
3. Go to **Settings → API Keys** and copy two values: **Project URL**
   and the **secret key**. New Supabase projects show it under
   **Secret keys** as `sb_secret_...` — that is the one to use (the
   code sends new-style keys in the `apikey` header only; they are
   not JWTs). Older projects may instead show a legacy
   **service_role** JWT (`eyJ...`) — that also works. Do **not** use
   the publishable/anon key (`sb_publishable_...`): it cannot bypass
   RLS, so stock/order writes would fail.
4. In **Netlify → your site → Site configuration → Environment
   variables**, add `SUPABASE_URL` = Project URL and
   `SUPABASE_SERVICE_ROLE_KEY` = the `sb_secret_...` secret key (or
   legacy service_role JWT). The env var name stays
   `SUPABASE_SERVICE_ROLE_KEY` either way.
5. **Redeploy** (Deploys → Trigger deploy, or push a commit). Env
   vars only take effect on a new deployment.
6. Open the site once. On first request the example catalog (9
   products, placeholder prices, **zero stock** — nothing fake is
   sellable) is seeded into Supabase exactly once. Then in **/ds-control**:
   confirm the header says "Data store: Supabase — … permanent",
   edit prices/products or delete the examples (deleted examples
   never come back), and load real stock with the Add stock form.

Order matters: run the SQL (step 2) **before** setting the env vars —
with the vars set but no tables, the site will error loudly instead
of silently losing orders. To return to demo mode, remove the two
env vars and redeploy.

## Email delivery (read before launch)

Delivery is **email + order page**. The order page always works; the
email needs a sender setup. Both providers below are implemented in
`src/lib/notify.ts` — pick one by setting its env vars in Cloudflare
(**Workers & Pages → digit-socialz → Settings → Variables and
Secrets**), then redeploy.
If both keys are set, **Brevo wins**. With neither set, emails are
only logged to the server console (demo mode — customers get no
email, order page still works).

### Option A — Brevo, no domain needed (fastest launch)

Brevo's free plan (300 emails/day) lets you verify a **single sender
email address** — no domain/DNS needed — and then send to any
customer:

1. Create a free account at https://brevo.com.
2. **Verify a single sender:** in Brevo, go to **Settings →
   Senders & IP → Senders → Add a sender**, enter the email address
   you want delivery emails sent from, and click the confirmation
   link Brevo sends to that inbox. The sender must show as verified
   before it can send.
3. **Create an API key:** **Settings → SMTP & API → API Keys →
   Generate a new API key**. Copy it now (it is shown once).
4. In **Netlify → your site → Site configuration → Environment
   variables**, add:
   - `BREVO_API_KEY` = the API key from step 3 (paste it only into
     Netlify — never into code, GitHub, or chat)
   - `EMAIL_FROM` = the verified sender address from step 2, e.g.
     `you@gmail.com` or `Digit Socialz <you@gmail.com>`
5. **Redeploy** (Deploys → Trigger deploy → Deploy site), then run a
   test purchase and confirm the delivery email arrives.

Caveats: free-mail senders (e.g. Gmail) get rewritten to an
`@brevosend.com` From address, and deliverability is weaker than a
verified domain. It is a good launch stopgap; move to Option B when
you have a domain.

### Option B — Resend + verified domain (best long-term)

Create an account at https://resend.com and set `RESEND_API_KEY` in
Netlify. ⚠️ **Without a verified domain, Resend cannot email your
customers.** The `onboarding@resend.dev` test sender only delivers
to the email address that owns the Resend account — every customer
email is refused (403). To email arbitrary customers you must verify
a domain you own (Resend → Domains → add the DNS records shown) and
set `EMAIL_FROM` to an address on that domain, e.g.
`orders@yourdomain.com`, then redeploy. A verified domain gives the
best deliverability and a branded sender. (If you switch from Brevo
to Resend later, also remove `BREVO_API_KEY` from Netlify so Resend
is actually used, then redeploy.)

## Deploy (Cloudflare is the host; Netlify is backup only)

Production deploys: push to GitHub `main` with `[skip netlify]` in
the commit message — Cloudflare builds (`opennextjs-cloudflare`)
and deploys automatically. Full runbook: `CLOUDFLARE.md`. The
Netlify steps below are kept for the backup host only; do not use
Netlify for routine deploys (free credits).

The repo is `Caroline2373/digit-socialz` on GitHub and already
contains `netlify.toml` (build command `npm run build`, Node 22;
Netlify's Next.js Runtime handles publish/functions automatically —
no publish directory to set).

1. Sign up / log in at https://app.netlify.com **with GitHub**
   (the Caroline2373 account, so the repo is visible).
2. **Add new site → Import an existing project → GitHub** →
   authorize Netlify if asked → pick **`digit-socialz`**.
3. Build settings are read from `netlify.toml` — leave them as-is
   and click **Deploy**. You get a free `*.netlify.app` URL. Every
   future push to the repo's `main` branch auto-deploys.
4. Add **Environment variables** (Site configuration → Environment
   variables; full list in `.env.example`):
   `NEXT_PUBLIC_SITE_NAME=Digit Socialz`,
   `NEXT_PUBLIC_WHATSAPP_NUMBER=2349017020999`,
   `ADMIN_PASSWORD` (a strong password — **admin login is disabled
   on the live site until this is set**),
   `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY`
   (**checkout stays closed until the secret key is set**),
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   and email: `BREVO_API_KEY` + `EMAIL_FROM` (verified Brevo
   sender — no domain needed), or `RESEND_API_KEY` + `EMAIL_FROM`
   (verified-domain address). See "Email delivery" above.
   (Supabase steps + order: see "Going live: Supabase" above.
   Do **not** set `ALLOW_DEMO_MODE` on the public site.)
5. **Redeploy** after adding/changing env vars (Deploys → Trigger
   deploy) — changes only apply to new deploys.
6. Set the Paystack webhook to
   `https://YOUR-SITE.netlify.app/api/paystack/webhook`, run a test
   purchase end-to-end, add real products/prices/stock in `/ds-control`,
   then add a custom domain under **Domain management** when ready.

⚠️ The site is safe to deploy publicly before keys exist (admin
disabled, checkout closed, placeholder catalog), but do not announce
Digit Socialz for real sales until Paystack live keys, Supabase,
email sender, a strong `ADMIN_PASSWORD`, and real products/stock
are in place.

## Launch checklist

- [x] Store name: **Digit Socialz**
- [x] WhatsApp support number: 09017020999 (support only, ticket-first)
- [x] Delivery channel: **email + order page only**
- [x] Products/prices admin-managed in `/ds-control` (not hardcoded)
- [x] Live on Cloudflare at digitsocialz.com.ng (2026-12-16);
      Netlify backup only, `[skip netlify]` on commits
- [x] Supabase live (schema + wallet/VTU/support/seller/SMM/PIN SQL);
      health probes confirm each file — see `docs/OPS-RUNBOOK.md`
- [x] Paystack **test** keys live; mode guard blocks test/live mix-ups
- [x] Brevo sender verified + `BREVO_API_KEY`/`EMAIL_FROM` in
      Cloudflare; email failure alerts to admin Telegram (Batch 5)
- [x] Admin password + TOTP two-factor; admin/support Telegram bots
- [x] Data + airtime proven with real deliveries; Boost test-delivered
- [ ] Provider float topped up (ReallySimpleSocial, Vtyield, ClubKonnect)
- [ ] Delete test/placeholder products; enter real catalogue/prices/stock
- [ ] Brevo domain sender + DKIM/DMARC; Supabase backup confirmed +
      first manual export/restore drill (`docs/OPS-RUNBOOK.md`)
- [ ] Domain auto-renewal confirmed; Paystack profile/payout confirmed
- [ ] **Launch only:** Paystack live keys + live webhook +
      `PAYSTACK_EXPECTED_MODE=live` together, then a small real test

## Customer accounts (Supabase Auth)

**Sign-in is required to browse and buy.** The home page is the public
front door (product prices stay locked behind a sign-in preview), while
`/shop`, `/product/*`, `/cart` and `/checkout` redirect signed-out
visitors to `/login?next=<original path>` and return them after login
or registration. `GET /api/products` and `POST /api/orders` enforce the
same wall server-side (401 when signed out), and the order email must
match the account email. `/track` stays accessible with order ID +
email so customers can always reach a delivery. Accounts (`/signup`,
`/login`, `/account` = My purchases with All/Pending/Completed/
Cancelled tabs) show order history and delivered details at
`/account/orders/<order-id>`. Orders record the account user id (see wallet setup below); older
guest orders still match by email so early history is kept. Auth runs
server-side against the Supabase Auth (GoTrue) REST API using the
existing `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` env vars, and
the secret key never reaches the browser. Sessions
are httpOnly cookies (`ds_access`, `ds_refresh`) plus a non-httpOnly
`ds_user` email hint cookie for header/checkout prefill (UI only,
never trusted for authorization).

One-time setup for accounts + wallet:

1. **Authentication → URL Configuration**: set **Site URL** to the
   live store URL (update it when the custom domain connects) and add
   the same URL under **Redirect URLs** (`<site>/**` also works).
   Password-reset emails link back to this URL.
2. **Authentication → Providers → Email**: Email provider enabled,
   **Confirm email OFF**. Registration no longer sends a confirmation
   link: the server creates the account already confirmed (Supabase
   Admin API, `email_confirm: true`) and logs the customer straight
   in. Spam sign-ups are blocked by **Cloudflare Turnstile** instead —
   verified server-side on every sign-up, plus rate limits
   (10/IP/15 min, 3/email/hour; per-instance best-effort, Turnstile is
   the primary defence). Production sign-up **fails closed** until
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (build + runtime variable) and
   `TURNSTILE_SECRET_KEY` (runtime secret) are set — see
   `.env.example` / `CLOUDFLARE.md`. `/api/health` reports
   `turnstileConfigured`.
3. **Wallet**: run `supabase/wallet.sql` once in the SQL Editor.
   Also run `supabase/perf-indexes.sql` once (idempotent database
   indexes for orders/wallet/catalog queries; optional but
   recommended as order volume grows; included in `schema.sql`)
   (idempotent; also included at the end of `supabase/schema.sql` for
   fresh installs). It adds `wallets` + `wallet_transactions` (signed
   ledger, unique reference per entry, atomic credit/debit RPCs that
   can never overdraw or double-credit) and `orders.user_id` /
   `orders.payment_method`. Until it runs, the wallet page shows
   "being set up" and wallet checkout is disabled; Paystack checkout
   is unaffected. `/api/health` reports `walletReady`.
   Deposits (₦100–₦500,000) go through Paystack and credit the wallet
   only after server-side verification (verify endpoint + webhook,
   idempotent by reference). Checkout can pay from wallet balance;
   insufficient balance blocks with a top-up prompt, and a fulfilment
   failure after a debit auto-refunds the wallet.
4. **Order-history binding**: new orders record the account's user id
   and are shown only to that account. Legacy guest orders
   (`user_id` null, placed before accounts existed) still match by
   email so early customers keep their history — the residual risk is
   that whoever registers that email first can see those old orders;
   every new order is id-bound.

**Demo mode** (no `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`):
signup/login/logout and `/account` still work locally, but accounts
are stored in server memory only (salted PBKDF2 password hashes,
`ds_demo` session cookie) and reset on restart. The login/signup
pages show a "Demo mode" note in this state. Never rely on demo
accounts on the public site — connect Supabase first.


## VTU services (data + airtime live; electricity/cable/exam off)

`/services` (sign-in required) sells **data and airtime only** from
the customer wallet (MTN data via Vtyield; other networks and
airtime via ClubKonnect). Electricity, cable TV and exam PIN code
exists but was cut off on 2026-12-17 — hidden and blocked before
any wallet debit until tested and re-enabled in admin. Original
ClubKonnect setup notes: via
ClubKonnect (Nellobyte). Setup: run `supabase/vtu.sql` once,
create a free ClubKonnect account, generate the Developer API
key, add host secrets `CLUBKONNECT_USER_ID` + `CLUBKONNECT_API_KEY`,
fund the ClubKonnect wallet with a small float, then set plan
prices/provider codes in /ds-control (data plan codes come from
their data-plans list; cable package codes from
their cable-packages list — the seeded provider codes are
placeholders and must be replaced with real PRODUCT_CODE /
PACKAGE_ID values before selling data/cable). Leave the
ClubKonnect server-IP whitelist OFF/empty: Cloudflare Workers
egress IPs are dynamic. Routes verified from the Nellobyte
Postman collection (2026-12-16): GET /v1/wallet, POST
/v1/orders/airtime|databundle|cabletv|electricity|waec|jamb,
POST /v1/verify/cabletv|electricity, GET /v1/orders?RequestID=.
Auth is Authorization: Bearer key + X-User-ID only; unknown JSON
fields are rejected. There is no NECO/NABTEB route in REST v1,
so exam PINs stay off by default. Until credentials are set, purchases are
closed and no wallet is debited. Failed deliveries auto-refund;
unknown results are held as pending_review for manual resolution
(never double-sent). Endpoint paths are env-overridable (see
.env.example). Health reports `clubkonnectConfigured` and
`vtuReady` booleans only.

## Customer support sign-in, scoping and routing

Agent sign-in is deliberately simple (no authenticator app, no device
approval queue): first login with the temporary password works as-is so
the agent can set their own password and link Telegram. Once Telegram is
linked, signing in on a **new device** needs the password plus a 6-digit
code the bot sends to their linked Telegram (5 minutes, single use); that
browser then stays trusted for 30 days (password still required). One
linked Telegram per agent. Admin sees **all** tickets, full chats
(including internal notes) and the audit log in `/ds-control`, and can
deactivate, unlink Telegram, or force-logout any agent. Agents only see
tickets assigned to them plus unassigned ones, in the desk and in
Telegram. Telegram webhook retries are deduped by update id. Re-run
`supabase/support.sql` once after deploying this (adds `session_version`
for force-logout and the dedupe table; sign-in codes and scoping work
before the re-run, force-logout needs it).

## Customer support routing (fair workload)

Agents are created by admin with Support IDs and self-link Telegram from
`/ds-support` → My settings. New tickets auto-assign fairly to an online,
active, Telegram-linked agent: fewest open tickets first, then fewest
assignments in the last 7 days, then fewest all-time, then longest since
last assignment. Only the assigned agent is notified. Agents toggle
availability in the desk or with Telegram `/online` / `/offline`
(`/status` checks). Typing `/` in the bot lists every command
(setMyCommands, registered on admin Connect and refreshed on bot
interaction): `/start /online /offline /status /tickets /reply
/claim /resolve /close /history /desk /help`. Replying is effortless: plain text
(no command, no reply-to) goes to the agent's active ticket, else
their latest assigned ticket needing a reply; the Reply button
under a notification opens a force-reply prompt for that ticket;
`/reply` and `/tickets` show tappable ticket buttons to switch; offline agents receive no new tickets and admin sees
online/offline, workload (open, assigned 7d/total, resolved 7d/total,
replies, last assigned) and offline count/time in the Support workload
report. Customer replies go to the assigned agent; if they are offline,
the ticket fairly reassigns. No agent reply within 15 minutes escalates:
an opportunistic sweep on ticket/desk/Telegram activity (no cron) reassigns
away from the previous agent when possible, notifies all online agents +
admin, and audits it. Claim is first-come and cannot steal another agent's
ticket. Re-run `supabase/support.sql` once after deploying routing changes.

Support agents can close a resolved ticket from the desk or Telegram
(Close button or `/close` for the active ticket): closing asks to
confirm, accepts an optional closing message, notifies the customer by
email and in My support, and a customer reply reopens it. The desk
ticket panel and Telegram `/history` / History button show the
customer's recent orders, data/airtime and wallet transactions
(latest first, matched by account/email/phone, masked and read-only —
no delivery credentials, PINs/tokens, provider cost or wallet balance).
