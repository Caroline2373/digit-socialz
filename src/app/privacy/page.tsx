import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import LegalPage, { LegalList, LegalSection } from "@/components/LegalPage";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "How Digit Socialz collects, uses and protects your account, order and payment information when you buy premium digital accounts with email delivery automatically after payment.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy policy"
      intro="This policy explains what information Digit Socialz collects when you create an account, place an order or contact support, why we need it, and the choices you have. We only collect what is needed to run the store and deliver what you paid for."
    >
      <LegalSection heading="Information we collect">
        <LegalList
          items={[
            <>
              <strong>Account information:</strong> the email address you
              register with and your password. Passwords are stored in hashed
              form by our authentication provider — we never see or store your
              plain-text password.
            </>,
            <>
              <strong>Order information:</strong> the products and plans you
              buy, the order ID, order total, order status and the delivery
              details issued to you, so you can re-open them any time from My
              purchases or the Track Order page.
            </>,
            <>
              <strong>Payment information:</strong> payments are processed by
              Paystack. Your card or bank details go directly to Paystack — we
              never see, receive or store them. We only receive a payment
              reference and confirmation that payment succeeded or failed.
            </>,
            <>
              <strong>Support messages:</strong> support tickets you raise on
              the site, and — if you choose WhatsApp ({WHATSAPP_DISPLAY}) as a
              backup — your phone number and message contents, including any
              order ID you share so we can help you. Support agents see only
              the tickets and masked order details they need; they never see
              your delivered credentials, password or transaction PIN.
            </>,
            <>
              <strong>Technical information:</strong> basic information your
              browser sends when you visit the site, and cookies or similar
              storage used to keep you signed in and to remember the contents of
              your bag. We do not use advertising trackers.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection heading="How we use your information">
        <LegalList
          items={[
            "To create and secure your account, and to keep your purchases and delivered logins available to you.",
            "To process your order, confirm payment with Paystack and deliver your account details to your email address automatically after payment and your order page.",
            "To provide support and honour the replacement warranty — for example, finding your order when you message us with your order ID.",
            "To prevent fraud and abuse, such as payment disputes, repeated failed payments or misuse of delivered accounts.",
            "To send essential service emails, such as order delivery, support-ticket updates, transaction-PIN change alerts and password-reset messages. We do not send marketing email unless you ask us to.",
            "To run your wallet, data/airtime and Boost purchases: we keep the transaction history, the phone number or link you asked us to deliver to, and the provider reference, so we can prove delivery, refund failures and answer support tickets.",
            "If you apply to sell, to review your application and pay you: your store details and bank account details are stored privately, shown in full only to admin, and never shown on your public store.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="Delivery emails">
        <p>
          When your payment is confirmed, your account details are sent to the
          email address on your account and shown on your order page. Delivery
          is by email and order page only — WhatsApp is used for support, never
          as a delivery channel. Please make sure your account email is correct
          and that you can access its inbox, including the spam or promotions
          folder.
        </p>
      </LegalSection>

      <LegalSection heading="Who we share information with">
        <p>
          We do not sell your personal information. We share only the minimum
          necessary with the service providers that make the store work:
        </p>
        <LegalList
          items={[
            <>
              <strong>Paystack</strong> — to process card and bank-transfer
              payments securely.
            </>,
            <>
              <strong>
                Our hosting, database and authentication providers
              </strong>{" "}
              — to store your account and order records securely.
            </>,
            <>
              <strong>Our email delivery provider</strong> — to send your
              delivery and password-reset emails.
            </>,
            <>
              <strong>WhatsApp (Meta) and Telegram</strong> — WhatsApp only for
              messages you choose to send to our support number; Telegram is
              used internally by our admin and support team for alerts and
              ticket handling, with masked customer details.
            </>,
          ]}
        />
        <p>
          We may also disclose information if required by applicable law or a
          lawful request from a competent authority.
        </p>
      </LegalSection>

      <LegalSection heading="How long we keep information">
        <p>
          Account and order records are kept while your account is active, and
          afterwards for as long as needed to handle warranty claims, payment
          disputes and our legal or accounting obligations. Support
          conversations are kept only as long as needed to resolve your issue
          and maintain a record of what was agreed.
        </p>
      </LegalSection>

      <LegalSection heading="Keeping your information safe">
        <p>
          Access to order and delivery records is restricted, delivered
          credentials are only shown to the account or email address that paid
          for them, and the site is served over HTTPS. No system is perfectly
          secure, so please use a strong, unique password for your Digit Socialz
          account and never share your delivered login details publicly.
        </p>
      </LegalSection>

      <LegalSection heading="Your rights">
        <p>
          You may ask us to access, correct or delete the personal
          information we hold about you, or object to how we use it. Raise a
          support ticket from your account (WhatsApp {WHATSAPP_DISPLAY} is a
          backup) quoting the email address on your account so we can verify
          it is you. Deleting your account will also remove your access to past
          deliveries in My purchases, so save anything you still need first.
        </p>
      </LegalSection>

      <LegalSection heading="Changes to this policy">
        <p>
          If we change how we handle personal information, we will update this
          page and the &ldquo;last updated&rdquo; date above. Significant
          changes will be highlighted on the site before they take effect.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
