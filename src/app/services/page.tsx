import { requireCustomer } from "@/lib/customer-auth";
import ServicesClient from "@/components/ServicesClient";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Data & Airtime",
  description: "Buy data and airtime from your Digit Socialz wallet, delivered in seconds.",
  robots: { index: false, follow: true },
};
export default async function ServicesPage() {
  await requireCustomer("/services");
  return <ServicesClient />;
}
