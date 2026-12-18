import {
  addMessage,
  claimTicket,
  logSupportAudit,
  ticketUrl,
  type AgentRecord,
  type SupportTicket,
} from "./support";
import { listOrdersForCustomer } from "./store";
import { listVtuTxns, type VtuTxn } from "./vtu";
import { listSmmOrders, maskSmmLink, type SmmOrder } from "./smm";
import { listWalletTransactionsForSupport } from "./wallet";
import { sendPlainEmail } from "./notify";
import { SITE_NAME, formatNgn, whatsappLink } from "./data";
import { formatKobo } from "./wallet";
import type { Order, WalletTransaction } from "./types";

/**
 * Shared support actions for the desk + Telegram bot:
 *  - customer recent transactions (orders + VTU + wallet),
 *    read-only and masked: no delivery credentials, VTU
 *    tokens/PINs, provider cost, wallet balance or revenue.
 *  - close/resolve a ticket with an optional closing message;
 *    the customer is notified by email and sees it in My
 *    support. A customer reply reopens the ticket (existing
 *    customer-reply routes set status back to open).
 */

export const maskEmail = (email: string) => {
  const [local, domain] = String(email || "").split("@");
  if (!local || !domain) return "";
  return `${local.slice(0, 1)}***@${domain}`;
};

export const normalizePhone = (raw: string) => {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("234") && digits.length >= 13) digits = `0${digits.slice(3)}`;
  return digits;
};

export const maskPhone = (raw: string) => {
  const digits = normalizePhone(raw);
  if (digits.length < 7) return digits ? "***" : "";
  return `${digits.slice(0, 4)}***${digits.slice(-4)}`;
};

/**
 * Free text (wallet descriptions, provider messages) can embed a
 * full phone number or email — e.g. the VTU wallet debit reads
 * "MTN 1GB CG · 30 days → 07046235417". Mask those everywhere,
 * not just in the dedicated recipient/email fields.
 */
const cleanText = (value: unknown, max = 160) =>
  String(value ?? "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) =>
      maskEmail(m)
    )
    .replace(/\+?234[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{4}\b/g, (m) =>
      maskPhone(m)
    )
    .replace(/\b0\d{10}\b/g, (m) => maskPhone(m))
    .replace(/[A-Za-z0-9_-]{32,}/g, "[hidden]")
    .replace(/(balance[^₦]*|you have\s*)₦[\d,]+(?:\.\d+)?/gi, "$1[hidden]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Short, readable reference: ORD-XXXXXXXXXX stays, long ids keep the tail. */
export const shortReference = (reference: string) => {
  const ref = String(reference || "").trim();
  if (ref.length <= 14) return ref;
  const tail = ref.split(/[-_:]/).filter(Boolean).pop() || ref;
  return tail.length >= 6 && tail.length <= 12 ? `…${tail}` : `…${ref.slice(-8)}`;
};

export const safeSupportOrder = (o: Order) => {
  const items = o.items.map((i) =>
    cleanText(`${i.productName} ${i.variantLabel} ×${i.qty}`, 80)
  );
  return {
    kind: "order" as const,
    id: o.id,
    reference: o.reference,
    shortReference: shortReference(o.id || o.reference),
    title: items.join(", ") || "Order",
    status: o.status,
    customerName: o.customerName,
    email: maskEmail(o.email),
    items,
    total: formatNgn(o.totalNgn),
    amount: formatNgn(o.totalNgn),
    paidVia: o.paymentMethod === "wallet" ? "Wallet" : "Paystack",
    refundedToWallet: false,
    createdAt: o.createdAt,
  };
};

export const safeSupportVtu = (t: VtuTxn) => ({
  kind: "vtu" as const,
  reference: t.reference,
  shortReference: shortReference(t.reference),
  title: cleanText(t.planName, 80) || "Data / airtime",
  service: t.service,
  provider: cleanText(t.provider, 40),
  planName: cleanText(t.planName, 80),
  recipient: maskPhone(t.recipient) || "***",
  amount: formatKobo(t.amountKobo),
  status: t.status,
  message: cleanText(t.message),
  email: maskEmail(t.email),
  paidVia: "Wallet",
  refundedToWallet: false,
  createdAt: t.createdAt,
  // delivery (token/PIN), costKobo and providerReference excluded.
});

const WALLET_TITLE: Record<string, string> = {
  deposit: "Wallet deposit",
  payment: "Wallet payment",
  refund: "Wallet refund",
  adjustment: "Wallet adjustment",
};

export const safeSupportWallet = (t: WalletTransaction) => ({
  kind: "wallet" as const,
  reference: t.reference,
  shortReference: shortReference(t.reference),
  title: WALLET_TITLE[t.type] || "Wallet",
  type: t.type,
  amount: `${t.amountKobo < 0 ? "-" : "+"}${formatKobo(Math.abs(t.amountKobo))}`,
  status: t.status,
  orderCode: t.orderCode,
  description: cleanText(t.description),
  createdAt: t.createdAt,
  // balanceAfterKobo deliberately excluded (reveals balance).
});

export const safeSupportSmm = (o: SmmOrder) => ({
  kind: "smm" as const,
  reference: o.reference,
  shortReference: shortReference(o.reference),
  title: cleanText(`Boost — ${o.serviceName}`, 80),
  platform: o.platform,
  link: maskSmmLink(o.link),
  quantity: o.quantity,
  amount: formatKobo(o.amountKobo),
  status: o.status,
  message: cleanText(o.message),
  email: maskEmail(o.email),
  paidVia: "Wallet",
  refundedToWallet: o.refundedKobo > 0,
  createdAt: o.createdAt,
  // cost, provider order id/charge excluded.
});
export type SupportHistoryItem =
  | ReturnType<typeof safeSupportOrder>
  | ReturnType<typeof safeSupportVtu>
  | ReturnType<typeof safeSupportSmm>
  | ReturnType<typeof safeSupportWallet>;

export async function customerRecentTransactions(
  ticket: SupportTicket,
  limitPerType = 8
) {
  const email = ticket.customerEmail.trim().toLowerCase();
  const phone = normalizePhone(ticket.customerPhone);
  // Fetch wider than we display so a wallet ledger line can be
  // matched to (and merged into) its purchase below, even when
  // deposits push the purchase down the wallet list.
  const fetchLimit = Math.min(25, Math.max(limitPerType, 20));
  const [ordersRaw, vtuByUser, vtuRecent, walletRaw, smmRaw] = await Promise.all([
    listOrdersForCustomer(
      { id: ticket.userId, email },
      { limit: fetchLimit }
    ).catch(() => [] as Order[]),
    ticket.userId
      ? listVtuTxns(ticket.userId, 50).then((r) => r.txns).catch(() => [] as VtuTxn[])
      : Promise.resolve([] as VtuTxn[]),
    listVtuTxns(undefined, 200).then((r) => r.txns).catch(() => [] as VtuTxn[]),
    listWalletTransactionsForSupport({
      userId: ticket.userId,
      email,
      limit: fetchLimit,
    }).catch(() => [] as WalletTransaction[]),
    (ticket.userId ? listSmmOrders(ticket.userId, 50) : listSmmOrders(undefined, 200))
      .then((rows) => rows.filter((o) => (ticket.userId && o.userId === ticket.userId) || o.email.trim().toLowerCase() === email))
      .catch(() => [] as SmmOrder[]),
  ]);

  const vtuSeen = new Set<string>();
  const vtuRaw = [...vtuByUser, ...vtuRecent]
    .filter(
      (t) =>
        (ticket.userId && t.userId === ticket.userId) ||
        t.email.trim().toLowerCase() === email ||
        (phone.length >= 10 && normalizePhone(t.recipient) === phone)
    )
    .filter((t) =>
      vtuSeen.has(t.reference) ? false : (vtuSeen.add(t.reference), true)
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, fetchLimit);

  const orderSeen = new Set<string>();
  const orders = ordersRaw
    .filter((o) => {
      const key = o.id || o.reference;
      return orderSeen.has(key) ? false : (orderSeen.add(key), true);
    })
    .map(safeSupportOrder);
  const vtu = vtuRaw.map(safeSupportVtu);
  const smm = smmRaw.slice(0, fetchLimit).map(safeSupportSmm);

  /**
   * One entry per purchase. A wallet-paid purchase also writes a
   * wallet ledger line (VTU: "vtu-debit:<ref>" / "vtu-refund:<ref>",
   * order: reference = order reference, refund "refund_<ref>",
   * orderCode = order id) — showing both made every purchase
   * appear twice. Merge those into the purchase entry (noting a
   * wallet refund on it); wallet deposits/adjustments and any
   * unmatched wallet line stay as their own entry.
   */
  const vtuByRef = new Map(vtu.map((t) => [t.reference, t]));
  const smmByRef = new Map(smm.map((t) => [t.reference, t]));
  const orderByRef = new Map(orders.map((o) => [o.reference, o]));
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const wallet = walletRaw
    .filter((t) => {
      const ref = t.reference || "";
      const smmMatch = ref.match(/^smm-(debit|refund):(.+?)(?::\d+)?$/);
      if (smmMatch && smmByRef.has(smmMatch[2])) {
        if (smmMatch[1] === "refund") smmByRef.get(smmMatch[2])!.refundedToWallet = true;
        return false;
      }
      const vtuMatch = ref.match(/^vtu-(debit|refund):(.+)$/);
      if (vtuMatch && vtuByRef.has(vtuMatch[2])) {
        if (vtuMatch[1] === "refund")
          vtuByRef.get(vtuMatch[2])!.refundedToWallet = true;
        return false;
      }
      const order =
        orderByRef.get(ref) ||
        (ref.startsWith("refund_")
          ? orderByRef.get(ref.slice("refund_".length))
          : undefined) ||
        (t.orderCode ? orderById.get(t.orderCode) : undefined);
      if (order && (t.type === "payment" || t.type === "refund")) {
        if (t.type === "refund") order.refundedToWallet = true;
        return false;
      }
      return true;
    })
    .map(safeSupportWallet);

  const recent: SupportHistoryItem[] = [...orders, ...vtu, ...smm, ...wallet]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);
  return {
    orders,
    vtu,
    smm,
    wallet,
    recent,
    matchedBy: [
      ticket.userId ? "account" : null,
      email ? "email" : null,
      phone ? "phone" : null,
    ].filter(Boolean) as string[],
    whatsappUrl: ticket.customerPhone
      ? `https://wa.me/${ticket.customerPhone.replace(/\D/g, "").replace(/^0/, "234")}?text=${encodeURIComponent(
          `Hi ${ticket.customerName}, this is ${SITE_NAME} support about ticket ${ticket.ref}.`
        )}`
      : whatsappLink(`Hi! About support ticket ${ticket.ref}.`),
  };
}

const fmtWhen = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));

const statusText = (status: string) => {
  const text = status.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/**
 * Telegram history card — latest first, one entry per purchase,
 * masked, with clear space between entries and short lines so
 * it is easy on the eyes on a phone.
 */
export function formatTelegramHistory(
  ticket: SupportTicket,
  history: Awaited<ReturnType<typeof customerRecentTransactions>>
): string {
  const header = [
    `🧾 Recent transactions`,
    `${ticket.customerName} · Ticket ${ticket.ref}`,
  ].join("\n");
  if (!history.recent.length)
    return `${header}\n\nNo recent orders, data/airtime or wallet deposits found for this customer.`;

  const blocks = history.recent.slice(0, 8).map((item, i) => {
    const n = `${i + 1}.`;
    if (item.kind === "order")
      return [
        `${n} 🛒 ${item.title}`,
        `   ${item.amount} · ${statusText(item.status)} · ${item.paidVia}`,
        ...(item.refundedToWallet ? [`   Refunded to wallet`] : []),
        `   ${fmtWhen(item.createdAt)}`,
        `   Ref ${item.shortReference}`,
      ].join("\n");
    if (item.kind === "smm") {
      return [
        `${n} 🚀 ${item.title}`,
        `   ${item.amount} · ${statusText(item.status)} · ${item.quantity.toLocaleString()}`,
        `   ${fmtWhen(item.createdAt)} · ${item.link}`,
        `   Ref ${item.shortReference}`,
        ...(item.refundedToWallet ? [`   Refunded to wallet`] : []),
      ].join("\n");
    }
    if (item.kind === "vtu") {
      // The provider's success line only repeats the status;
      // show a note only when something needs attention.
      const note =
        item.status !== "successful" && item.message ? item.message : "";
      return [
        `${n} 📱 ${item.title}`,
        `   ${item.amount} · ${statusText(item.status)}`,
        ...(item.refundedToWallet && item.status !== "refunded"
          ? [`   Refunded to wallet`]
          : []),
        `   ${fmtWhen(item.createdAt)} · To ${item.recipient}`,
        `   Ref ${item.shortReference}`,
        ...(note ? [`   Note: ${note}`] : []),
      ].join("\n");
    }
    return [
      `${n} 👛 ${item.title}`,
      `   ${item.amount} · ${statusText(item.status)}`,
      `   ${fmtWhen(item.createdAt)}`,
      `   Ref ${item.shortReference}`,
    ].join("\n");
  });

  return [
    header,
    "",
    blocks.join("\n\n"),
    "",
    "Read-only. No delivery details, PINs or balance shown.",
  ]
    .join("\n")
    .slice(0, 3900);
}

/**
 * Close a ticket. Optional closing message goes to the customer
 * thread + email; without one a short system closing note is
 * posted. Idempotent: closing an already-resolved ticket does
 * not post or email again.
 */
export async function closeSupportTicket(input: {
  ticket: SupportTicket;
  agent: Pick<AgentRecord, "id" | "name">;
  closingMessage?: string;
  via: "desk" | "telegram";
  origin: string;
}): Promise<{ ticket: SupportTicket; alreadyClosed: boolean }> {
  const { ticket, agent } = input;
  if (ticket.status === "resolved")
    return { ticket, alreadyClosed: true };

  const closing = (input.closingMessage ?? "").trim().slice(0, 4000);
  const body =
    closing ||
    `This ticket has been marked resolved by ${agent.id}. If you still need help, reply here and it will reopen.`;
  const result = await addMessage({
    ticket,
    senderType: closing ? "agent" : "system",
    senderName: closing ? `${agent.name} (${agent.id})` : `${SITE_NAME} Support`,
    agentId: agent.id,
    body,
    internal: false,
    nextStatus: "resolved",
  });
  let updated = result.ticket;
  if (!updated.assignedAgentId)
    updated = await claimTicket(updated.ref, agent.id).catch(() => updated);
  await logSupportAudit(
    agent.id,
    "ticket_resolved",
    ticket.ref,
    `closed via ${input.via}${closing ? " with closing message" : ""}`
  );
  await logSupportAudit(agent.id, "ticket_status", ticket.ref, "resolved");

  const url = await ticketUrl(input.origin, updated).catch(() => "");
  void sendPlainEmail({
    to: updated.customerEmail,
    name: updated.customerName,
    subject: `${SITE_NAME} support ticket ${updated.ref} — resolved`,
    body: [
      `Hi ${updated.customerName}, your support ticket ${updated.ref} has been marked resolved.`,
      "",
      body,
      "",
      "If the issue is not resolved, reply and the ticket will reopen:",
      ...(url ? [url] : []),
      "Or sign in and open My support in your account.",
    ].join("\n"),
  }).catch(() => {});
  return { ticket: updated, alreadyClosed: false };
}
