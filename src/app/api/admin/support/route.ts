import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  agentWorkloads,
  assignTicket,
  createAgent,
  listAgents,
  listTickets,
  logSupportAudit,
  resetAgentPassword,
  setAgentActive,
  SupportError,
} from "@/lib/support";
import { sweepSupportEscalations } from "@/lib/telegram";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Admin support management (/ds-control Support section).
 * GET  agents + all tickets (+ setupPending until support.sql runs)
 * POST {action:"create", name, email}        -> agent + temp password (once)
 *      {action:"deactivate"|"reactivate", agentId}
 *      {action:"reset-password", agentId}    -> temp password (once)
 *      {action:"assign", ticketRef, agentId|null}
 */
const err = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

export async function GET() {
  if (!(await isAdmin())) return err("Admin sign-in required.", 401);
  void sweepSupportEscalations().catch(() => {});
  const [agents, tickets, workload] = await Promise.all([
    listAgents(),
    listTickets({ limit: 100 }),
    agentWorkloads().catch(() => []),
  ]);
  return NextResponse.json({
    agents: agents.agents,
    workload,
    tickets: tickets.tickets,
    setupPending: agents.setupPending || tickets.setupPending,
  });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return err("Admin sign-in required.", 401);
  const blocked = enforceRateLimits([
    {
      key: `admin-support:ip:${clientIp(req)}`,
      rule: { limit: 120, windowMs: 60 * 60_000 },
    },
  ]);
  if (blocked) return rateLimitedResponse(blocked);

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || "");
  try {
    if (action === "create") {
      const result = await createAgent({
        name: String(body?.name || ""),
        email: String(body?.email || ""),
      });
      return NextResponse.json({ ok: true, ...result });
    }
    if (action === "deactivate" || action === "reactivate") {
      const agent = await setAgentActive(
        String(body?.agentId || ""),
        action === "reactivate"
      );
      return NextResponse.json({ ok: true, agent });
    }
    if (action === "reset-password") {
      const result = await resetAgentPassword(String(body?.agentId || ""));
      return NextResponse.json({ ok: true, ...result });
    }
    if (action === "assign") {
      const target =
        body?.agentId === null || body?.agentId === ""
          ? null
          : String(body?.agentId || "");
      const ticket = await assignTicket(
        String(body?.ticketRef || "").trim().toUpperCase(),
        target
      );
      await logSupportAudit("admin", "ticket_assign", ticket.ref, target ?? "unassigned");
      return NextResponse.json({ ok: true, ticket });
    }
    return err("Unknown action.");
  } catch (e) {
    if (e instanceof SupportError) return err(e.message, e.status);
    console.error("[support] admin POST failed:", e instanceof Error ? e.message : e);
    return err("Request failed. Try again.", 500);
  }
}
