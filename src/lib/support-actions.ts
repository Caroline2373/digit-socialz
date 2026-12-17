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

const cleanText = (value: unknown, max = 160) =>
  String(value ?? "")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[hidden]")
    .replace(/(balance[^₦]*|you have\s*)₦[\d,]+(?:\.\d+)?/gi, "$1[hidden]")
    .trim()
    .slice(0, max);

export const safeSupportOrder = (o: Order) => ({
  kind: "order" as const,
  id: o.id,
  reference: o.reference,
  status: o.status,
  customerName: o.customerName,
  email: maskEmail(o.email),
  items: o.items.map((i) => `${i.productName} ${i.variantLabel} ×${i.qty}`),
  total: formatNgn(o.totalNgn),
  amount: formatNgn(o.totalNgn),
  paidVia: o.paymentMethod === "wallet" ? "Wallet" : "Paystack",
  createdAt: o.createdAt,
});

export const safeSupportVtu = (t: VtuTxn) => ({
  kind: "vtu" as const,
  reference: t.reference,
  service: t.service,
  provider: t.provider,
  planName: t.planName,
  recipient: maskPhone(t.recipient) || "***",
  amount: formatKobo(t.amountKobo),
  status: t.status,
  message: cleanText(t.message),
  email: maskEmail(t.email),
  createdAt: t.createdAt,
  // delivery (token/PIN), costKobo and providerReference excluded.
});

export const safeSupportWallet = (t: WalletTransaction) => ({
  kind: "wallet" as const,
  reference: t.reference,
  type: t.type,
  amount: `${t.amountKobo < 0 ? "-" : "+"}${formatKobo(Math.abs(t.amountKobo))}`,
  status: t.status,
  orderCode: t.orderCode,
  description: cleanText(t.description),
  createdAt: t.createdAt,
  // balanceAfterKobo deliberately excluded (reveals balance).
});

export type SupportHistoryItem =
  | ReturnType<typeof safeSupportOrder>
  | ReturnType<typeof safeSupportVtu>
  | ReturnType<typeof safeSupportWallet>;

export async function customerRecentTransactions(
  ticket: SupportTicket,
  limitPerType = 8
) {
  const email = ticket.customerEmail.trim().toLowerCase();
  const phone = normalizePhone(ticket.customerPhone);
  const [ordersRaw, vtuByUser, vtuRecent, walletRaw] = await Promise.all([
    listOrdersForCustomer(
      { id: ticket.userId, email },
      { limit: limitPerType }
    ).catch(() => [] as Order[]),
    ticket.userId
      ? listVtuTxns(ticket.userId, 50).then((r) => r.txns).catch(() => [] as VtuTxn[])
      : Promise.resolve([] as VtuTxn[]),
    listVtuTxns(undefined, 200).then((r) => r.txns).catch(() => [] as VtuTxn[]),
    listWalletTransactionsForSupport({
      userId: ticket.userId,
      email,
      limit: limitPerType,
    }).catch(() => [] as WalletTransaction[]),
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
    .slice(0, limitPerType);

  const orders = ordersRaw.map(safeSupportOrder);
  const vtu = vtuRaw.map(safeSupportVtu);
  const wallet = walletRaw.map(safeSupportWallet);
  const recent: SupportHistoryItem[] = [...orders, ...vtu, ...wallet].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt)
  );
  return {
    orders,
    vtu,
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

const statusText = (status: string) => status.replace(/_/g, " ");

/** Compact Telegram history card — latest first, masked. */
export function formatTelegramHistory(
  ticket: SupportTicket,
  history: Awaited<ReturnType<typeof customerRecentTransactions>>
): string {
  const lines = [
    `🧾 Recent transactions — ${ticket.customerName}`,
    `Ticket ${ticket.ref} · matched by ${history.matchedBy.join(", ") || "email"}`,
    "────────────",
  ];
  if (!history.recent.length) {
    lines.push("No recent orders, data/airtime or wallet transactions found for this customer.");
    return lines.join("\n");
  }
  for (const item of history.recent.slice(0, 12)) {
    if (item.kind === "order")
      lines.push(
        `🛒 ${fmtWhen(item.createdAt)} · ${item.id}\n${item.items.join(", ")} · ${item.amount} · ${statusText(item.status)} · ${item.paidVia}`
      );
    else if (item.kind === "vtu")
      lines.push(
        `📱 ${fmtWhen(item.createdAt)} · ${item.reference}\n${item.provider} ${item.planName} → ${item.recipient} · ${item.amount} · ${statusText(item.status)}${item.message ? `\n${item.message}` : ""}`
      );
    else
      lines.push(
        `👛 ${fmtWhen(item.createdAt)} · ${item.reference}\nWallet ${item.type} · ${item.amount} · ${statusText(item.status)}${item.description ? ` · ${item.description}` : ""}${item.orderCode ? ` · ${item.orderCode}` : ""}`
      );
  }
  lines.push("", "Read-only. No delivery details, PINs or balance shown.");
  return lines.join("\n").slice(0, 3900);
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
