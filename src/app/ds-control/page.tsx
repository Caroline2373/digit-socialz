import { isAdmin } from "@/lib/admin-auth";
import { formatNgn } from "@/lib/data";
import { adminStats, isSupabaseMode, listOrders, listProducts, stockByVariant } from "@/lib/store";
import { isDemoPayments, paymentsNotConfigured } from "@/lib/payments";
import { formatKobo, getAdminWalletTotals } from "@/lib/wallet";
import { AddStockForm, AdminLogin, TotpSetupPanel } from "@/components/AdminClient";
import { isTotpConfigured } from "@/lib/totp";
import { turnstileConfigured, turnstileSiteKey } from "@/lib/turnstile";
import { listAdminAudit } from "@/lib/admin-audit";
import ProductManager from "@/components/ProductManager";
import VtuAdmin from "@/components/VtuAdmin";
import SmmAdmin from "@/components/SmmAdmin";
import SupportAdmin from "@/components/SupportAdmin";
import SellerAdmin from "@/components/SellerAdmin";
import AdminTelegramPanel from "@/components/AdminTelegramPanel";
import AdminShell from "@/components/AdminShell";
import SectionToggles from "@/components/SectionToggles";
import { getSections } from "@/lib/sections";
import AdminOrders, { AdminAudit } from "@/components/AdminOrders";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", description: "Digit Socialz store administration.", robots: { index: false, follow: false } };
const ORDERS_PAGE = 25;

function Bar({label,value,total,help}:{label:string;value:number;total:number;help:string}){
  const pct=total>0?Math.min(100,Math.round(value/total*100)):0;
  return <div className="admin-bar-row"><div><span>{label}</span><b>{value.toLocaleString()} <small>/ {total.toLocaleString()} · {pct}%</small></b></div>
    <div className="admin-bar" role="img" aria-label={`${label}: ${pct}%`}><i style={{width:`${pct}%`}}/></div><p>{help}</p></div>;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ orders?: string }> }) {
  if (!(await isAdmin())) return <AdminLogin totpEnabled={isTotpConfigured()} turnstileSiteKey={turnstileConfigured() ? turnstileSiteKey() : ""} />;
  const ordersLimit = Math.min(500, Math.max(ORDERS_PAGE, Math.round(Number((await searchParams).orders)) || ORDERS_PAGE));
  const [stats, ordersPage, products, stock, walletTotals, audit] = await Promise.all([
    adminStats(), listOrders({ limit: Math.min(500, ordersLimit + 1) }),
    listProducts({ includeInactive: true }), stockByVariant(),
    getAdminWalletTotals().catch(() => ({ setupPending: true, totalBalanceKobo: 0, walletCount: 0 })),
    listAdminAudit(30),
  ]);
  const hasMoreOrders = ordersPage.length > ordersLimit;
  const orders = ordersPage.slice(0, ordersLimit);
  const lowStock = products.flatMap(p=>p.variants.filter(v=>v.active&&(stock[v.id]??0)<=2).map(v=>({p:p.name,v:v.label,n:stock[v.id]??0})));
  const paymentState = paymentsNotConfigured() ? ["Not configured","Checkout closed until the Paystack secret key is set.","text-error"]
    : isDemoPayments() ? ["Demo / test mode","Real cards cannot pay yet. Switch to live keys at launch.","text-pending"]
    : ["Live via Paystack","Customers can pay with real cards.","text-success"];

  const statusCards = (
    <dl className="admin-status" aria-label="Store status">
      <div><dt>Payments</dt><dd><span className={paymentState[2]}>{paymentState[0]}</span><small>{paymentState[1]}</small></dd></div>
      <div><dt>Data store</dt><dd>{isSupabaseMode()?<><span className="text-success">Supabase connected</span><small>Products, stock and orders are permanent.</small></>:<><span className="text-pending">Demo memory</span><small>Edits reset on restart.</small></>}</dd></div>
      <div><dt>Delivery</dt><dd><span className="text-success">Email + order page</span><small>Accounts are never sent by WhatsApp.</small></dd></div>
      <div><dt>Customer wallet</dt><dd>{walletTotals.setupPending?<><span className="text-pending">Setup pending</span><small>Run supabase/wallet.sql once.</small></>:<><span className="text-cream">{formatKobo(walletTotals.totalBalanceKobo)}</span><small>Held for {walletTotals.walletCount} customer{walletTotals.walletCount===1?"":"s"} — owed to them, not revenue.</small></>}</dd></div>
    </dl>
  );

  const overview = <>
    <div className="admin-kpi-grid">
      {([
        ["Revenue",formatNgn(stats.revenueNgn),"From delivered orders","orders"],
        ["Total orders",stats.totalOrders,"All orders ever placed","orders"],
        ["Delivered",stats.deliveredOrders,"Paid and sent to buyers","orders"],
        ["Products live",`${stats.activeProducts}/${stats.totalProducts}`,"Visible in shop / total","products"],
        ["Stock available",stats.availableStock,"Accounts ready to sell","stock"],
        ["Wallet held",walletTotals.setupPending?"—":formatKobo(walletTotals.totalBalanceKobo),"Owed to customers","wallet"],
      ] as [string,string|number,string,string][]).map(([label,value,help,go])=>(
        <button key={label} data-admin-go={go} className="admin-kpi"><span>{label}</span><b className="money">{value}</b><small>{help} →</small></button>))}
    </div>
    {statusCards}
    <div className="admin-two-col">
      <section className="card admin-section-card"><h2>Store health</h2><p className="admin-help">How much is delivered, stocked and live.</p>
        <Bar label="Orders delivered" value={stats.deliveredOrders} total={stats.totalOrders} help="Delivered out of all orders placed."/>
        <Bar label="Stock ready" value={stats.availableStock} total={stats.availableStock+stats.soldStock} help="Available accounts against everything ever stocked."/>
        <Bar label="Products live" value={stats.activeProducts} total={stats.totalProducts} help="Visible in the shop against the full catalogue."/>
        {lowStock.length>0&&<div className="admin-alert"><b>⚠ {lowStock.length} plan{lowStock.length===1?"":"s"} low / out of stock</b>
          <p>{lowStock.slice(0,4).map(x=>`${x.p} ${x.v} (${x.n})`).join(" · ")}{lowStock.length>4?` · +${lowStock.length-4} more`:""}</p>
          <button data-admin-go="stock" className="btn-primary">Add stock</button></div>}
      </section>
      <section className="card admin-section-card"><div className="admin-card-head"><div><h2>Recent orders</h2><p className="admin-help">Latest purchases first.</p></div>
        <button data-admin-go="orders" className="btn-ghost">All orders</button></div>
        {orders.length===0?<p className="admin-empty">No orders yet.</p>:<ul className="admin-mini-list">{orders.slice(0,5).map(o=>
          <li key={o.id}><div className="min-w-0 flex-1"><b className="text-cream">{o.items.map(i=>i.productName).join(", ")||o.id}</b>
          <p>{o.customerName} · {o.status.replace(/_/g," ")} · {new Date(o.createdAt).toLocaleDateString("en-GB")}</p></div>
          <b className="money text-cream">{formatNgn(o.totalNgn)}</b></li>)}</ul>}
        <h3 className="mt-4 font-extrabold text-cream">Quick actions</h3>
        <div className="admin-quick">
          {[["products","Edit products"],["stock","Add stock"],["vtu","Data & airtime"],["boost","Boost / SMM"],["sellers","Seller approvals"],["support","Support"]].map(([go,label])=>
            <button key={go} data-admin-go={go}>{label} →</button>)}
        </div>
      </section>
    </div>
  </>;

  const wallet = <>
    <section className="card admin-section-card admin-wallet-hero">
      <p className="eyebrow">Customer wallet liability</p>
      <b className="money">{walletTotals.setupPending?"Setup pending":formatKobo(walletTotals.totalBalanceKobo)}</b>
      <p>{walletTotals.setupPending?"Run supabase/wallet.sql once to enable top-ups.":`Held for ${walletTotals.walletCount} customer${walletTotals.walletCount===1?"":"s"}. This is their money — never count it as revenue.`}</p>
      <div className="admin-quick"><button data-admin-go="orders">Wallet orders →</button><button data-admin-go="overview">Overview →</button></div>
    </section>
    {statusCards}
  </>;

  const sections = await getSections();
  const settings = <>
    <SectionToggles initial={sections} />
    <section className="card admin-section-card"><h2>Login protection</h2>
      <ul className="admin-setting-list">
        <li><div><b>Admin password</b><p>Required for every dashboard login.</p></div><span className="badge badge-success">ON</span></li>
        <li><div><b>Two-factor authenticator</b><p>{isTotpConfigured()?"A 6-digit code is also required at login.":"Not set up yet — set it up below."}</p></div>
          <span className={`badge ${isTotpConfigured()?"badge-success":"badge-pending"}`}>{isTotpConfigured()?"ON":"OFF"}</span></li>
        <li><div><b>Security check (Turnstile)</b><p>{turnstileConfigured()?"Shown on the admin login form.":"Not configured."}</p></div>
          <span className={`badge ${turnstileConfigured()?"badge-success":"badge-pending"}`}>{turnstileConfigured()?"ON":"OFF"}</span></li>
        <li><div><b>Standalone admin</b><p>No customer header, cart or account on this page. Sessions are separate.</p></div><span className="badge badge-success">ON</span></li>
      </ul>
    </section>
    {!isTotpConfigured() && <TotpSetupPanel />}
    <section className="card admin-section-card"><h2>More controls</h2><p className="admin-help">Each opens its own section — nothing is buried in one long page.</p>
      <div className="admin-quick">{[["telegram","Telegram bot"],["audit","Audit log"],["boost","Boost switches"],["vtu","Data & airtime"]].map(([go,label])=>
        <button key={go} data-admin-go={go}>{label} →</button>)}</div>
    </section>
  </>;

  return <AdminShell sections={{
    overview,
    products: <ProductManager initialProducts={products} stock={stock} />,
    stock: <><section className="card admin-section-card"><h2>Stock levels</h2><p className="admin-help">{stats.availableStock} available · {stats.soldStock} sold · {lowStock.length} live plan{lowStock.length===1?"":"s"} at 2 or fewer.</p>
      {lowStock.length>0&&<ul className="admin-mini-list">{lowStock.slice(0,10).map((x,i)=><li key={i}><span className="flex-1"><b className="text-cream">{x.p}</b><p>{x.v}</p></span><span className={`badge ${x.n===0?"badge-error":"badge-pending"}`}>{x.n} left</span></li>)}</ul>}</section>
      <AddStockForm products={products} /></>,
    orders: <AdminOrders orders={orders} hasMore={hasMoreOrders} ordersLimit={ordersLimit} />,
    wallet,
    vtu: <VtuAdmin />,
    boost: <SmmAdmin />,
    sellers: <SellerAdmin />,
    support: <SupportAdmin />,
    telegram: <AdminTelegramPanel />,
    settings,
    audit: <AdminAudit audit={audit} />,
  }} />;
}
