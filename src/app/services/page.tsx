import { after } from "next/server";
import { requireCustomer } from "@/lib/customer-auth";
import { resolveStalePendingVtu } from "@/lib/vtu";
import { walletOwnerId } from "@/lib/wallet";
import { pageMetadata } from "@/lib/page-metadata";
import { getServicesPayload } from "@/lib/vtu";
import ServicesClient from "@/components/ServicesClient";
import Link from "next/link";
import { smmStatus } from "@/lib/smm";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "Data & Airtime",
  description:
    "Buy data and airtime from your Digit Socialz wallet, delivered in seconds.",
  path: "/services",
  index: false,
});
export default async function ServicesPage() {
  const customer = await requireCustomer("/services");
  // Server data passed straight to the client: no mount-then-fetch
  // waterfall or skeleton flash on first paint. The client still
  // re-fetches /api/vtu when polling a pending purchase.
  after(() =>
    resolveStalePendingVtu({ ownerId: walletOwnerId(customer) ?? undefined, limit: 3, minAgeMs: 0, rateMs: 15_000 }).catch(() => []),
  );
  const [initialData, boostEnabled] = await Promise.all([
    getServicesPayload(customer).catch(() => null),
    smmStatus().then((s) => s.enabled).catch(() => false),
  ]);
  return (
    <>
      {boostEnabled && (
        <section aria-label="Boost" className="mx-auto mt-6 max-w-3xl rounded-[20px] border border-accent/40 bg-surface p-5 sm:p-6">
          <p className="section-label">Boost</p>
          <h2 className="mt-1.5 font-display text-xl font-bold tracking-tight text-cream">Followers, likes &amp; views</h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted">Boost your social accounts from your wallet — Instagram, TikTok, YouTube, X, Facebook and Telegram. Public link only, never your password.</p>
          <Link href="/boost" className="btn-primary mt-4 inline-flex min-h-12 px-6">Open Boost</Link>
        </section>
      )}
      <ServicesClient initialData={initialData} />
    </>
  );
}
