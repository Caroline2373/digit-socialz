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
import { LogoLockup } from "@/components/LogoMark";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Admin",
  description: "Digit Socialz store administration.",
  robots: { index: false, follow: false },
};

const ORDERS_PAGE = 100;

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
      <header className="sticky top-0 z-40 -mx-4 flex min-w-0 items-center justify-between gap-3 border-b border-line bg-base px-4 py-2.5 sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <LogoLockup className="h-7 w-auto shrink-0" />
          <span className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">
            Admin
          </span>
        </div>
        <AdminLogoutButton />
      </header>
      <h1 className="mt-4 text-xl font-extrabold tracking-tight text-cream sm:text-2xl">
        Admin dashboard
      </h1>
      <p className="card mt-3 p-3 text-[13px] leading-relaxed text-muted sm:p-4">
        Payments:{" "}
        {paymentsNotConfigured() ? (
          <span className="font-bold text-error">
            NOT CONFIGURED — checkout closed until PAYSTACK_SECRET_KEY is set in
            Netlify
          </span>
        ) : isDemoPayments() ? (
          <span className="font-bold text-pending">
            DEMO MODE (set PAYSTACK_SECRET_KEY in Cloudflare for real payments)
          </span>
        ) : (
          <span className="font-bold text-success">LIVE via Paystack</span>
        )}
        {" · "}Data store:{" "}
        {isSupabaseMode() ? (
          <span className="font-bold text-success">
            Supabase — product edits, stock and orders are permanent
          </span>
        ) : (
          <span className="font-bold text-pending">
            in-memory demo — product edits/orders reset on restart until
            Supabase env vars are set
          </span>
        )}
        {" · "}Delivery:{" "}
        <span className="font-bold text-success">
          email + order page only
        </span>
        {" · "}Wallet:{" "}
        {walletTotals.setupPending ? (
          <span className="font-bold text-pending">
            SETUP PENDING — run supabase/wallet.sql in Supabase to enable
            top-ups
          </span>
        ) : (
          <span className="font-bold text-success">
            {formatKobo(walletTotals.totalBalanceKobo)} held across{" "}
            {walletTotals.walletCount} customer wallet
            {walletTotals.walletCount === 1 ? "" : "s"} (money owed to
            customers, not revenue)
          </span>
        )}
      </p>

      <nav aria-label="Admin sections" className="no-scrollbar sticky top-[53px] z-30 -mx-1 mt-3 flex gap-1.5 overflow-x-auto bg-base px-1 py-1.5">
        {[["Overview","#admin-overview"],["Products","#admin-products"],["Data & airtime","#admin-vtu"],["Boost","#admin-smm"],["Support","#admin-support"],["Sellers","#admin-sellers"],["Stock","#admin-stock"],["Orders","#admin-orders"],["Security","#admin-security"]].map(([label,href]) => (
          <a key={href} href={href} className="chip min-h-9 shrink-0 px-3 py-1.5 text-[13px]">{label}</a>
        ))}
      </nav>
      <div id="admin-overview" className="mt-3 grid scroll-mt-28 grid-cols-3 gap-2 lg:grid-cols-6">
        {[
          ["Total orders", stats.totalOrders],
          ["Delivered", stats.deliveredOrders],
          ["Revenue", formatNgn(stats.revenueNgn)],
          ["Products live", `${stats.activeProducts}/${stats.totalProducts}`],
          ["Stock available", stats.availableStock],
          ["Stock sold", stats.soldStock],
        ].map(([label, value], i) => (
          <div key={label as string} className="card min-w-0 p-3">
            <p
              className={`money truncate text-base font-extrabold sm:text-xl leading-none ${
                ["text-cream", "text-success", "text-accent", "text-cream", "text-pending", "text-muted"][i]
              }`}
            >
              {value}
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
              {label}
            </p>
          </div>
        ))}
      </div>

      <div id="admin-products" className="scroll-mt-28"><ProductManager initialProducts={products} stock={stock} /></div>
      <div id="admin-vtu" className="scroll-mt-28"><VtuAdmin /></div>
      <div id="admin-smm" className="mt-4 scroll-mt-28"><SmmAdmin /></div>
      <div id="admin-support" className="scroll-mt-28"><SupportAdmin /></div>
      <div id="admin-sellers" className="scroll-mt-28"><SellerAdmin /></div>

      <div id="admin-stock" className="mt-4 scroll-mt-28">
        <AddStockForm products={products} />
      </div>

      <section id="admin-orders" className="card mt-4 min-w-0 max-w-full scroll-mt-28 overflow-x-auto p-4 sm:p-5">
        <h2 className="text-lg font-extrabold tracking-tight text-cream">Recent orders</h2>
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

      {!isTotpConfigured() && <TotpSetupPanel />}

      <div id="admin-telegram" className="scroll-mt-28"><AdminTelegramPanel /></div>

      <section id="admin-security" className="card mt-4 min-w-0 max-w-full scroll-mt-28 p-4 sm:p-5">
        <h2 className="text-lg font-extrabold tracking-tight text-cream">
          Security audit log
        </h2>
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
          <ul className="mt-3 space-y-2 text-sm">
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
          </ul>
        )}
      </section>
    </div>
  );
}
