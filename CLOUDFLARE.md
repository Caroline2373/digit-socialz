# Digit Socialz on Cloudflare — runbook

> **Current state (2026-12-20):** live at https://digitsocialz.com.ng
> (root + www, wildcard seller subdomains). Paystack still **test
> mode**. Deploy = push to GitHub `main` with `[skip netlify]`;
> Cloudflare auto-deploys. Verify `/api/health` version markers
> (`batch1Version`…`batch5Version`) after each deploy. Day-to-day
> operations, backups, support/email/SEO runbooks and the SQL-file
> inventory live in `docs/OPS-RUNBOOK.md`. The setup steps below are
> kept as the rebuild-from-scratch record.

Why: Netlify free plan = 300 credits/month, 15 credits per production
deploy (17 deploys burned 255). Cloudflare Workers free plan has no
deploy credits (500 builds/month on Pages-style builds, unlimited
bandwidth, commercial use allowed). The store runs on Cloudflare
Workers via the `@opennextjs/cloudflare` adapter. Netlify remains
configured (`netlify.toml`) as a backup — do not delete it.

Verified locally before first deploy:
- `npx opennextjs-cloudflare build` succeeds.
- Worker upload 8,144 KiB, **gzip 1,867 KiB** — under the 3 MiB
  free-plan compressed size limit.
- `wrangler dev` (Workers runtime, demo mode): home, standalone
  login/signup, sign-in wall, demo signup/login, demo order →
  delivered with copyable delivery box, account history, admin
  login, Paystack webhook HMAC, health and legal pages all pass.
- Plain `npm run build` still passes (Netlify path intact).

## 1. Create the Cloudflare account (owner, ~2 min)

1. Go to https://dash.cloudflare.com/sign-up — sign up free with the
   owner's main email. No card required for the free plan.
2. Verify the email link Cloudflare sends.

## 2. Deploy the store (pick ONE route)

### Route A — GitHub import (recommended, auto-deploys on push)

1. Cloudflare dashboard → **Workers & Pages** → **Create** →
   **Workers** → **Import a repository** (connect GitHub, select
   `Caroline2373/digit-socialz`, branch `main`).
2. Build settings:
   - **Build command:** `npx opennextjs-cloudflare build`
   - **Deploy command:** `npx opennextjs-cloudflare deploy`
     (if the form asks for a single command, use
     `npm run deploy` — it runs both)
   - Root directory: `/` (repo root)
3. Before the first deploy finishes, add the environment variables
   (step 3) — `NEXT_PUBLIC_*` values are baked in at build time, so
   they must exist before building. If the first build already ran
   without them, add them and redeploy (builds are free).

### Route B — Wrangler from a computer

```bash
npm install
npx wrangler login          # opens browser, authorise
npm run deploy              # opennextjs-cloudflare build + deploy
```

## 3. Environment variables (names only — values from Netlify)

Copy every value from Netlify (Site configuration → Environment
variables) into Cloudflare: **Workers & Pages → digit-socialz →
Settings → Variables and Secrets**. Add secrets as type **Secret**,
the rest as plain text. Also add the `NEXT_PUBLIC_*` ones as
**build variables** if the dashboard separates build/runtime vars.

> ⚠️ `wrangler.jsonc` sets `"keep_vars": true` — never remove it.
> Without it, every deploy deletes plain-text dashboard variables
> (secrets survive), which silently broke Supabase/Paystack-public/
> email config on 2026-12-15 until the vars were re-added.

| Name | Type | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_NAME` | text | `Digit Socialz` |
| `NEXT_PUBLIC_SITE_URL` | text | see step 5 — set to the final domain |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | text | `2349017020999` |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | text | `pk_test_…` for now |
| `PAYSTACK_SECRET_KEY` | **secret** | `sk_test_…` for now |
| `SUPABASE_URL` | text | same as Netlify |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret** | same as Netlify |
| `ADMIN_PASSWORD` | **secret** | same as Netlify |
| `ADMIN_TOTP_SECRET` | **secret** | two-factor secret from the /ds-control setup panel (add after testing the code) |
| `ADMIN_TOTP_RECOVERY_HASHES` | **secret** | optional recovery-code SHA-256 hashes, comma-separated |
| `ADMIN_ALERT_EMAIL` | plain | optional: email alert on admin login |
| `BREVO_API_KEY` | **secret** | same as Netlify |
| `EMAIL_FROM` | text | same as Netlify |
| `RESEND_API_KEY` | secret | only if used (currently Brevo) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | text | Turnstile widget site key — set as BOTH build + runtime variable |
| `TURNSTILE_SECRET_KEY` | **secret** | Turnstile secret key, runtime only |
| `CLUBKONNECT_USER_ID` | **secret** | VTU provider UserID (clubkonnect.com → Developer API) |
| `TELEGRAM_BOT_TOKEN` | **secret** | Telegram support bot token from @BotFather; the ONLY Telegram value to add — after saving it, tap **Connect Telegram bot** in admin (/ds-control → Support) once and the server registers the webhook. Unset = Telegram off |
| `TELEGRAM_BOT_USERNAME` | plain var | OPTIONAL override only; defaults to `digitsocialzsupport_bot` in code — do not add unless the bot is renamed |
| `TELEGRAM_WEBHOOK_SECRET` | **secret** | OPTIONAL override only; derived from the bot token server-side when unset — do not add |
| `ADMIN_TELEGRAM_BOT_TOKEN` | **secret** | Admin bot token from @BotFather (separate owner-only bot); run `supabase/admin-telegram.sql`, then tap **Connect admin bot** in /ds-control → Admin Telegram bot. Unset = admin bot off |
| `ADMIN_TELEGRAM_BOT_USERNAME` | plain var | `digitsocialzadmin_bot` |
| `ADMIN_TELEGRAM_WEBHOOK_SECRET` | **secret** | random secret you invent; server registers it with Telegram on Connect (derived from token if unset) |
| `VTYIELD_API_KEY` | **secret** | MTN data provider live key (vtyield.com → API Keys); MTN plans sync via admin Fetch Vtyield MTN plans |
| `CLUBKONNECT_API_KEY` | **secret** | VTU provider API key; purchases stay closed until both set + supabase/vtu.sql run + float funded. Leave ClubKonnect IP whitelist OFF (Workers IPs are dynamic) |
| `SMM_API_URL` | plain | Boost provider API base (`https://reallysimplesocial.com/api/v2`) |
| `SMM_API_KEY` | **secret** | Boost provider key; rotate in provider + here together |
| `SMM_ENABLED` | plain | `true` = Boost on (admin can still switch services) |
| `PAYSTACK_EXPECTED_MODE` | plain | leave unset in test; set `live` together with live keys at launch (mode guard) |
| `ADMIN_SESSION_VERSION` | plain | optional; bump to revoke all admin sessions immediately |
| `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION` | plain | optional search-engine tokens (DNS TXT preferred; Search Console already verified 2026-12-18) |
| `ALLOW_DEMO_MODE` | — | **do not set** in production |

Never paste secret values into code, GitHub, or chat. Local preview
uses `.dev.vars` (copy `.dev.vars.example`, gitignored).

## 4. Test on the Cloudflare address first

Deploy gives a `https://digit-socialz.<account>.workers.dev` URL.
Before touching the domain, verify:
- `…workers.dev/api/health` — all green (admin, Supabase, Paystack,
  Brevo), same as Netlify.
- Sign up / log in, shop wall, a Paystack **test** purchase,
  delivery on order page + email, purchases history, admin login.

## 5. Connect the custom domain `digitsocialz.com.ng`

1. Buy the domain at WhoGoHost (₦3,000 first year — decline all
   add-ons; no hosting/SSL/email needed).
2. Cloudflare dashboard → **Workers & Pages → digit-socialz →
   Settings → Domains & Routes → Add → Custom domain** →
   `digitsocialz.com.ng` (and optionally `www.digitsocialz.com.ng`).
3. Cloudflare shows DNS records to add. Two options:
   - **Easiest:** add the domain as a Cloudflare zone (Websites →
     Add a site → Free plan), then at WhoGoHost replace the
     nameservers with the two Cloudflare nameservers shown. DNS +
     SSL then manage themselves.
   - Or keep WhoGoHost DNS and add exactly the CNAME/A records
     Cloudflare displays.
4. Wait for SSL to show **Active** (minutes to a few hours).

## 6. Point everything at the new domain

Once `https://digitsocialz.com.ng` loads the store:
1. Cloudflare env var `NEXT_PUBLIC_SITE_URL` =
   `https://digitsocialz.com.ng` → redeploy.
2. Supabase → Authentication → URL Configuration: Site URL and
   Redirect URLs → `https://digitsocialz.com.ng` (keep the Netlify
   URL in Redirect URLs during transition).
3. Paystack → Settings → API Keys & Webhooks: webhook URL →
   `https://digitsocialz.com.ng/api/paystack/webhook`.
4. Brevo: optionally verify the domain (Senders & IP → Domains,
   add the DKIM/DMARC records in Cloudflare DNS) so delivery email
   comes from the store domain — improves deliverability and lifts
   the sender-rewrite issue. Then update `EMAIL_FROM` if changed.
5. Final test purchase (Paystack test card) on the real domain.

## 7. Rollback to Netlify

Netlify site and env vars are untouched. To roll back: point DNS
back (or remove the Cloudflare custom domain and re-add the domain
in Netlify → Domain management), restore Supabase/Paystack URLs to
`https://digit-socialz.netlify.app`, and trigger a Netlify deploy.
Note Netlify free credits reset monthly (300/month; balance was
42.9 remaining, expiring 14 Jan 2027) — keep deploys batched there.

## Notes / limits (free plan)

- Worker compressed size limit 3 MiB; currently ~1.82 MiB gzip.
- 100,000 Worker requests/day free — ample for launch traffic.
- No R2/KV/D1 needed: data lives in Supabase; pages are dynamic;
  static-assets incremental cache (see `open-next.config.ts`).
- `npm run preview` = build + local Workers preview;
  `npm run cf-typegen` regenerates `cloudflare-env.d.ts`.


## 8. Wallet + Turnstile rollout (do in this order)

1. **Turnstile first:** Cloudflare dashboard → Turnstile → Add widget
   (hostnames: the workers.dev address and later the custom domain).
   Add `NEXT_PUBLIC_TURNSTILE_SITE_KEY` as BOTH a build variable and a
   runtime variable, and `TURNSTILE_SECRET_KEY` as a runtime Secret.
   Production sign-up fails closed (503) until both exist — by design,
   so registration is never silently unprotected.
2. **Wallet migration:** Supabase → SQL Editor → run
   `supabase/wallet.sql` once (idempotent). Until it runs, the wallet
   page shows "being set up", wallet checkout is disabled, and
   Paystack checkout is unaffected. `/api/health` reports
   `walletReady: true` afterwards. Also run
   `supabase/perf-indexes.sql` once (idempotent indexes; optional,
   recommended as orders grow).
3. **Supabase Auth:** turn **Confirm email OFF** (registration now
   creates confirmed accounts server-side + auto-login, protected by
   Turnstile; the setting no longer blocks sign-up either way).
4. Deploy, then check `/api/health`: `turnstileConfigured: true`,
   `walletReady: true`. Test a real sign-up, a small wallet deposit,
   and a wallet purchase before announcing.

## 9. Admin security rollout

1. Deploy, then sign in at `/ds-control` (the old `/admin` is 404).
2. Follow the two-factor setup panel in the dashboard: add to an
   authenticator app, test the code, then add the secret in
   Workers → digit-socialz → Settings → Variables and Secrets as
   a **Secret** named `ADMIN_TOTP_SECRET`. Next login needs
   password + 6-digit code. `/api/health` shows
   `adminTotpConfigured: true` (boolean only, never the secret).
3. Run `supabase/admin-audit.sql` once in Supabase for the audit log.
4. Optional: set `ADMIN_ALERT_EMAIL` for login alert emails.
5. Lost authenticator: delete `ADMIN_TOTP_SECRET` in Cloudflare to
   reset to password-only, sign in, set up again.
