/**
 * Customer-safe messages. Raw provider text/codes (ORDER_REFUNDED,
 * "Invalid MSISDN Profile", balance errors, ...) must NEVER reach
 * customers — they read unprofessional and leak internals. Every
 * provider outcome is mapped here to one short professional line.
 * Raw text still goes to admin/support alerts and server logs.
 * Pure module (no imports) so client components can use the
 * network-prefix check too.
 */

export const NETWORK_LABELS: Record<string, string> = {
  mtn: "MTN", airtel: "Airtel", glo: "Glo", "9mobile": "9mobile",
};

/* Number prefixes by network. Ported numbers exist, so this is
   only used to block a clear mismatch (prefix belongs to a
   different known network than the one selected); an unknown
   prefix is allowed through and the provider decides. */
const NETWORK_PREFIXES: Record<string, string[]> = {
  mtn: ["0703", "0704", "0706", "0803", "0806", "0810", "0813", "0814", "0816", "0903", "0906", "0913", "0916", "07025", "07026"],
  airtel: ["0701", "0708", "0802", "0808", "0812", "0901", "0902", "0904", "0907", "0911", "0912"],
  glo: ["0705", "0805", "0807", "0811", "0815", "0905", "0915"],
  "9mobile": ["0809", "0817", "0818", "0908", "0909"],
};

/** Network a phone number's prefix belongs to, or null if unknown. */
export function detectPhoneNetwork(phone: string): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  const local = digits.startsWith("234") && digits.length === 13 ? `0${digits.slice(3)}` : digits;
  for (const [network, prefixes] of Object.entries(NETWORK_PREFIXES))
    if (prefixes.some((p) => local.startsWith(p))) return network;
  return null;
}

/**
 * Clear mismatch message when the number clearly belongs to a
 * different network than selected, else null. Used before any
 * debit (client for instant feedback, server as the authority).
 */
export function networkMismatchMessage(selected: string, phone: string): string | null {
  const detected = detectPhoneNetwork(phone);
  if (!detected || detected === selected) return null;
  const detectedLabel = NETWORK_LABELS[detected] ?? detected;
  const selectedLabel = NETWORK_LABELS[selected] ?? selected;
  return `That number looks like an ${detectedLabel} number, but you chose ${selectedLabel}. Check the number or network — nothing was charged.`;
}

export type ProviderFailureKind =
  | "float" | "wrong-network" | "invalid-recipient" | "unavailable" | "generic";

const FLOAT_RE = /insufficient|not enough|low balance|balance is (too )?low|wallet balance|top ?up|fund(s|ing)? (your|the|is)|out of (stock|funds)|no funds/i;
const WRONG_NETWORK_RE = /msisdn|wrong network|network mismatch|not (on|an?|a valid) (mtn|airtel|glo|9mobile|etisalat)? ?(number|line|network|subscriber)|invalid (mobile )?network|different network/i;
const INVALID_RECIPIENT_RE = /invalid (phone|number|recipient|meter|smart ?card|iuc|account|profile|link|url|username)|number (is )?invalid|recipient (is )?invalid/i;
const UNAVAILABLE_RE = /unavailable|maintenance|temporarily|service (is )?down|try again later|busy/i;

/** Classify a raw provider error without showing it to customers. */
export function classifyProviderFailure(raw: string | null | undefined): ProviderFailureKind {
  const text = String(raw ?? "");
  if (FLOAT_RE.test(text)) return "float";
  if (WRONG_NETWORK_RE.test(text)) return "wrong-network";
  if (INVALID_RECIPIENT_RE.test(text)) return "invalid-recipient";
  if (UNAVAILABLE_RE.test(text)) return "unavailable";
  return "generic";
}

/** Short professional customer line for a refunded/failed order. */
export function customerFailureMessage(kind: ProviderFailureKind): string {
  switch (kind) {
    case "float":
    case "unavailable":
      return "Network busy, please try again shortly. Your wallet has been refunded.";
    case "wrong-network":
      return "That number does not match the selected network. Check the number and try again. Your wallet has been refunded.";
    case "invalid-recipient":
      return "That number could not be verified. Check it and try again. Your wallet has been refunded.";
    default:
      return "This order could not be completed. Your wallet has been refunded.";
  }
}

export const CUSTOMER_PENDING_MESSAGE =
  "Confirming your order. Please do not buy again yet — if it did not go through, your wallet is refunded automatically.";
export const CUSTOMER_SUCCESS_MESSAGE = "Delivered successfully.";

/* Anything that looks like raw provider output: codes, "Provider:"
   prefixes, MSISDN jargon, or a long technical sentence. */
const RAW_RE = /provider|order_[a-z]+|msisdn|request_?id|wallet_before|http \d{3}|\(\d{3}\)|insufficient|balance|not enough funds|invalid dataplan|route not found|not connected|duplicate reference|unrecognised|not found at|declined|failed \(|processing at|demo/i;

/**
 * Clean a stored message for customer display. Legacy rows saved
 * raw provider text; map those (and anything raw-looking) to the
 * short professional line for the order's status. Already-clean
 * short messages pass through.
 */
export function cleanCustomerMessage(
  status: string, message: string | null | undefined, variant: "vtu" | "boost" = "vtu"
): string | null {
  const text = String(message ?? "").trim();
  if (status === "successful" || status === "completed")
    return text && !RAW_RE.test(text) && text.length <= 80 ? text : CUSTOMER_SUCCESS_MESSAGE;
  if (status === "pending" || status === "pending_review")
    return CUSTOMER_PENDING_MESSAGE;
  if (status === "cancelling")
    return text && !RAW_RE.test(text) && text.length <= 160 ? text : "Cancel requested — refunding any undelivered part.";
  if (status === "processing")
    return text && !RAW_RE.test(text) && text.length <= 80 ? text : "In progress.";
  if (status === "refunded" || status === "failed" || status === "cancelled" || status === "partial") {
    if (text && !RAW_RE.test(text) && text.length <= 160) return text;
    const kind = classifyProviderFailure(text);
    if (variant === "boost" && (kind === "float" || kind === "unavailable"))
      return "Service busy. Please try again shortly. Refunded to wallet.";
    if (variant === "boost" && (kind === "invalid-recipient" || kind === "wrong-network"))
      return "That link could not be verified. Check it and try again. Refunded to wallet.";
    return customerFailureMessage(kind);
  }
  return text && !RAW_RE.test(text) ? text : null;
}

/** Mask an email for admin/support alerts: d***e@example.com. */
export function maskEmail(email: string | null | undefined): string {
  const [name, domain] = String(email ?? "").split("@");
  if (!name || !domain) return "customer";
  const shown = name.length <= 2 ? name[0] : `${name[0]}***${name[name.length - 1]}`;
  return `${shown}@${domain}`;
}
