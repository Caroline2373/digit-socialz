import { requireCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

/** Sign-in wall: ordering requires an account. */
export default async function CheckoutLayout({ children }: { children: React.ReactNode }) {
  await requireCustomer("/checkout");
  return <>{children}</>;
}
