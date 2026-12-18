import { formatNgn } from "./data";
import { adminStats, listOrders, listProducts, stockByVariant } from "./store";
import { formatKobo, getAdminWalletTotals } from "./wallet";
import { listVtuTxns, providerFloatKobo, vtyieldFloatKobo, clubkonnectConfigured, vtyieldConfigured } from "./vtu";
import { agentWorkloads, listAgentRecords, listTickets } from "./support";
import { adminReviewStore, adminSetStoreStatus, applicationMissing, getStoreById, listAllStores, listSellerProducts, maskAccountNumber, type SellerStore } from "./seller-stores";
import { logAdminAuditEvent } from "./admin-audit";
import type { AdminButton } from "./admin-telegram-core";

export * from "./admin-telegram-core";

const when = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)) : "";
const maskPhone = (p: string) => p ? `••••${p.replace(/\D/g, "").slice(-4)}` : "—";
const settled = async <T,>(p: Promise<T>, fallback: T): Promise<T> => p.catch(() => fallback);

export async function adminDashboardText(origin: string): Promise<{ text: string; buttons: AdminButton[][] }> {
  const [stats, wallet, stores, tickets, ckFloat, vyFloat, vtu] = await Promise.all([
    settled(adminStats(), null),
    settled(getAdminWalletTotals(), null),
    settled(listAllStores(), [] as Awaited<ReturnType<typeof listAllStores>>),
    settled(listTickets({ limit: 100 }), { tickets: [], setupPending: true }),
    settled(providerFloatKobo(), null),
    settled(vtyieldFloatKobo(), null),
    settled(listVtuTxns(undefined, 20), { txns: [], setupPending: true }),
  ]);
  const pending = stores.filter((s) => s.status === "pending");
  const open = tickets.tickets.filter((t) => t.status !== "resolved");
  const escalated = open.filter((t) => t.escalated);
  const vtuBad = vtu.txns.filter((t) => ["refunded", "failed", "pending_review"].includes(t.status));
  const lines = [
    "🟠 Digit Socialz Admin — Dashboard",
    "────────────",
    stats ? `Revenue: ${formatNgn(stats.revenueNgn)}` : "Revenue: unavailable",
    stats ? `Orders: ${stats.totalOrders} total · ${stats.deliveredOrders} delivered` : "Orders: unavailable",
    wallet && !wallet.setupPending
      ? `Wallet owed to customers: ${formatKobo(wallet.totalBalanceKobo)} (${wallet.walletCount} wallets)`
      : "Wallet owed: setup pending",
    stats ? `Products live: ${stats.activeProducts}/${stats.totalProducts} · Stock available: ${stats.availableStock}` : "",
    "",
    `Seller stores: ${stores.filter((s) => s.status === "active").length} open · ${pending.length} pending approval`,
    `Support: ${open.length} open · ${escalated.length} escalated`,
    `Data & airtime float: ClubKonnect ${ckFloat === null ? (clubkonnectConfigured() ? "check failed" : "not set up") : formatKobo(ckFloat)} · Vtyield ${vyFloat === null ? (vtyieldConfigured() ? "check failed" : "not set up") : formatKobo(vyFloat)}`,
    vtuBad.length ? `Recent data/airtime needing attention: ${vtuBad.length}` : "Recent data/airtime: no failures in latest list",
    "",
    "Money-danger actions (refunds, product delete, price change) stay on the website.",
  ].filter(Boolean);
  return {
    text: lines.join("\n"),
    buttons: [
      [{ text: `Sellers${pending.length ? ` (${pending.length} pending)` : ""}`, callback_data: "view:sellers" }, { text: "Orders", callback_data: "view:orders" }],
      [{ text: "Stock", callback_data: "view:stock" }, { text: "Data & airtime", callback_data: "view:vtu" }],
      [{ text: "Support", callback_data: "view:support" }, { text: "Open admin site", url: `${origin}/ds-control` }],
    ],
  };
}

const sellerLine = (s: SellerStore & { productCount?: number }) =>
  `${s.status === "pending" ? "🟡" : s.status === "active" ? "🟢" : s.status === "suspended" ? "🔴" : "⚪"} ${s.name} (${s.slug}.digitsocialz.com.ng)\n${s.category || "No category"} · ${s.plan} · ${s.productCount ?? 0} products · ${when(s.applicationSubmittedAt || s.createdAt)}`;

export async function adminSellersText(): Promise<{ text: string; buttons: AdminButton[][] }> {
  const stores = await settled(listAllStores(), [] as Awaited<ReturnType<typeof listAllStores>>);
  if (!stores.length)
    return { text: "🟠 Seller stores\n────────────\nNo seller applications yet.", buttons: [[{ text: "Dashboard", callback_data: "view:dashboard" }]] };
  const pending = stores.filter((s) => s.status === "pending");
  const shown = [...pending, ...stores.filter((s) => s.status !== "pending")].slice(0, 8);
  const text = [
    "🟠 Seller stores",
    "────────────",
    pending.length ? `${pending.length} waiting for approval. Tap one to review:` : "None waiting for approval. Recent stores:",
    "",
    ...shown.map((s, i) => `${i + 1}. ${sellerLine(s)}`),
  ].join("\n\n");
  return {
    text,
    buttons: [
      ...shown.map((s) => [{ text: `${s.status === "pending" ? "Review" : "View"}: ${s.name}`.slice(0, 60), callback_data: `seller:${s.id}` }]),
      [{ text: "Dashboard", callback_data: "view:dashboard" }],
    ],
  };
}

export async function adminSellerDetailText(id: string): Promise<{ text: string; buttons: AdminButton[][]; store: SellerStore | null }> {
  const store = await settled(getStoreById(id), null);
  if (!store) return { text: "Store not found. Send /sellers to refresh.", buttons: [[{ text: "Sellers", callback_data: "view:sellers" }]], store: null };
  const products = await settled(listSellerProducts(store.id), []);
  const missing = applicationMissing(store);
  const text = [
    `🟠 ${store.name}`,
    "────────────",
    `Link: ${store.slug}.digitsocialz.com.ng`,
    `Status: ${store.status}${store.rejectionReason ? ` — ${store.rejectionReason}` : ""}`,
    `Seller: ${store.fullName || "—"} · ${store.ownerEmail}`,
    `Phone/WhatsApp: ${maskPhone(store.phone)} · Orders WhatsApp: ${maskPhone(store.whatsapp)}`,
    `Category: ${store.category || "—"} · Plan: ${store.effectivePlan}`,
    `Payout bank: ${store.bankName || "—"} · ${store.bankAccountName || "—"} · ${maskAccountNumber(store.bankAccountNumber) || "—"} (full details on website only)`,
    "",
    `About: ${store.description.slice(0, 400) || "—"}`,
    "",
    `Samples: ${store.sampleInfo.slice(0, 400) || "—"}`,
    "",
    products.length
      ? `Draft/live products (${products.length}):\n${products.slice(0, 8).map((p) => `• ${p.name} — ${formatKobo(p.priceKobo)}${p.active ? "" : " (hidden)"}`).join("\n")}`
      : "Products: none yet",
    missing.length ? `\nMissing before approval: ${missing.join(", ")}` : "",
  ].filter(Boolean).join("\n");
  const buttons: AdminButton[][] = [];
  if (store.status === "pending") buttons.push([
    { text: "Approve store", callback_data: `seller-approve:${store.id}` },
    { text: "Reject…", callback_data: `seller-reject:${store.id}` },
  ]);
  if (store.status === "active") buttons.push([{ text: "Suspend store", callback_data: `seller-suspend:${store.id}` }]);
  if (store.status === "suspended") buttons.push([{ text: "Reactivate store", callback_data: `seller-reactivate:${store.id}` }]);
  buttons.push([{ text: "All sellers", callback_data: "view:sellers" }, { text: "Dashboard", callback_data: "view:dashboard" }]);
  return { text, buttons, store };
}

export async function executeSellerAction(action: string, id: string, reason = ""): Promise<string> {
  let store: SellerStore;
  if (action === "approve") store = await adminReviewStore(id, "approve");
  else if (action === "reject") store = await adminReviewStore(id, "reject", reason);
  else if (action === "suspend") store = await adminSetStoreStatus(id, "suspended");
  else if (action === "reactivate") store = await adminSetStoreStatus(id, "active");
  else throw new Error("Unknown seller action.");
  await logAdminAuditEvent(`seller_${action}_telegram`, `${store.name} (${store.slug}) via admin Telegram bot`);
  return action === "approve" ? `✓ ${store.name} approved and open at ${store.slug}.digitsocialz.com.ng. Seller emailed.`
    : action === "reject" ? `✓ ${store.name} rejected. Seller emailed the reason and can fix + resubmit.`
    : action === "suspend" ? `✓ ${store.name} suspended. Store is hidden from customers.`
    : `✓ ${store.name} reactivated and open again.`;
}

export async function adminOrdersText(origin: string): Promise<{ text: string; buttons: AdminButton[][] }> {
  const orders = await settled(listOrders({ limit: 10 }), []);
  const text = orders.length ? [
    "🟠 Recent orders", "────────────", "",
    ...orders.map((o) => `${o.id} · ${formatNgn(o.totalNgn)} · ${o.status.replace(/_/g, " ")}\n${o.items.map((i) => `${i.productName} ${i.variantLabel} ×${i.qty}`).join(", ")}\n${o.customerName} · ${o.paymentMethod === "wallet" ? "Wallet" : "Paystack"} · ${when(o.createdAt)}`),
  ].join("\n\n") : "🟠 Recent orders\n────────────\nNo orders yet.";
  return { text, buttons: [[{ text: "Dashboard", callback_data: "view:dashboard" }, { text: "Open admin site", url: `${origin}/ds-control#admin-orders` }]] };
}

export async function adminStockText(origin: string): Promise<{ text: string; buttons: AdminButton[][] }> {
  const [products, stock] = await Promise.all([
    settled(listProducts({ includeInactive: true }), []),
    settled(stockByVariant(), {} as Record<string, number>),
  ]);
  const rows = products.flatMap((p) => p.variants.filter((v) => p.active && v.active)
    .map((v) => ({ label: `${p.name} ${v.label}`, count: stock[v.id] ?? 0 })))
    .sort((a, b) => a.count - b.count);
  const low = rows.filter((r) => r.count <= 3);
  const text = [
    "🟠 Stock", "────────────",
    low.length ? `${low.length} live plan(s) at 3 or fewer:` : "No live plan is at 3 or fewer. Lowest:",
    "",
    ...(low.length ? low : rows.slice(0, 10)).slice(0, 15).map((r) => `${r.count === 0 ? "🔴" : r.count <= 3 ? "🟡" : "🟢"} ${r.label}: ${r.count} available`),
    "",
    "Add stock on the website (credentials never go in Telegram).",
  ].join("\n");
  return { text, buttons: [[{ text: "Dashboard", callback_data: "view:dashboard" }, { text: "Add stock on site", url: `${origin}/ds-control#admin-stock` }]] };
}

export async function adminVtuText(origin: string): Promise<{ text: string; buttons: AdminButton[][] }> {
  const [ck, vy, list] = await Promise.all([
    settled(providerFloatKobo(), null), settled(vtyieldFloatKobo(), null),
    settled(listVtuTxns(undefined, 10), { txns: [], setupPending: true }),
  ]);
  const text = [
    "🟠 Data & airtime", "────────────",
    `ClubKonnect float: ${ck === null ? (clubkonnectConfigured() ? "check failed" : "not set up") : formatKobo(ck)}`,
    `Vtyield float (MTN data): ${vy === null ? (vtyieldConfigured() ? "check failed" : "not set up") : formatKobo(vy)}`,
    "",
    list.txns.length ? "Recent:" : "No data/airtime transactions yet.",
    ...list.txns.map((t) => `${t.status === "successful" ? "🟢" : t.status === "pending_review" ? "🟡" : "🔴"} ${t.planName} → ${maskPhone(t.recipient)}\n${formatKobo(t.amountKobo)} · ${t.status.replace(/_/g, " ")} · ${when(t.createdAt)}`),
  ].join("\n\n");
  return { text, buttons: [[{ text: "Dashboard", callback_data: "view:dashboard" }, { text: "Open admin site", url: `${origin}/ds-control#admin-vtu` }]] };
}

export async function adminSupportText(origin: string): Promise<{ text: string; buttons: AdminButton[][] }> {
  const [loads, agents, tickets] = await Promise.all([
    settled(agentWorkloads(), []), settled(listAgentRecords(), []),
    settled(listTickets({ limit: 100 }), { tickets: [], setupPending: true }),
  ]);
  const open = tickets.tickets.filter((t) => t.status !== "resolved");
  const escalated = open.filter((t) => t.escalated);
  const unassigned = open.filter((t) => !t.assignedAgentId);
  const nameOf = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const text = [
    "🟠 Support", "────────────",
    `Open tickets: ${open.length} · Escalated: ${escalated.length} · Unassigned: ${unassigned.length}`,
    "",
    ...(escalated.length ? ["Escalated:", ...escalated.slice(0, 8).map((t) => `🔴 ${t.ref} · ${t.customerName} — ${t.subject}\nAssigned: ${t.assignedAgentId ?? "unassigned"} · ${when(t.lastMessageAt)}`), ""] : []),
    loads.length ? "Agents:" : "No support agents yet.",
    ...loads.map((l) => `${l.online ? "● Online" : "○ Offline"} ${l.agentId} (${nameOf(l.agentId)}) · open ${l.openLoad} · resolved 7d ${l.resolved7d} · Telegram ${l.telegramLinked ? "linked" : "not linked"}`),
  ].join("\n");
  return { text, buttons: [[{ text: "Dashboard", callback_data: "view:dashboard" }, { text: "Open admin site", url: `${origin}/ds-control#admin-support` }]] };
}
