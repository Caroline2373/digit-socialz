import { isAdmin } from "@/lib/admin-auth";
import { SITE_NAME, formatNgn } from "@/lib/data";
import {
  adminStats,
  isSupabaseMode,
  listOrders,
  listProducts,
  stockByVariant,
} from "@/lib/store";
import { isDemoPayments, paymentsNotConfigured } from "@/lib/payments";
import { formatKobo, getAdminWalletTotals } from "@/lib/wallet";
import { AddStockForm, AdminLogin, AdminLogoutButton, TotpSetupPanel } from "@/components/AdminClient";
import { isTotpConfigured } from "@/lib/totp";
import { turnstileConfigured, turnstileSiteKey } from "@/lib/turnstile";
import { listAdminAudit } from "@/lib/admin-audit";
import ProductManager from "@/components/ProductManager";
import VtuAdmin from "@/components/VtuAdmin";
import SmmAdmin from "@/components/SmmAdmin";
import SupportAdmin from "@/components/SupportAdmin";
import SellerAdmin from "@/components/SellerAdmin";
import AdminTelegramPanel from "@/components/AdminTelegramPanel";
import ProductLogo from "@/components/ProductLogo";
import AdminNav from "@/components/AdminNav";
import { LogoLockup } from "@/components/LogoMark";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Admin",
  description: "Digit Socialz store administration.",
  robots: { index: false, follow: false },
};

const ORDERS_PAGE = 25;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ orders?: string }>;
}) {
  if (!(await isAdmin()))
    return (
      <AdminLogin
        totpEnabled={isTotpConfigured()}
        turnstileSiteKey={turnstileConfigured() ? turnstileSiteKey() : ""}
      />
    );
  // Recent-orders table pages at 100 (was up to 500 rows rendered);
  // ?orders=200,300,… via "Show more" below. Dashboard totals come
  // from admin_stats(), so they are unaffected by the page size.
  const ordersLimit = Math.min(
    500,
    Math.max(
      ORDERS_PAGE,
      Math.round(Number((await searchParams).orders)) || ORDERS_PAGE,
    ),
  );
  const [stats, ordersPage, products, stock, walletTotals, audit] = await Promise.all([
    // One extra row tells us whether a "show more" page exists.
    adminStats(),
    listOrders({ limit: Math.min(500, ordersLimit + 1) }),
    listProducts({ includeInactive: true }),
    stockByVariant(),
    // Wallet visibility only; setup-pending until wallet.sql is run.
    getAdminWalletTotals().catch(() => ({
      setupPending: true,
      totalBalanceKobo: 0,
      walletCount: 0,
    })),
    // Null until supabase/admin-audit.sql is run.
    listAdminAudit(30),
  ]);
  const hasMoreOrders = ordersPage.length > ordersLimit;
  const orders = ordersPage.slice(0, ordersLimit);

  return (
    <div className="admin-shell pb-8">
      {/* Standalone admin header — no customer chrome on this page. */}
      <header className="sticky top-0 z-40 -mx-4 flex min-w-0 items-center justify-between gap-3 border-b border-line bg-base px-4 py-2 sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <LogoLockup className="h-7 w-auto shrink-0" />
          <span className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">
            Admin
          </span>
        </div>
        <AdminLogoutButton />
      </header>
      <h1 className="mt-3 font-extrabold tracking-tight text-cream">Admin dashboard</h1>
      <p className="admin-help">Everything for running Digit Socialz, in one place. Use the tabs below to jump to a section — the orange tab is where you are.</p>

      <dl id="admin-wallet" className="admin-status scroll-mt-32" aria-label="Store status">
        <div>
          <dt>Payments</dt>
          <dd>{paymentsNotConfigured() ? <span className="text-error">Not configured<small>Checkout closed until the Paystack secret key is set in Cloudflare.</small></span>
            : isDemoPayments() ? <span className="text-pending">Demo / test mode<small>Real cards cannot pay yet. Switch Paystack to live keys at launch.</small></span>
            : <span className="text-success">Live via Paystack<small>Customers can pay with real cards.</small></span>}</dd>
        </div>
        <div>
          <dt>Data store</dt>
          <dd>{isSupabaseMode() ? <span className="text-success">Supabase connected<small>Products, stock and orders are permanent.</small></span>
            : <span className="text-pending">Demo memory<small>Edits reset on restart until Supabase is connected.</small></span>}</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd><span className="text-success">Email + order page</span><small>Accounts are never sent by WhatsApp.</small></dd>
        </div>
        <div>
          <dt>Customer wallet</dt>
          <dd>{walletTotals.setupPending ? <span className="text-pending">Setup pending<small>Run supabase/wallet.sql once to enable top-ups.</small></span>
            : <span className="text-cream">{formatKobo(walletTotals.totalBalanceKobo)}<small>Held for {walletTotals.walletCount} customer{walletTotals.walletCount === 1 ? "" : "s"} — money owed to them, not revenue.</small></span>}</dd>
        </div>
      </dl>

      <AdminNav />

      <div id="admin-overview" className="mt-3 grid scroll-mt-32 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {([
          ["Total orders", stats.totalOrders, "All orders ever placed", "text-cream"],
          ["Delivered", stats.deliveredOrders, "Paid and sent to buyers", "text-success"],
          ["Revenue", formatNgn(stats.revenueNgn), "From delivered orders", "text-accent"],
          ["Products live", `${stats.activeProducts}/${stats.totalProducts}`, "Visible in shop / total", "text-cream"],
          ["Stock available", stats.availableStock, "Accounts ready to sell", "text-pending"],
          ["Stock sold", stats.soldStock, "Accounts already delivered", "text-muted"],
        ] as [string, string | number, string, string][]).map(([label, value, help, colour]) => (
          <div key={label} className="card admin-stat">
            <b className={`money ${colour}`}>{value}</b>
            <span>{label}</span>
            <small>{help}</small>
          </div>
        ))}
      </div>

      <div id="admin-products" className="scroll-mt-32"><ProductManager initialProducts={products} stock={stock} /></div>
      <div id="admin-stock" className="scroll-mt-32">
        <AddStockForm products={products} />
      </div>

      <section id="admin-orders" className="card min-w-0 max-w-full scroll-mt-32 overflow-x-auto">
        <h2 className="font-extrabold text-cream">Orders</h2>
        <p className="admin-help">Most recent first. Status shows whether the buyer got their account. Showing {orders.length} at a time.</p>
        {orders.length === 0 ? (
          <p className="mt-3 text-muted">
            No orders yet. Place a test order from the shop to see the
            automation work.
          </p>
        ) : (
          <>
          <ul className="mt-3 space-y-2 sm:hidden">
            {orders.map((o) => (
              <li key={o.id} className="rounded-[14px] border border-line bg-raised p-3">
                <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-sm font-bold text-cream">{o.id}</span><span className="money font-extrabold text-cream">{formatNgn(o.totalNgn)}</span></p>
                <p className="mt-1.5 text-sm font-semibold text-cream">{o.items.map((i) => `${i.productName} ${i.variantLabel} ×${i.qty}`).join(", ")}</p>
                <p className="mt-1 break-words text-[13px] leading-relaxed text-muted">{o.customerName} · {o.email}</p>
                <p className="mt-2 flex flex-wrap gap-2 text-[11px] font-extrabold uppercase tracking-wide text-muted"><span className="rounded-full border border-line px-2 py-0.5">{o.status.replace(/_/g, " ")}</span><span className="rounded-full border border-line px-2 py-0.5">{o.paymentMethod === "wallet" ? "Wallet" : "Paystack"}</span><span className="py-0.5 normal-case tracking-normal">{new Date(o.createdAt).toLocaleString("en-GB")}</span></p>
              </li>
            ))}
          </ul>
          <table className="mt-4 hidden w-full min-w-[720px] text-left text-sm sm:table">
            <thead>
              <tr className="text-left text-[11px] font-extrabold uppercase tracking-wide text-muted">
                <th className="pb-3 pr-2">Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Paid via</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-line transition-colors duration-150 hover:bg-raised">
                  <td className="py-3 pr-2 font-mono font-bold text-cream">{o.id}</td>
                  <td className="pr-2">
                    {o.customerName}
                    <br />
                    <span className="text-xs text-muted">
                      {o.email} · {o.whatsapp}
                    </span>
                  </td>
                  <td className="pr-2">
                    <span className="flex items-center gap-2.5">
                      {o.items[0] && (
                        <ProductLogo
                          name={o.items[0].productName}
                          logoUrl={o.items[0].logoUrl}
                          size="sm"
                          className="h-9 w-9 text-xs"
                        />
                      )}
                      <span>
                        {o.items
                          .map(
                            (i) => `${i.productName} ${i.variantLabel} ×${i.qty}`,
                          )
                          .join(", ")}
                      </span>
                    </span>
                  </td>
                  <td className="money pr-2 font-bold text-cream">{formatNgn(o.totalNgn)}</td>
                  <td className="pr-2">
                    {o.paymentMethod === "wallet" ? "Wallet" : "Paystack"}
                  </td>
                  <td className="pr-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold capitalize ${
                        o.status === "delivered"
                          ? "border-success/30 bg-success/10 text-success"
                          : o.status === "failed" || o.status === "refunded"
                            ? "border-error/30 bg-error/10 text-error"
                            : "border-pending/30 bg-pending/10 text-pending"
                      }`}
                    >
                      {o.status.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="text-nowrap text-muted">
                    {new Date(o.createdAt).toLocaleString("en-GB")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
        {hasMoreOrders ? (
          <p className="mt-4">
            <a
              href={`/ds-control?orders=${ordersLimit + ORDERS_PAGE}`}
              className="btn-ghost px-5 py-2.5"
            >
              Show more orders
            </a>
            <span className="ml-3 text-xs text-muted">
              Showing the {orders.length} most recent orders.
            </span>
          </p>
        ) : orders.length > 0 ? (
          <p className="mt-4 text-xs text-muted">
            Showing the {orders.length} most recent order
            {orders.length === 1 ? "" : "s"}.
          </p>
        ) : null}
      </section>

      <div id="admin-vtu" className="scroll-mt-32"><VtuAdmin /></div>
      <div id="admin-smm" className="scroll-mt-32"><SmmAdmin /></div>
      <div id="admin-sellers" className="scroll-mt-32"><SellerAdmin /></div>

      <div id="admin-support" className="scroll-mt-32"><SupportAdmin /></div>
      <div id="admin-settings" className="scroll-mt-32">
        <h2 className="mt-5 font-extrabold text-cream">Settings &amp; security</h2>
        <p className="admin-help">Two-factor login and your admin Telegram bot.</p>
        {!isTotpConfigured() && <TotpSetupPanel />}
        <div id="admin-telegram" className="scroll-mt-32"><AdminTelegramPanel /></div>
      </div>

      <section id="admin-security" className="card min-w-0 max-w-full scroll-mt-32">
        <h2 className="font-extrabold text-cream">Audit log</h2>
        <p className="admin-help">Record of admin logins and dashboard changes, newest first.</p>
        {audit === null ? (
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Not set up yet — run{" "}
            <code className="font-mono font-bold text-cream">supabase/admin-audit.sql</code>{" "}
            once in the Supabase SQL Editor. After that, admin logins, product
            changes, stock additions and logo uploads are recorded here
            (IP addresses are stored hashed, never raw).
          </p>
        ) : audit.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            No events recorded yet. Logins and dashboard changes will appear here.
          </p>
        ) : (
          <details className="admin-fold"><summary>Show audit entries ({audit.length})</summary><div className="admin-fold-body"><ul className="space-y-2 text-sm">
            {audit.map((entry) => (
              <li key={entry.id} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-[14px] border border-line bg-raised px-3 py-2">
                <span className="font-mono text-xs font-bold text-cream">
                  {entry.action}
                </span>
                {entry.details && (
                  <span className="min-w-0 break-words text-muted">{entry.details}</span>
                )}
                <span className="ml-auto text-nowrap text-xs text-muted">
                  {entry.created_at
                    ? new Date(entry.created_at).toLocaleString("en-GB")
                    : ""}
                </span>
              </li>
            ))}
          </ul></div></details>
        )}
      </section>
    </div>
  );
}
