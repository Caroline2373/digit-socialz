/**
 * Demo/mock fail-closed guard (Phase 2 money safety).
 *
 * Demo behaviour exists so local development works with zero setup:
 * in-memory store/auth/wallet, demo Paystack auto-approve, mock VTU
 * and Telegram providers. None of that may ever run on the public
 * production site just because an env var went missing or a mock
 * flag was left on — that would mean fake stock, free delivery or
 * simulated purchases with real customers.
 *
 * Rule: in production, demo/mock is OFF unless ALLOW_DEMO_MODE=true
 * is set explicitly (a deliberate, temporary choice). Enforcement:
 *  - src/middleware.ts returns 503 for the whole site (except
 *    /api/health) when Supabase is unconfigured in production, and
 *    503 for payment/VTU endpoints when their provider is missing
 *    or a mock flag is on.
 *  - isDemoPayments()/vtuMockMode()/telegram mock checks consult
 *    allowDemoMode() so the libraries themselves never simulate.
 *  - /api/health reports the flags so a misconfiguration is visible
 *    in one request instead of discovered by a customer.
 */
export const allowDemoMode = (): boolean =>
  process.env.NODE_ENV !== "production" ||
  process.env.ALLOW_DEMO_MODE === "true";

/** True when demo/mock must fail closed (production, not opted in). */
export const demoModeBlocked = (): boolean => !allowDemoMode();

export const DEMO_BLOCKED_MSG =
  "This service is not configured yet. Please try again later or contact support on WhatsApp.";
