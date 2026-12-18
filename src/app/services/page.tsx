import { requireCustomer } from "@/lib/customer-auth";
import { pageMetadata } from "@/lib/page-metadata";
import { getServicesPayload } from "@/lib/vtu";
import ServicesClient from "@/components/ServicesClient";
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
  const initialData = await getServicesPayload(customer).catch(() => null);
  return <ServicesClient initialData={initialData} />;
}
