import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getCurrentCustomer, isDemoAuth, safeNextPath } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create account — Digit Socialz" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNextPath((await searchParams).next);
  const customer = await getCurrentCustomer();
  if (customer) redirect(next);

  return (
    <div className="mx-auto max-w-md py-10 sm:py-14">
      <AuthForm mode="signup" next={next} demo={isDemoAuth()} />
      <p className="mt-4 text-center text-sm text-zinc-500">
        Use the same email you check out with and your past orders will
        appear in your account automatically.
      </p>
    </div>
  );
}
