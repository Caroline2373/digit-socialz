"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import type { OrderStatus } from "@/lib/types";
import ProductLogo from "./ProductLogo";
import { ArrowRightIcon, ChevronRightIcon, ReceiptIcon } from "./icons";

export interface PurchaseSummary {
  id: string;
  status: OrderStatus;
  totalNgn: number;
  createdAt: string;
  summary: string;
  /** First item's logo snapshot + name (letter-badge fallback). */
  logoUrl?: string | null;
  productName?: string;
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Pending payment",
  paid: "Paid",
  delivered: "Delivered",
  failed: "Failed",
  refunded: "Refunded",
};

const STATUS_CLASS: Record<OrderStatus, string> = {
  pending_payment: "status-pill status-pending",
  paid: "status-pill status-pending",
  delivered: "status-pill status-success",
  failed: "status-pill status-error",
  refunded: "status-pill border-line bg-tile text-muted",
};

type Tab = "all" | "pending" | "completed" | "cancelled";
const TABS: { key: Tab; label: string; match: (s: OrderStatus) => boolean }[] =
  [
    { key: "all", label: "All", match: () => true },
    {
      key: "pending",
      label: "Pending",
      match: (s) => s === "pending_payment" || s === "paid",
    },
    { key: "completed", label: "Completed", match: (s) => s === "delivered" },
    {
      key: "cancelled",
      label: "Cancelled",
      match: (s) => s === "failed" || s === "refunded",
    },
  ];

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(new Date(iso));

// Render in pages so a long history doesn't build hundreds of DOM
// rows at once. The full (server-capped) list is already loaded —
// tab counts need it — so this pages rendering, not fetching.
const PAGE_SIZE = 25;

export default function PurchasesClient({
  orders,
}: {
  orders: PurchaseSummary[];
}) {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        TABS.map((t) => [
          t.key,
          orders.filter((o) => t.match(o.status)).length,
        ]),
      ),
    [orders],
  );
  const visible = orders.filter((o) =>
    TABS.find((t) => t.key === tab)!.match(o.status) &&
    (o.summary + " " + o.id).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const page = visible.slice(0, shown);

  return (
    <div>
      {orders.length > 3 && (
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE_SIZE); }} placeholder="Search purchases or order ID…" aria-label="Search purchases" className="input mb-3 rounded-full bg-surface" />
      )}
      <div
        className="no-scrollbar flex max-w-full snap-x gap-2 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Filter purchases by status"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => {
              setTab(t.key);
              setShown(PAGE_SIZE);
            }}
            className={`chip shrink-0 snap-start ${tab === t.key ? "chip-active" : ""}`}
          >
            {t.label}
            <span
              className={`money ml-1.5 rounded-full px-1.5 py-px text-[10px] font-extrabold ${
                tab === t.key
                  ? "bg-on-accent/20 text-on-accent"
                  : "bg-tile text-muted"
              }`}
            >
              {counts[t.key] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="card mt-4 px-6 py-14 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-accent/30 bg-tile text-accent">
            <ReceiptIcon className="h-6 w-6" />
          </span>
          <p className="mt-4 font-display text-lg font-extrabold tracking-tight text-cream">
            {orders.length === 0
              ? "Nothing here yet — your first order will land here"
              : `No ${tab} purchases`}
          </p>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
            {orders.length === 0
              ? "When you buy, the order and its delivered account details stay saved here, ready to re-open whenever you need them."
              : "Nothing in this tab yet. Your other purchases are under the other tabs."}
          </p>
          {orders.length === 0 ? (
            <Link
              href="/shop"
              className="btn-primary mt-6 min-h-[52px] rounded-full px-7 py-3.5"
            >
              Browse the shop <ArrowRightIcon className="h-4 w-4" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTab("all");
                setShown(PAGE_SIZE);
              }}
              className="btn-ghost mt-6 min-h-[52px] rounded-full px-7 py-3.5"
            >
              View all purchases
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {page.map((order, i) => (
            <li
              key={order.id}
              className={i < 8 ? "stagger-item" : undefined}
              style={
                i < 8
                  ? ({ "--stagger-delay": `${i * 30}ms` } as React.CSSProperties)
                  : undefined
              }
            >
              <Link
                href={`/account/orders/${encodeURIComponent(order.id)}`}
                className="card group flex items-center gap-3.5 p-4 transition-colors duration-150 hover:border-accent/50 sm:p-5"
              >
                <ProductLogo
                  name={order.productName || order.summary || "Order"}
                  logoUrl={order.logoUrl}
                  size="sm"
                  className="h-11 w-11"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold tracking-tight text-cream">
                    {order.summary || order.id}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted">
                    <span className="font-mono">{order.id}</span> ·{" "}
                    {formatDate(order.createdAt)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="money block font-extrabold text-cream">
                    {formatNgn(order.totalNgn)}
                  </span>
                  <span
                    className={`mt-1.5 ${STATUS_CLASS[order.status]}`}
                  >
                    {STATUS_LABEL[order.status]}
                  </span>
                </span>
                <ChevronRightIcon className="hidden h-5 w-5 shrink-0 text-faint group-hover:text-accent sm:block" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {visible.length > shown ? (
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
            className="btn-ghost px-6 py-3"
          >
            Load more purchases ({visible.length - shown} older)
          </button>
        </div>
      ) : null}
    </div>
  );
}
