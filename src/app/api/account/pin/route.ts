import { NextResponse } from "next/server";
import { getCurrentCustomer, verifyCustomerPassword } from "@/lib/customer-auth";
import {
  pinStatus, setTransactionPin, replaceTransactionPin,
  verifyTransactionPin, PinError,
} from "@/lib/transaction-pin";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { sendPlainEmail } from "@/lib/notify";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };
// PIN change/reset is a money-security event: always email the
// account owner so a hijacked session cannot silently swap the PIN.
const notifyPinChanged = (email: string, what: string) =>
  void sendPlainEmail({ to: email, subject: "Your Digit Socialz transaction PIN was " + what,
    body: `Hello,\n\nYour Digit Socialz transaction PIN was ${what} just now.\n\nIf this was you, no action is needed. If it was not you, change your account password immediately and contact support on WhatsApp.` }).catch(() => {});

/** GET -> { set, locked, setupPending } (never the PIN/hash). */
export async function GET() {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: H });
  return NextResponse.json(await pinStatus(customer.id), { headers: H });
}

/**
 * POST { action: "set", pin }
 *      { action: "change", currentPin, pin }
 *      { action: "reset", password, pin }  (forgot PIN)
 */
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: H });
  const blocked = enforceRateLimits([
    { key: `pin:user:${customer.id}`, rule: { limit: 15, windowMs: 15 * 60_000 } },
    { key: `pin:ip:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "set") {
      await setTransactionPin(customer.id, customer.email, b.pin);
      return NextResponse.json({ ok: true, set: true, message: "Transaction PIN set. You will enter it for every payment." }, { headers: H });
    }
    if (b.action === "change") {
      await verifyTransactionPin(customer.id, b.currentPin);
      await replaceTransactionPin(customer.id, customer.email, b.pin);
      notifyPinChanged(customer.email, "changed");
      return NextResponse.json({ ok: true, set: true, message: "Transaction PIN changed." }, { headers: H });
    }
    if (b.action === "reset") {
      if (!(await verifyCustomerPassword(b.password)))
        return NextResponse.json({ error: "Account password is incorrect.", code: "PASSWORD_INCORRECT" }, { status: 401, headers: H });
      await replaceTransactionPin(customer.id, customer.email, b.pin);
      notifyPinChanged(customer.email, "reset");
      return NextResponse.json({ ok: true, set: true, message: "New transaction PIN set." }, { headers: H });
    }
    return NextResponse.json({ error: "Unknown PIN action." }, { status: 400, headers: H });
  } catch (e) {
    if (e instanceof PinError)
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status, headers: H });
    console.error("[pin] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not update your PIN. Please try again." }, { status: 500, headers: H });
  }
}
