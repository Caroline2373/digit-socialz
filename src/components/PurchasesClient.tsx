"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import type { OrderStatus } from "@/lib/types";
import {
  ArrowRightIcon,
  BoltIcon,
  ChevronRightIcon,
  ReceiptIcon,
} from "./icons";

export interface PurchaseSummary {
  id: string;
  status: OrderStatus;
  totalNgn: number;
  createdAt: string;
  summary: string;
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Pending payment",
  paid: "Paid",
  delivered: "Delivered",
  failed: "Failed",
  refunded: "Refunded",
};

const STATUS_CLASS: Record<OrderStatus, string> = {
  pending_payment: "badge status-pending border border-gold/30 bg-gold/10 text-gold",
  paid: "badge status-pending border border-gold/30 bg-gold/10 text-gold",
  delivered: "badge status-success border border-success/30 bg-success/10 text-success",
  failed: "badge status-error border border-error/30 bg-error/10 text-error",
  refunded: "badge border border-line bg-raised text-muted",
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
    TABS.find((t) => t.key === tab)!.match(o.status),
  );
  const page = visible.slice(0, shown);

  return (
    <div>
      <div
        className="no-scrollbar -mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 pr-16 sm:mx-0 sm:px-0"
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
            className={`chip ${tab === t.key ? "chip-active" : ""}`}
          >
            {t.label}
            <span
              className={`money ml-1.5 rounded-full px-1.5 py-px text-[10px] font-extrabold ${
                tab === t.key
                  ? "bg-base/70 text-cream"
                  : "bg-raised text-muted"
              }`}
            >
              {counts[t.key] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="card mt-4 px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
            <ReceiptIcon className="h-5 w-5" />
          </span>
          <p className="mt-4 font-extrabold text-cream">
            {orders.length === 0 ? "No purchases yet" : `No ${tab} purchases`}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
            {orders.length === 0
              ? "When you buy, your orders and delivered accounts will show up here — ready to re-open anytime."
              : "Nothing here yet. Your other purchases are under the other tabs."}
          </p>
          {orders.length === 0 ? (
            <Link href="/shop" className="btn-primary mt-5 px-6 py-3">
              Browse the shop <ArrowRightIcon className="h-4 w-4" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTab("all");
                setShown(PAGE_SIZE);
              }}
              className="btn-ghost mt-5 px-6 py-3"
            >
              View all purchases
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {page.map((order) => (
            <li key={order.id}>
              <Link
                href={`/account/orders/${encodeURIComponent(order.id)}`}
                className="card group flex items-center gap-3.5 p-4 transition-colors duration-150 hover:border-accent/50 sm:p-5"
              >
                <span
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg border ${
                    order.status === "delivered"
                      ? "border-success/30 bg-success/10 text-success"
                      : order.status === "failed"
                        ? "border-error/30 bg-error/10 text-error"
                        : "border-line bg-raised text-muted"
                  }`}
                >
                  {order.status === "delivered" ? (
                    <BoltIcon className="h-5 w-5" />
                  ) : (
                    <ReceiptIcon className="h-5 w-5" />
                  )}
                </span>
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
                    className={`mt-1.5 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${STATUS_CLASS[order.status]}`}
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
