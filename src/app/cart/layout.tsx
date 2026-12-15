import { requireCustomer } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

/** Sign-in wall: the bag is members-only. */
export default async function CartLayout({ children }: { children: React.ReactNode }) {
  await requireCustomer("/cart");
  return <>{children}</>;
}
