import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import LegalPage, { LegalList, LegalSection } from "@/components/LegalPage";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

export const metadata: Metadata = pageMetadata({
  title: "Refund & Warranty Policy",
  description:
    "Every Digit Socialz product includes a replacement warranty. See what is covered, how to claim a free replacement with a support ticket, and when a refund applies.",
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Refund & warranty policy"
      intro="Digital accounts can occasionally stop working — that is exactly what our replacement warranty is for. This page explains what is covered, how to claim, and the limited situations where a refund applies instead."
    >
      <LegalSection heading="Replacement warranty">
        <p>
          Every product includes a replacement warranty for the period shown on
          its product page, starting from the moment your order is delivered.
          If, during that period, your account stops working through no fault of
          yours, we will replace it free of charge. Covered problems include:
        </p>
        <LegalList
          items={[
            "Login details that no longer work, or an account that has been closed or suspended by the provider.",
            "Premium access that has been removed before your plan duration ends.",
            "A delivered profile or activation that you can no longer access, where you followed the delivery instructions.",
          ]}
        />
        <p>
          A replacement gives you working access for the remainder of your plan.
          It does not restart or extend the plan duration, unless we tell you
          otherwise when we issue it.
        </p>
      </LegalSection>

      <LegalSection heading="How to claim">
        <LegalList
          items={[
            <>
              Message our WhatsApp support on{" "}
              <a
                href={whatsappLink(
                  "Hi Digit Socialz! I need a replacement under warranty.",
                )}
                target="_blank"
                rel="noreferrer"
              >
                {WHATSAPP_DISPLAY}
              </a>{" "}
              as soon as you notice the problem, while you are still within the
              warranty period.
            </>,
            "Include your order ID and the email address on your account — you can find the order ID in My purchases, your delivery email or the Track Order page.",
            "Tell us briefly what happened (for example, the error message you see). A screenshot helps, but never send your Digit Socialz password or your card details.",
            "We will check the order and, where the warranty applies, issue a replacement to your email and order page.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="What the warranty does not cover">
        <LegalList
          items={[
            "Problems caused by changing the password, email or security settings on a shared or profile-based account, or by removing other profiles.",
            "Sharing, reselling or publicly posting your delivered login details, or using the account in a way that breaks the underlying service&rsquo;s terms.",
            "Your plan simply expiring, or a product feature being changed or withdrawn by the underlying provider.",
            "Issues with your own device, internet connection, or an email inbox you cannot access because the wrong email was registered.",
            "Loss of content you created or stored inside a third-party service.",
            "Claims made after the warranty period shown on the product page has ended.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="When a refund applies">
        <p>
          Because delivery is instant and account details cannot be
          &ldquo;returned&rdquo; once issued, replacement is our first remedy. A
          refund to your original payment method applies where:
        </p>
        <LegalList
          items={[
            "You paid successfully but we could not deliver your order, and we cannot fulfil it.",
            "Your account stopped working within the warranty period and we have no working replacement available.",
            "You were charged twice for the same order, or paid for an order that was never confirmed.",
            "We delivered a materially different product from the one described on the product page and cannot correct it.",
          ]}
        />
        <p>
          Refunds are not available for change of mind after delivery, for
          accounts that stopped working because of the exclusions above, or
          where the delivered details have been used for the plan duration
          purchased.
        </p>
      </LegalSection>

      <LegalSection heading="How refunds are paid">
        <p>
          Approved refunds are returned through Paystack to the card or bank
          account you paid with. Once we approve a refund, the time it takes to
          appear depends on Paystack and your bank. If you paid by bank
          transfer, we may ask you to confirm the account details for the refund
          through WhatsApp support — we will never ask for your card PIN, full
          card number or bank password.
        </p>
      </LegalSection>

      <LegalSection heading="Paid but not delivered?">
        <p>
          First check the inbox and spam folder of your account email, then
          re-open the order from <Link href="/account/purchases">My purchases</Link> or
          the <Link href="/track">Track Order page</Link> with your order ID and
          email. If payment was confirmed and nothing has arrived, message{" "}
          <a
            href={whatsappLink(
              "Hi Digit Socialz! I paid but have not received my delivery.",
            )}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp support ({WHATSAPP_DISPLAY})
          </a>{" "}
          with your order ID and payment reference, and we will deliver, replace
          or refund as set out above.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
