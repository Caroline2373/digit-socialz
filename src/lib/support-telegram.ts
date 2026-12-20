import {
  agentCanAccessTicket,
  getTicket,
  listMessages,
  listTickets,
  type AgentRecord,
  type SupportTicket,
  type SupportTicketSummary,
} from "./support";
import {
  customerRecentTransactions,
  formatTelegramHistory,
  maskEmail,
  maskPhone,
  safeSupportOrder,
  safeSupportVtu,
} from "./support-actions";
import { deliveriesForOrder, getOrder, getOrderByReference, listOrdersByEmail } from "./store";
import { listVtuTxns } from "./vtu";
import type { TelegramButton } from "./telegram";

/**
 * Support Telegram bot views — same design language as the
 * Admin bot v2 (spaced numbered cards, inline sections,
 * pagination, Back/Home) within agent permissions only:
 * own assigned + unassigned tickets, masked read-only
 * order/VTU lookup, no credentials/refunds/revenue/bank/
 * product editing. Actions live in the webhook route and
 * are audit-logged by Support ID there.
 */

export type SupportBotView = { text: string; buttons: TelegramButton[][] };

export const SUPPORT_BOT_CANNED = [
  "Hi! Thanks for reaching out. Please share your order ID or the phone number the data/airtime was sent to, so I can check it for you.",
  "I have checked this for you — it is still processing at the provider. Please give it a few minutes; if it does not deliver, your wallet is refunded automatically.",
  "Your delivery was sent to your account email and is also on your order page under My purchases. Please check your spam folder too.",
  "Sorry about the delay. I have escalated this to the admin and we will update you here shortly.",
  "This is now resolved. Please reply here if anything else comes up — thank you for choosing Digit Socialz.",
] as const;

const btn = (text: string, callback_data: string): TelegramButton => ({
  text: text.slice(0, 60),
  callback_data: callback_data.slice(0, 64),
});
const head = (t: string) => `🟠 ${t}\n────────────`;
export const supportNav = (back = "view:dashboard"): TelegramButton[] => [
  btn("⬅️ Back", back),
  btn("🏠 Home", "view:dashboard"),
];
const pageBtns = (base: string, page: number, total: number, per = 6): TelegramButton[] => {
  const pages = Math.max(1, Math.ceil(total / per));
  const row: TelegramButton[] = [];
  if (page > 0) row.push(btn("⬅️ Prev", `${base}:${page - 1}`));
  row.push(btn(`Page ${page + 1}/${pages}`, `${base}:${page}`));
  if (page < pages - 1) row.push(btn("Next ➡️", `${base}:${page + 1}`));
  return row;
};
export const when = (iso?: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Lagos", day: "numeric", month: "short",
        hour: "numeric", minute: "2-digit", hour12: true,
      }).format(new Date(iso))
    : "—";
export const statusLabel = (s: string) =>
  ({ new: "🆕 New", open: "🔵 Open", waiting: "⏳ Waiting for customer", resolved: "✅ Resolved" } as Record<string, string>)[s] || s;

/** Every ticket this agent may see: own + unassigned only. */
export async function scopedTickets(agentId: string, search = ""): Promise<SupportTicketSummary[]> {
  const { tickets } = await listTickets({ search, limit: 200 });
  return tickets.filter((t) => agentCanAccessTicket(t, agentId));
}
const isOpen = (t: SupportTicketSummary) => t.status !== "resolved";
const needsReply = (t: SupportTicketSummary) => isOpen(t) && t.unreadForAgent;

export async function supportDashboardView(agent: AgentRecord, origin: string): Promise<SupportBotView> {
  const all = await scopedTickets(agent.id).catch(() => [] as SupportTicketSummary[]);
  const mine = all.filter((t) => t.assignedAgentId === agent.id && isOpen(t));
  const needs = all.filter(needsReply);
  const unassigned = all.filter((t) => !t.assignedAgentId && isOpen(t));
  const escalated = all.filter((t) => t.escalated && isOpen(t));
  const resolvedMine = all.filter((t) => t.assignedAgentId === agent.id && t.status === "resolved");
  return {
    text: [
      head("Digit Socialz Support — Dashboard"), "",
      `🎧 ${agent.name} (${agent.id})`,
      agent.online ? "🟢 Online — new tickets are shared fairly with you" : "🔴 Offline — tap Online to receive new tickets", "",
      `🔔 Needs reply\n${needs.length} ticket(s) waiting on an agent`, "",
      `🎫 My open tickets\n${mine.length} assigned to you`, "",
      `📥 Unassigned\n${unassigned.length} waiting to be claimed`, "",
      escalated.length ? `🆘 Escalated\n${escalated.length} escalated ticket(s) in your scope` : "✅ No escalated tickets in your scope", "",
      `✅ Resolved by you\n${resolvedMine.length} in recent history`, "",
      "Tap a section below. Just type any time — your message replies to your active/latest ticket.",
    ].join("\n"),
    buttons: [
      [btn(`🔔 Needs reply${needs.length ? ` (${needs.length})` : ""}`, "view:needs"), btn(`🎫 My tickets${mine.length ? ` (${mine.length})` : ""}`, "view:mine")],
      [btn(`📥 Unassigned${unassigned.length ? ` (${unassigned.length})` : ""}`, "view:unassigned"), btn("🔎 Lookup", "view:lookup")],
      [btn(agent.online ? "🔴 Go offline" : "🟢 Go online", agent.online ? "act:offline" : "act:online"), btn("⚙️ Settings", "view:settings")],
      [{ text: "🌐 Open support desk", url: `${origin}/ds-support` }],
    ],
  };
}

export type TicketListFilter = "mine" | "needs" | "unassigned" | "resolved" | "all";
export const LIST_TITLES: Record<TicketListFilter, string> = {
  mine: "🎫 My tickets", needs: "🔔 Needs reply", unassigned: "📥 Unassigned",
  resolved: "✅ Resolved", all: "🎧 All in my scope",
};

export async function supportTicketListView(
  agent: AgentRecord, filter: TicketListFilter, page = 0, query = ""
): Promise<SupportBotView> {
  const all = await scopedTickets(agent.id, query).catch(() => [] as SupportTicketSummary[]);
  const list = all.filter((t) =>
    filter === "mine" ? t.assignedAgentId === agent.id && isOpen(t)
    : filter === "needs" ? needsReply(t)
    : filter === "unassigned" ? !t.assignedAgentId && isOpen(t)
    : filter === "resolved" ? t.status === "resolved"
    : true
  ).sort((a, b) => {
    const aw = a.awaitingAgentSince ? Date.parse(a.awaitingAgentSince) : 0;
    const bw = b.awaitingAgentSince ? Date.parse(b.awaitingAgentSince) : 0;
    if (filter === "needs" && aw && bw) return aw - bw; // longest waiting first
    return Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);
  });
  const per = 6;
  const p = Math.min(Math.max(0, page), Math.max(0, Math.ceil(list.length / per) - 1));
  const shown = list.slice(p * per, p * per + per);
  return {
    text: [
      head(LIST_TITLES[filter]), "",
      query ? `Search: “${query}” · ${list.length} found` : `${list.length} ticket(s). Tap one to open it.`, "",
      ...(shown.length
        ? shown.flatMap((t, i) => [
            `${p * per + i + 1}. ${t.unreadForAgent && isOpen(t) ? "● " : ""}${t.ref} · ${statusLabel(t.status)}${t.escalated ? " · 🆘" : ""}`,
            `${t.customerName} — ${t.subject}`,
            `${t.assignedAgentId ? `Assigned: ${t.assignedAgentId}` : "Unassigned"} · ${when(t.lastMessageAt)}`,
            ...(t.lastPublicMessage ? [`“${t.lastPublicMessage.body.slice(0, 120)}”`] : []),
            "",
          ])
        : ["Nothing here right now. 🎉", ""]),
    ].join("\n"),
    buttons: [
      ...shown.map((t) => [btn(`${t.unreadForAgent && isOpen(t) ? "● " : ""}${t.ref} · ${t.customerName} — ${t.subject}`, `open:${t.ref}`)]),
      pageBtns(`list:${filter}`, p, list.length, per),
      [btn("🔎 Search tickets", "flow:ticket-search"), btn("🔄 Refresh", `list:${filter}:${p}`)],
      supportNav(),
    ],
  };
}

export async function supportTicketDetailView(
  agent: AgentRecord, ref: string, origin: string
): Promise<SupportBotView | null> {
  const ticket = await getTicket(ref).catch(() => null);
  if (!ticket || !agentCanAccessTicket(ticket, agent.id)) return null;
  const messages = await listMessages(ticket.ref, { includeInternal: true }).catch(() => []);
  const recent = messages.slice(-8);
  const mine = ticket.assignedAgentId === agent.id;
  return {
    text: [
      head(`Ticket ${ticket.ref}`), "",
      `${statusLabel(ticket.status)}${ticket.escalated ? " · 🆘 Escalated" : ""}`,
      `Assigned: ${ticket.assignedAgentId ?? "Unassigned"}`, "",
      `👤 ${ticket.customerName}`,
      `Email: ${maskEmail(ticket.customerEmail) || "—"} · Phone: ${maskPhone(ticket.customerPhone) || "—"}`,
      ...(ticket.orderRef ? [`Order/service: ${ticket.orderRef}`] : []),
      `Subject: ${ticket.subject}`,
      `Opened: ${when(ticket.createdAt)} · Last message: ${when(ticket.lastMessageAt)}`, "",
      "💬 Thread (latest):", "",
      ...(recent.length
        ? recent.flatMap((m) => [
            `${m.internal ? "🔒 Internal note" : m.senderType === "customer" ? "👤 Customer" : `🎧 ${m.senderName}`} · ${when(m.createdAt)}`,
            m.body.slice(0, 600), "",
          ])
        : ["No messages yet.", ""]),
      ticket.status === "resolved"
        ? "This ticket is resolved. Reopen it if the customer still needs help."
        : "Just type to reply to this customer, or tap an action below.",
    ].join("\n").slice(0, 3900),
    buttons: [
      ...(ticket.status !== "resolved"
        ? [
            [btn("💬 Reply", `reply:${ticket.ref}`), btn("⚡ Quick replies", `canned:${ticket.ref}`)],
            [btn("🔒 Internal note", `note:${ticket.ref}`), btn("🧾 Customer history", `history:${ticket.ref}`)],
            [
              ...(!ticket.assignedAgentId ? [btn("🙋 Claim", `claim:${ticket.ref}`)] : []),
              btn("🔎 Lookup order/VTU", `lookup-ticket:${ticket.ref}`),
            ],
            [btn("🆘 Escalate", `escalate:${ticket.ref}`), btn("✅ Resolve / Close", `close:${ticket.ref}`)],
          ]
        : [
            [btn("🔁 Reopen ticket", `reopen:${ticket.ref}`), btn("🧾 Customer history", `history:${ticket.ref}`)],
            [btn("🔒 Internal note", `note:${ticket.ref}`), btn("🔎 Lookup order/VTU", `lookup-ticket:${ticket.ref}`)],
          ]),
      [
        ...(ticket.customerPhone
          ? [{ text: "WhatsApp customer", url: `https://wa.me/${ticket.customerPhone.replace(/\D/g, "").replace(/^0/, "234")}?text=${encodeURIComponent(`Hi ${ticket.customerName}, this is Digit Socialz support about ticket ${ticket.ref}.`)}` }]
          : []),
        { text: "🌐 Desk", url: `${origin}/ds-support` },
      ],
      supportNav(mine ? "view:mine" : "view:needs"),
    ],
  };
}

export function supportCannedView(ticket: SupportTicket): SupportBotView {
  return {
    text: [
      head(`⚡ Quick replies — ${ticket.ref}`), "",
      "Tap one to preview it. Nothing sends until you confirm.", "",
      ...SUPPORT_BOT_CANNED.flatMap((c, i) => [`${i + 1}. ${c}`, ""]),
    ].join("\n"),
    buttons: [
      ...SUPPORT_BOT_CANNED.map((c, i) => [btn(`${i + 1}. ${c}`, `canned-send:${ticket.ref}:${i}`)]),
      supportNav(`open:${ticket.ref}`),
    ],
  };
}

export function supportCannedConfirmView(ticket: SupportTicket, index: number): SupportBotView {
  return {
    text: [
      head(`Send quick reply — ${ticket.ref}`), "",
      `To: ${ticket.customerName}`, "",
      `“${SUPPORT_BOT_CANNED[index]}”`, "",
      "The customer sees this in My support and by email.",
    ].join("\n"),
    buttons: [
      [btn("✅ Send it", `canned-confirm:${ticket.ref}:${index}`)],
      [btn("⬅️ Back to quick replies", `canned:${ticket.ref}`), btn("🏠 Home", "view:dashboard")],
    ],
  };
}

export async function supportHistoryView(ticket: SupportTicket): Promise<SupportBotView> {
  const history = await customerRecentTransactions(ticket, 8);
  return {
    text: formatTelegramHistory(ticket, history),
    buttons: [
      [btn("💬 Reply", `reply:${ticket.ref}`), btn("🎫 Open ticket", `open:${ticket.ref}`)],
      supportNav(`open:${ticket.ref}`),
    ],
  };
}

/** Read-only masked lookup — same shapes the desk returns.
 * Scoped (Batch 1): browsing by customer email/phone is only
 * allowed inside a ticket the agent can access (allowBrowse);
 * standalone lookup is exact order ID / service reference only,
 * so an agent cannot enumerate any customer's history. */
export async function supportLookup(query: string, opts?: { allowBrowse?: boolean }) {
  const q = query.trim();
  const orders: (ReturnType<typeof safeSupportOrder> & { deliveredItems?: number })[] = [];
  const vtu: ReturnType<typeof safeSupportVtu>[] = [];
  if (!q) return { orders, vtu };
  if (q.includes("@")) {
    if (!opts?.allowBrowse) return { orders, vtu };
    const email = q.toLowerCase();
    for (const o of await listOrdersByEmail(email, { limit: 10 }).catch(() => []))
      orders.push(safeSupportOrder(o));
    const { txns } = await listVtuTxns(undefined, 200).catch(() => ({ txns: [] as any[] }));
    for (const t of txns.filter((t: any) => t.email.toLowerCase() === email).slice(0, 10))
      vtu.push(safeSupportVtu(t));
    return { orders, vtu };
  }
  const order =
    (await getOrder(q).catch(() => undefined)) ??
    (await getOrderByReference(q).catch(() => undefined));
  if (order) {
    const deliveries = await deliveriesForOrder(order.id).catch(() => []);
    orders.push({ ...safeSupportOrder(order), deliveredItems: deliveries.length });
  }
  const { txns } = await listVtuTxns(undefined, 200).catch(() => ({ txns: [] as any[] }));
  const phone = q.replace(/\D/g, "").replace(/^234/, "0");
  const exact = txns.find((t: any) => t.reference === q);
  if (exact) vtu.push(safeSupportVtu(exact));
  else if (phone.length >= 10 && opts?.allowBrowse)
    for (const t of txns
      .filter((t: any) => t.recipient.replace(/\D/g, "").replace(/^234/, "0") === phone)
      .slice(0, 5))
      vtu.push(safeSupportVtu(t));
  return { orders, vtu };
}

export function supportLookupView(
  query: string,
  result: Awaited<ReturnType<typeof supportLookup>>,
  ticketRef?: string
): SupportBotView {
  const { orders, vtu } = result;
  const lines: string[] = [head("🔎 Lookup"), "", `Search: “${query.slice(0, 80)}”`, ""];
  if (!orders.length && !vtu.length)
    lines.push("No order or data/airtime found for that search.", "", "Try the order ID, service reference, customer email or phone number.");
  orders.forEach((o, i) => {
    lines.push(
      `${i + 1}. 🛒 ${o.title}`,
      `   ${o.amount} · ${o.status.replace(/_/g, " ")} · ${o.paidVia}`,
      `   ${o.customerName} · ${o.email}`,
      `   ${when(o.createdAt)} · Ref ${o.shortReference}`,
      ...(o.deliveredItems !== undefined ? [`   Delivered items: ${o.deliveredItems}`] : []),
      ""
    );
  });
  vtu.forEach((t, i) => {
    lines.push(
      `${orders.length + i + 1}. 📱 ${t.title}`,
      `   ${t.amount} · ${t.status.replace(/_/g, " ")} · To ${t.recipient}`,
      `   ${when(t.createdAt)} · Ref ${t.shortReference}`,
      ...(t.status !== "successful" && t.message ? [`   Note: ${t.message}`] : []),
      ""
    );
  });
  lines.push("Read-only. No delivery details, PINs or balance shown.");
  const buttons: TelegramButton[][] = [];
  // Resend/requery are tied to a ticket (audit + customer context),
  // exactly like the desk — only offered from a ticket lookup.
  if (ticketRef) {
    for (const o of orders.slice(0, 3))
      if ((o.deliveredItems ?? 0) > 0)
        buttons.push([btn(`📧 Resend delivery email · ${o.shortReference}`, `resend:${ticketRef}:${o.id}`)]);
    for (const t of vtu.slice(0, 3))
      if (["pending_review", "pending", "processing"].includes(t.status))
        buttons.push([btn(`🔄 Requery provider · ${t.shortReference}`, `requery:${ticketRef}:${t.reference}`)]);
  }
  buttons.push([btn("🔎 New lookup", "flow:lookup")]);
  buttons.push(supportNav(ticketRef ? `open:${ticketRef}` : "view:dashboard"));
  return { text: lines.join("\n").slice(0, 3900), buttons };
}

export function supportSettingsView(agent: AgentRecord, origin: string): SupportBotView {
  return {
    text: [
      head("⚙️ Settings"), "",
      `🎧 ${agent.name} (${agent.id})`,
      agent.online ? "🟢 Online — receiving new tickets (fair sharing)" : "🔴 Offline — no new tickets until you go online",
      `Telegram: ${agent.telegramUsername ? `@${agent.telegramUsername}` : "linked"}`, "",
      "Fair routing: new tickets go to the online agent with the least work. If a ticket gets no agent reply in 15 minutes it escalates and is reassigned.", "",
      "You can only see tickets assigned to you or unassigned. Delivery details, refunds and revenue stay admin-only.",
    ].join("\n"),
    buttons: [
      [btn(agent.online ? "🔴 Go offline" : "🟢 Go online", agent.online ? "act:offline" : "act:online"), btn("❓ Help", "view:help")],
      [{ text: "🌐 Open support desk", url: `${origin}/ds-support` }],
      supportNav(),
    ],
  };
}

export function supportHelpView(agent: AgentRecord, origin: string, activeRef?: string | null): SupportBotView {
  return {
    text: [
      head("🎧 Digit Socialz Support"), "",
      `${agent.id} · ${agent.online ? "🟢 Online" : "🔴 Offline"}${activeRef ? ` · ▶ Active ${activeRef}` : ""}`, "",
      "💬 Just type — your message replies to your active/latest ticket.",
      "Reply to any ticket message to answer that exact ticket.", "",
      "🏠 Dashboard — your work at a glance",
      "🔔 Needs reply — customers waiting on an agent",
      "🎫 My tickets — assigned to you",
      "📥 Unassigned — claim one to take it",
      "🔎 Lookup — order / data / airtime status (read-only)",
      "⚙️ Settings — online/offline and how routing works", "",
      "Commands: /dashboard /tickets /needs /unassigned",
      "/lookup /history /close /claim /online /offline",
      "/status /desk /help", "",
      `Desk: ${origin}/ds-support`,
    ].join("\n"),
    buttons: [
      [btn("🏠 Dashboard", "view:dashboard"), btn("🔔 Needs reply", "view:needs")],
      [{ text: "🌐 Open support desk", url: `${origin}/ds-support` }],
    ],
  };
}
