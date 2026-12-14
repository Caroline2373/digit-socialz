# ⚡ Digit Socialz — Full Automated Sales Website

A mobile-first, dark premium storefront for selling AI tools, CapCut editing
accounts and other digital products in Nigeria, with **fully automated
delivery**: customer pays → payment is verified → one stock item is allocated
atomically → account details are **delivered to the customer's email and
shown on their order page**. Built with Next.js (App Router, TypeScript) +
Tailwind CSS, ready for Vercel.

**Confirmed store details**
- Store name: **Digit Socialz**
- WhatsApp **support** number: **09017020999** (wa.me/2349017020999) —
  support contact only, **never a delivery channel**
- Delivery: **email + order page only**
- Payments: **Paystack** (owner already has an account)
- Products & prices: **entered and changed anytime by the admin** in
  `/admin` — nothing is hardcoded
- Hosting: **Vercel** (owner has Vercel + GitHub accounts)

> **Current status: production code complete, not deployed.**
> The Supabase data layer is implemented: set `SUPABASE_URL` +
> `SUPABASE_SERVICE_ROLE_KEY` (after running `supabase/schema.sql`)
> and the store switches from the in-memory demo to permanent
> Supabase storage automatically — no code change. Until then it
> runs as a demo (placeholder seed products/prices, demo payments,
> data resets on restart). Remaining launch work is accounts/keys
> only: Supabase project, Paystack keys, email sender, deploy.

---

## Run locally

```bash
cd digital-store
npm install
cp .env.example .env.local   # optional for demo; edit values as needed
npm run dev                  # http://localhost:3000
```

Try the full automation in demo mode:
1. Open the shop → pick **CapCut Pro → 1 Month → Buy Now**
2. Fill name/email/WhatsApp → **Pay** (demo mode simulates success)
3. You land on the order page with the delivered (demo) account details;
   the same delivery is emailed (logged to the server console in demo)
4. Copy the **Order ID**, then test **Track Order** with that ID + email
5. Visit **/admin** (demo password: `change-me-admin`) to manage
   products/prices, see the order, revenue, stock, and add real stock

Production build check: `npm run build && npm start`

## What's inside

| Route | What it does |
|---|---|
| `/` | Hero, trust badges, categories, featured/best sellers, how-it-works, reviews, FAQ |
| `/shop` | Search + category filter + sorting (live catalog) |
| `/product/[slug]` | Plan/duration variants, live stock, warranty, Buy Now / Add to Cart |
| `/cart`, `/checkout` | Cart, order summary, customer details, payment (live prices) |
| `/order/[id]` | Order success + delivered credentials (email must match) |
| `/track` | Order lookup by Order ID + email |
| `/admin` | Password-gated: **product/price manager**, stats, add-stock form, orders |
| `GET /api/products` | Public live catalog (active products, stock counts) |
| `GET/POST /api/admin/products` | Admin: list all products / create product |
| `PUT/PATCH/DELETE /api/admin/products/[slug]` | Admin: edit product/plans/prices, toggle active/featured, delete |
| `POST /api/orders` | Create pending order (prices taken from live catalog) |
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
- `src/lib/notify.ts` — **email delivery only** (Resend; no WhatsApp delivery)
- `supabase/schema.sql` — production DB schema, RLS, atomic `fulfill_order()` RPC

## Managing products & prices (admin)

Products and prices are **not hardcoded**. In **/admin → Products & prices**:

- **➕ New product** — name, category (type a new one anytime), tagline,
  description, "what you get" list, emoji/colour/badge, warranty days,
  delivery info, and one or more **plans** (label e.g. "1 Month",
  duration days, **price ₦**, optional crossed-out "was" price).
- **✏️ Edit** — change anything above, add/remove plans, change prices.
  The product link (`/product/<slug>`) stays fixed so shared links work.
- **★ Feature / Unfeature** — featured products lead the home page
  "Best sellers" section.
- **Deactivate / Activate** — hide a product from home/shop/product
  pages (and block purchase) without deleting it; plans can also be
  switched off individually in the editor.
- **Delete** — permanently removes the product and its unsold stock
  (sold order history is kept). Prefer Deactivate for temporary hides.
- **Stock** — each plan shows its live stock count (⚠️ when ≤ 2).
  New plans start at 0; load accounts with the **Add stock** form
  (one account per `---`-separated block). Removing a plan removes
  its unsold stock.

Every change reflects **immediately** on the home page, shop, product
pages, cart and checkout, and new orders always charge the current
admin price. With Supabase connected (below) edits are **permanent**;
in demo mode they live in server memory and reset on restart. The
/admin header always shows which mode you're in.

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
4. Paste them into **Vercel → your project → Settings → Environment
   Variables** (never into code, chat, or GitHub):
   - `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` = public key
   - `PAYSTACK_SECRET_KEY` = secret key
   Apply to **Production** (and Preview if you want test deploys),
   then **redeploy** so the new values take effect. The moment the
   secret key exists, demo payment mode turns off automatically.
5. Back in Paystack **Settings → API Keys & Webhooks**, set the
   **Webhook URL** to `https://YOUR-DOMAIN/api/paystack/webhook`
   (your `*.vercel.app` URL works). This guarantees email/order-page
   delivery even if the buyer closes the browser after paying.
6. Test end-to-end with Paystack's test card `4084 0840 8408 4081`,
   any future expiry, CVV `408`, PIN `0000`, OTP `123456`. Confirm the
   delivery email + order page, then swap in the live keys and update
   the webhook URL if the domain changes.

## Going live: Supabase (permanent database) — exact steps

The code is already done. You only create the project, run one SQL
file, and paste two values into Vercel. **Never paste the
service_role key into chat, code, or GitHub — only into Vercel env
vars (step 4).**

1. Create a free project at https://supabase.com (pick a region close
   to Nigeria, e.g. EU West). Wait for it to finish provisioning.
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
3. Go to **Settings → API** and copy two values: **Project URL** and
   the **service_role** secret key. (The anon key is not needed.)
4. In **Vercel → your project → Settings → Environment Variables**,
   add `SUPABASE_URL` = Project URL and `SUPABASE_SERVICE_ROLE_KEY` =
   service_role key (Production; add Preview too if you want).
5. **Redeploy** (Deployments → ⋯ → Redeploy, or push a commit). Env
   vars only take effect on a new deployment.
6. Open the site once. On first request the example catalog (9
   products, placeholder prices, **zero stock** — nothing fake is
   sellable) is seeded into Supabase exactly once. Then in **/admin**:
   confirm the header says "Data store: Supabase — … permanent",
   edit prices/products or delete the examples (deleted examples
   never come back), and load real stock with the Add stock form.

Order matters: run the SQL (step 2) **before** setting the env vars —
with the vars set but no tables, the site will error loudly instead
of silently losing orders. To return to demo mode, remove the two
env vars and redeploy.

## Email delivery (read before launch)

Delivery is **email + order page**. The order page always works; the
email needs a sender setup:

- **Resend (current code):** create an account at https://resend.com,
  set `RESEND_API_KEY` in Vercel. ⚠️ **Without a verified domain,
  Resend cannot email your customers.** The `onboarding@resend.dev`
  test sender only delivers to the email address that owns the
  Resend account — every customer email is refused (403). To email
  arbitrary customers you must verify a domain you own (Resend →
  Domains → add the DNS records shown) and set `EMAIL_FROM` to an
  address on that domain, e.g. `orders@yourdomain.com`. A domain is
  the recommended long-term setup (best deliverability, branded
  sender). Until then, deliveries still show on the order page, but
  no customer email is sent.
- **No-domain alternative (option, not implemented):** Brevo
  (https://brevo.com) free plan (300 emails/day) lets you verify a
  **single sender email address** by clicking a confirmation link —
  no domain/DNS needed — and then send to any customer. Caveats:
  free-mail senders (e.g. Gmail) get rewritten to an `@brevosend.com`
  From address, and deliverability is weaker than a verified domain.
  Switching would be a small change in `src/lib/notify.ts`; ask
  before switching providers.

## Deploy to Vercel (owner has Vercel + GitHub)

1. Push this folder to a GitHub repo.
2. https://vercel.com → **Add New → Project** → import the repo.
   Framework preset: **Next.js** (auto-detected). No build changes.
3. Add **Environment Variables** (from `.env.example`):
   `NEXT_PUBLIC_SITE_NAME=Digit Socialz`,
   `NEXT_PUBLIC_WHATSAPP_NUMBER=2349017020999`,
   `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY`,
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `ADMIN_PASSWORD` (a strong password!), `RESEND_API_KEY`, `EMAIL_FROM`.
   (Supabase steps + order: see "Going live: Supabase" above.)
4. Click **Deploy** → free `your-project.vercel.app` URL.
5. Set the Paystack webhook to that domain, run a test purchase
   end-to-end, add real products/prices/stock in `/admin`, then add a
   custom domain under **Project → Settings → Domains** when ready.

⚠️ Do not announce Digit Socialz publicly until Paystack live keys,
Supabase, Resend email, a strong `ADMIN_PASSWORD`, and real
products/stock are in place — in demo mode payments are simulated
and data resets.

## Launch checklist

- [x] Store name: **Digit Socialz**
- [x] WhatsApp support number: **09017020999** (support only)
- [x] Delivery channel: **email + order page only**
- [x] Products/prices admin-managed in `/admin` (not hardcoded)
- [x] Paystack account exists; Vercel + GitHub accounts exist
- [x] Supabase data layer implemented in code (auto-switches on env vars)
- [ ] Supabase project created + `supabase/schema.sql` run + 2 env vars in Vercel + redeploy
- [ ] Enter real products/plans/prices in `/admin` + load real stock
- [ ] Paystack test keys in Vercel → test purchase → live keys + webhook
- [ ] Email sender: Resend + verified domain (`RESEND_API_KEY`, `EMAIL_FROM`),
      or Brevo single-sender as a no-domain stopgap (see "Email delivery")
- [ ] Strong `ADMIN_PASSWORD` set in Vercel
- [ ] Deploy to Vercel (needs owner's go-ahead)
- [ ] Domain name (optional at first; free `*.vercel.app` works)
- [ ] Warranty/replacement policy wording per product
- [ ] Real customer reviews to replace the placeholder ones
