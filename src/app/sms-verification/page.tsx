import { pageMetadata } from "@/lib/page-metadata";
import SmsClient from "@/components/SmsClient";
import { requireSection } from "@/lib/sections";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "SMS verification",
  description: "Get an SMS verification number and code on Digit Socialz.",
  path: "/sms-verification",
  index: false,
});
export default async function SmsPage() {
  await requireSection("sms");
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="page-title">SMS verification</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Pick a country and service, get a number, receive your code here. No code before expiry means a full wallet refund.
      </p>
      <SmsClient />
    </main>
  );
}
