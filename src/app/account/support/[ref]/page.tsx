import { redirect } from "next/navigation";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import MySupportThread from "@/components/MySupportThread";

export const dynamic = "force-dynamic";
export const metadata = { title: "Support ticket", robots: { index: false, follow: false } };

export default async function MySupportTicketPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const customer = await getCurrentCustomer();
  if (!customer) {
    if (await hasRefreshCookie()) redirect(`/api/auth/refresh?next=/account/support/${ref}`);
    redirect(`/login?next=/account/support/${ref}&reason=signin`);
  }
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-16 pt-4 sm:pt-6 md:pb-6">
      <MySupportThread ticketRef={ref.toUpperCase()} />
    </div>
  );
}
