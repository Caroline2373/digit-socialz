import type { Metadata } from "next";
import SupportTicketClient from "@/components/SupportTicketClient";
import { requireSection } from "@/lib/sections";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your support ticket",
  description: "Follow and reply to your Digit Socialz support ticket.",
  robots: { index: false, follow: false },
};

export default async function SupportTicketPage({
  params,
  searchParams,
}: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  await requireSection("support");
  const { ref } = await params;
  const { token } = await searchParams;
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl py-6">
      <SupportTicketClient ticketRef={ref} token={token ?? ""} />
    </div>
  );
}
