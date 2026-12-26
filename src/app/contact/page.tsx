import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import LegalPage, { LegalList, LegalSection } from "@/components/LegalPage";
import { TELEGRAM_SUPPORT_DISPLAY, telegramSupportLink } from "@/lib/data";
import { ChatIcon, PackageIcon } from "@/components/icons";
import SupportContactForm from "@/components/SupportContactForm";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { turnstileConfigured, turnstileSiteKey } from "@/lib/turnstile";
import { requireSection } from "@/lib/sections";

export const metadata: Metadata = pageMetadata({
  title: "Contact & Support",
  description:
    "Raise a Digit Socialz support ticket. Replies come in your account and by email. Telegram chat is also available.",
  path: "/contact",
});

export default async function ContactPage() {
  await requireSection("support");
  const customer = await getCurrentCustomer().catch(() => null);
  return (
    <LegalPage
      title="Contact & support"
      updated=""
      supportCta={false}
      intro="Raise a ticket below and replies will come in your account and by email. Include your order ID if you have one. Telegram chat is also available."
    >
      <LegalSection heading="Send a support ticket">
        <div className="pt-2">
          <SupportContactForm
            turnstileSiteKey={turnstileConfigured() ? turnstileSiteKey() : ""}
            initialName={customer?.name ?? ""}
            initialEmail={customer?.email ?? ""}
            initialPhone={customer?.phone ?? ""}
          />
        </div>
      </LegalSection>

      <LegalSection heading="Telegram support">
        <p>
          Telegram: <strong>{TELEGRAM_SUPPORT_DISPLAY}</strong>. Include in your
          first message:
        </p>
        <LegalList
          items={[
            "Your order ID (found in My purchases, your delivery email or the Track Order page).",
            "The email address on your Digit Socialz account.",
            "A short description of the problem — for a stopped account, the error message you see.",
          ]}
        />
        <p>
          Never send us your Digit Socialz password, card PIN or full card
          details. We will never ask for them.
        </p>
        <p className="pt-1">
          <a
            href={telegramSupportLink("Hi Digit Socialz! I need support.")}
            target="_blank"
            rel="noreferrer"
            className="btn-primary px-6 py-3.5 text-sm text-on-accent"
          >
            <ChatIcon className="h-4 w-4 text-on-accent" /> Chat on Telegram —{" "}
            {TELEGRAM_SUPPORT_DISPLAY}
          </a>
        </p>
      </LegalSection>

      <LegalSection heading="Track or re-open your order">
        <p>
          Deliveries stay in <Link href="/account/purchases">My purchases</Link>,
          or re-open one with your order ID and email:
        </p>
        <p className="pt-1">
          <Link href="/track" className="btn-ghost px-6 py-3.5 text-sm">
            <PackageIcon className="h-4 w-4" /> Track your order
          </Link>
        </p>
        <p>Check spam or promotions if the delivery email is missing.</p>
      </LegalSection>

      <LegalSection heading="Common questions">
        <p>
          Common answers are in the{" "}
          <Link href="/#faq">frequently asked questions</Link> on our home page.
          For the details, see our{" "}
          <Link href="/refund-policy">refund and warranty policy</Link>,{" "}
          <Link href="/terms">terms of service</Link> and{" "}
          <Link href="/privacy">privacy policy</Link>.
        </p>
      </LegalSection>

    </LegalPage>
  );
}
