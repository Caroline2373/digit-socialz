import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getCurrentCustomer, isDemoAuth, safeNextPath } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Register" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNextPath((await searchParams).next);
  const customer = await getCurrentCustomer();
  if (customer) redirect(next);

  return <AuthForm mode="signup" next={next} demo={isDemoAuth()} />;
}
