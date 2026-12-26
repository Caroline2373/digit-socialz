import { requireCustomer } from "@/lib/customer-auth";
import { requireSection } from "@/lib/sections";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Checkout",
  description:
    "Pay securely with Paystack and get delivery to your email automatically after payment and order page.",
  robots: { index: false, follow: false },
};

/** Sign-in wall: ordering requires an account. */
export default async function CheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireSection("products");
  await requireCustomer("/checkout");
  return <>{children}</>;
}
