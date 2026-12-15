import { redirect } from "next/navigation";
import WalletClient from "@/components/WalletClient";
import {
  getCurrentCustomer,
  hasRefreshCookie,
  safeNextPath,
} from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My Wallet",
  description:
    "Add money to your Digit Socialz wallet and pay for orders from your balance at checkout.",
  robots: { index: false, follow: false },
};

/**
 * /account/wallet — sign-in required (same gate as /account).
 * Paystack returns here with ?reference=wdep_… after a deposit;
 * WalletClient verifies it and shows the confirmation. An optional
 * ?return=/checkout (from the checkout top-up link) offers a way
 * back; the cart survives in localStorage either way.
 */
export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{
    reference?: string;
    deposit?: string;
    return?: string;
  }>;
}) {
  const params = await searchParams;
  const reference =
    typeof params.reference === "string" &&
    /^wdep_[A-Za-z0-9_-]+$/.test(params.reference)
      ? params.reference
      : undefined;
  const returnTo = params.return
    ? safeNextPath(params.return, "/account/wallet")
    : undefined;

  const customer = await getCurrentCustomer();
  if (!customer) {
    const next = `/account/wallet${reference ? `?reference=${encodeURIComponent(reference)}` : ""}`;
    if (await hasRefreshCookie())
      redirect(`/api/auth/refresh?next=${encodeURIComponent(next)}`);
    redirect(`/login?next=${encodeURIComponent(next)}&reason=signin`);
  }

  return (
    <div className="mx-auto max-w-3xl pb-16 pt-6 sm:pt-8 md:pb-6">
      <WalletClient
        email={customer.email}
        initialReference={reference}
        depositSuccess={params.deposit === "success"}
        returnTo={returnTo}
      />
    </div>
  );
}
