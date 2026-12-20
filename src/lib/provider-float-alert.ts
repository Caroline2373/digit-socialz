import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { listTelegramLinkedAgents } from "./support";
import { sendTelegramMessage } from "./telegram";
import { maskEmail } from "./customer-messages";

/**
 * Provider float ran out mid-purchase: alert admin bot AND every
 * linked support agent instantly so the provider can be funded
 * straight away. Customer only ever sees "Network busy, please
 * try again shortly" — never that float is empty.
 * Fail-open: alerting never blocks or breaks a transaction.
 * Repeat alerts for the same provider are throttled for 10
 * minutes (per server instance) so a queue of customers hitting
 * an empty float does not flood the team; the first is instant.
 */
const g = globalThis as any;
const lastAlertAt: Map<string, number> = (g.__floatAlertAt ??= new Map());
export const FLOAT_ALERT_THROTTLE_MS = 10 * 60_000;

export interface FloatAlertInput {
  /** e.g. "MTN data 1GB · 30 days" / "TikTok Likes ×35" */
  service: string;
  /** e.g. "Vtyield" / "ClubKonnect" / "reallysimplesocial.com (Boost)" */
  provider: string;
  /** Provider cost needed to fulfil, in kobo. */
  amountNeededKobo: number;
  customerEmail?: string | null;
  /** Masked recipient, e.g. "••••3417" — never the full number. */
  recipientMasked?: string | null;
  reference?: string | null;
  /** Raw provider reason — admin/support eyes only. */
  rawReason?: string | null;
}

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
const watNow = () =>
  new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos", hour12: false }) + " WAT";

export async function alertProviderFloatLow(input: FloatAlertInput): Promise<void> {
  try {
    const key = input.provider.toLowerCase();
    const now = Date.now();
    if (now - (lastAlertAt.get(key) ?? 0) < FLOAT_ALERT_THROTTLE_MS) return;
    lastAlertAt.set(key, now);
    const lines = [
      `Service: ${input.service}`,
      `Provider: ${input.provider}`,
      `Amount needed: ${naira(input.amountNeededKobo)}`,
      `Customer: ${maskEmail(input.customerEmail)}${input.recipientMasked ? ` → ${input.recipientMasked}` : ""}`,
      `Time: ${watNow()}`,
      ...(input.reference ? [`Ref: ${input.reference}`] : []),
      ...(input.rawReason ? [`Provider said: ${String(input.rawReason).slice(0, 200)}`] : []),
      "Please fund the provider now. Customer was not charged (or was refunded) and was told to try again shortly.",
    ];
    const title = "🚨 Provider float low — fund now";
    const [agents] = await Promise.all([
      listTelegramLinkedAgents().catch(() => []),
      notifyAdminTelegramAlert({ title, lines }),
    ]);
    const text = ["🟠 Digit Socialz Support", title, "────────────", ...lines].join("\n");
    await Promise.all(
      agents
        .filter((a) => a.active && a.telegramChatId)
        .map((a) => sendTelegramMessage({ chatId: a.telegramChatId!, text }).catch(() => ({ ok: false })))
    );
  } catch { /* alerts never break the underlying flow */ }
}
