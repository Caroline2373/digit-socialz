import { requireCustomer } from "@/lib/customer-auth";
import { requireSection } from "@/lib/sections";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "My Bag",
  description:
    "Review the premium accounts in your Digit Socialz bag before secure Paystack checkout.",
  robots: { index: false, follow: false },
};

/** Sign-in wall: the bag is members-only. */
export default async function CartLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireSection("products");
  await requireCustomer("/cart");
  return <>{children}</>;
}
