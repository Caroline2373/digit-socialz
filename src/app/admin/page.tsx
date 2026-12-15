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
import { AddStockForm, AdminLogin } from "@/components/AdminClient";
import ProductManager from "@/components/ProductManager";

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
  if (!(await isAdmin())) return <AdminLogin />;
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
  const [stats, ordersPage, products, stock, walletTotals] = await Promise.all([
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
  ]);
  const hasMoreOrders = ordersPage.length > ordersLimit;
  const orders = ordersPage.slice(0, ordersLimit);

  return (
    <div className="py-10">
      <h1 className="text-3xl font-extrabold">{SITE_NAME} — Admin dashboard</h1>
      <p className="mt-1 text-zinc-500">
        Payments:{" "}
        {paymentsNotConfigured() ? (
          <span className="font-bold text-red-400">
            NOT CONFIGURED — checkout closed until PAYSTACK_SECRET_KEY is set in
            Netlify
          </span>
        ) : isDemoPayments() ? (
          <span className="font-bold text-amber-300">
            DEMO MODE (set PAYSTACK_SECRET_KEY in Netlify for real payments)
          </span>
        ) : (
          <span className="font-bold text-flame-300">LIVE via Paystack</span>
        )}
        {" · "}Data store:{" "}
        {isSupabaseMode() ? (
          <span className="font-bold text-flame-300">
            Supabase — product edits, stock and orders are permanent
          </span>
        ) : (
          <span className="font-bold text-amber-300">
            in-memory demo — product edits/orders reset on restart until
            Supabase env vars are set
          </span>
        )}
        {" · "}Delivery:{" "}
        <span className="font-bold text-flame-300">
          email + order page only
        </span>
        {" · "}Wallet:{" "}
        {walletTotals.setupPending ? (
          <span className="font-bold text-amber-300">
            SETUP PENDING — run supabase/wallet.sql in Supabase to enable
            top-ups
          </span>
        ) : (
          <span className="font-bold text-flame-300">
            {formatKobo(walletTotals.totalBalanceKobo)} held across{" "}
            {walletTotals.walletCount} customer wallet
            {walletTotals.walletCount === 1 ? "" : "s"} (money owed to
            customers, not revenue)
          </span>
        )}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          ["Total orders", stats.totalOrders],
          ["Delivered", stats.deliveredOrders],
          ["Revenue", formatNgn(stats.revenueNgn)],
          ["Products live", `${stats.activeProducts}/${stats.totalProducts}`],
          ["Stock available", stats.availableStock],
          ["Stock sold", stats.soldStock],
        ].map(([label, value]) => (
          <div key={label as string} className="card p-4">
            <p className="text-2xl font-extrabold">{value}</p>
            <p className="text-xs text-zinc-500">{label}</p>
          </div>
        ))}
      </div>

      <ProductManager initialProducts={products} stock={stock} />

      <div className="mt-6">
        <AddStockForm products={products} />
      </div>

      <section className="card mt-6 overflow-x-auto p-6">
        <h2 className="text-lg font-extrabold">Recent orders</h2>
        {orders.length === 0 ? (
          <p className="mt-3 text-zinc-500">
            No orders yet. Place a test order from the shop to see the
            automation work.
          </p>
        ) : (
          <table className="mt-4 w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="text-zinc-500">
                <th className="pb-2">Order</th>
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
                <tr key={o.id} className="border-t border-white/[.08]">
                  <td className="py-2 pr-2 font-mono font-bold">{o.id}</td>
                  <td className="pr-2">
                    {o.customerName}
                    <br />
                    <span className="text-xs text-zinc-500">
                      {o.email} · {o.whatsapp}
                    </span>
                  </td>
                  <td className="pr-2">
                    {o.items
                      .map(
                        (i) => `${i.productName} ${i.variantLabel} ×${i.qty}`,
                      )
                      .join(", ")}
                  </td>
                  <td className="pr-2">{formatNgn(o.totalNgn)}</td>
                  <td className="pr-2">
                    {o.paymentMethod === "wallet" ? "Wallet" : "Paystack"}
                  </td>
                  <td
                    className={
                      o.status === "delivered"
                        ? "font-bold text-flame-300"
                        : "font-bold text-amber-300"
                    }
                  >
                    {o.status}
                  </td>
                  <td className="text-zinc-500">
                    {new Date(o.createdAt).toLocaleString("en-NG")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {hasMoreOrders ? (
          <p className="mt-4">
            <a
              href={`/admin?orders=${ordersLimit + ORDERS_PAGE}`}
              className="btn-ghost px-5 py-2.5"
            >
              Show more orders
            </a>
            <span className="ml-3 text-xs text-zinc-500">
              Showing the {orders.length} most recent orders.
            </span>
          </p>
        ) : orders.length > 0 ? (
          <p className="mt-4 text-xs text-zinc-500">
            Showing the {orders.length} most recent order
            {orders.length === 1 ? "" : "s"}.
          </p>
        ) : null}
      </section>
    </div>
  );
}
