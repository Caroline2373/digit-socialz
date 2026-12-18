import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import LegalPage, { LegalList, LegalSection } from "@/components/LegalPage";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { ChatIcon, PackageIcon } from "@/components/icons";
import SupportContactForm from "@/components/SupportContactForm";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { turnstileConfigured, turnstileSiteKey } from "@/lib/turnstile";

export const metadata: Metadata = pageMetadata({
  title: "Contact & Support",
  description:
    "Raise a Digit Socialz support ticket and get replies in your account and by email, track your order, or find answers about instant delivery, Paystack payment and warranty. WhatsApp is a backup.",
  path: "/contact",
});

export default async function ContactPage() {
  const customer = await getCurrentCustomer().catch(() => null);
  return (
    <LegalPage
      eyebrow="Company"
      title="Contact & support"
      intro="Send a support ticket below — that is the fastest way to reach us, and replies land in your account and your email. Whether you have a question before buying, need a replacement under warranty, or paid and cannot find your delivery, include your order ID and we will help. WhatsApp is a backup."
    >
      <LegalSection heading="Send a support ticket">
        <p>
          Fill this in and our support team will reply in your account under
          My support, and by email. Signed in? Your details are already filled in.
        </p>
        <div className="pt-2">
          <SupportContactForm
            turnstileSiteKey={turnstileConfigured() ? turnstileSiteKey() : ""}
            initialName={customer?.name ?? ""}
            initialEmail={customer?.email ?? ""}
            initialPhone={customer?.phone ?? ""}
          />
        </div>
      </LegalSection>

      <LegalSection heading="WhatsApp support">
        <p>
          Chat with us on WhatsApp at <strong>{WHATSAPP_DISPLAY}</strong>.
          Delivery itself is automatic by email and order page, around the clock
          — support replies come from a person, so please include everything we
          need in your first message:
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
            href={whatsappLink("Hi Digit Socialz! I need support.")}
            target="_blank"
            rel="noreferrer"
            className="btn-primary px-6 py-3.5 text-[15px] text-on-accent"
          >
            <ChatIcon className="h-4 w-4 text-on-accent" /> Chat on WhatsApp —{" "}
            {WHATSAPP_DISPLAY}
          </a>
        </p>
      </LegalSection>

      <LegalSection heading="Track or re-open your order">
        <p>
          Paid already? Your account details are delivered to your account email
          and your order page, and they stay available in{" "}
          <Link href="/account/purchases">My purchases</Link> whenever you sign in. You
          can also re-open a delivery without signing in, using your order ID
          and email:
        </p>
        <p className="pt-1">
          <Link href="/track" className="btn-ghost px-6 py-3.5 text-[15px]">
            <PackageIcon className="h-4 w-4" /> Track your order
          </Link>
        </p>
        <p>
          If the delivery email has not arrived, check your spam or promotions
          folder first — then message us on WhatsApp with your order ID and
          payment reference.
        </p>
      </LegalSection>

      <LegalSection heading="Common questions">
        <p>
          Delivery speed, how payment works, whether you need an account, and
          what happens if an account stops working are all answered in the{" "}
          <Link href="/#faq">frequently asked questions</Link> on our home page.
          For the details, see our{" "}
          <Link href="/refund-policy">refund and warranty policy</Link>,{" "}
          <Link href="/terms">terms of service</Link> and{" "}
          <Link href="/privacy">privacy policy</Link>.
        </p>
      </LegalSection>

      <LegalSection heading="Before you buy">
        <p>
          Not sure which plan fits, or whether a product is a personal
          activation or shared access? Ask us on{" "}
          <a
            href={whatsappLink(
              "Hi Digit Socialz! I have a question before buying.",
            )}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp ({WHATSAPP_DISPLAY})
          </a>{" "}
          before you pay — each product page also states exactly what you
          receive, its duration and its warranty period.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
