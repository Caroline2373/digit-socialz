import { after } from "next/server";
import { requireCustomer } from "@/lib/customer-auth";
import { resolveStalePendingVtu } from "@/lib/vtu";
import { walletOwnerId } from "@/lib/wallet";
import { pageMetadata } from "@/lib/page-metadata";
import { getServicesPayload } from "@/lib/vtu";
import ServicesClient from "@/components/ServicesClient";
import { requireSection } from "@/lib/sections";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "Data & Airtime",
  description:
    "Buy data and airtime from your Digit Socialz wallet.",
  path: "/services",
  index: false,
});
export default async function ServicesPage() {
  await requireSection("vtu");
  const customer = await requireCustomer("/services");
  // Server data passed straight to the client: no mount-then-fetch
  // waterfall or skeleton flash on first paint. The client still
  // re-fetches /api/vtu when polling a pending purchase.
  // Boost lives in its own place (nav / home / account), not here.
  after(() =>
    resolveStalePendingVtu({ ownerId: walletOwnerId(customer) ?? undefined, limit: 3, minAgeMs: 0, rateMs: 15_000 }).catch(() => []),
  );
  const initialData = await getServicesPayload(customer).catch(() => null);
  return <ServicesClient initialData={initialData} />;
}
