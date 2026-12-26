import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { listTicketsForCustomer } from "@/lib/support";

export const dynamic = "force-dynamic";

/** GET /api/account/support — own tickets + unread count (badge). */
export async function GET() {
  const sectionGate = await sectionApiGate("support"); if (sectionGate) return sectionGate;
  const customer = await getCurrentCustomer({ allowRefresh: true }).catch(() => null);
  if (!customer)
    return NextResponse.json({ error: "Sign in first.", tickets: [], unreadCount: 0 }, { status: 401 });
  try {
    const { tickets, setupPending } = await listTicketsForCustomer(customer);
    return NextResponse.json({
      tickets: tickets.map((t) => ({
        ref: t.ref, subject: t.subject, status: t.status, orderRef: t.orderRef,
        createdAt: t.createdAt, lastMessageAt: t.lastMessageAt,
        unread: t.unreadForCustomer,
        lastPublicMessage: t.lastPublicMessage,
      })),
      unreadCount: tickets.filter((t) => t.unreadForCustomer).length,
      setupPending,
    });
  } catch {
    return NextResponse.json({ error: "Could not load your tickets.", tickets: [], unreadCount: 0 }, { status: 500 });
  }
}
