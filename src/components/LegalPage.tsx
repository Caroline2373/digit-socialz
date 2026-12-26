import Link from "next/link";
import { TELEGRAM_SUPPORT_DISPLAY, telegramSupportLink } from "@/lib/data";
import { ChatIcon } from "./icons";

/** Shared shell for the legal / trust pages: one H1, last-updated date, dark card body. */
export default function LegalPage({
  eyebrow,
  title,
  intro,
  updated = "20 December 2026",
  supportCta = true,
  children,
}: {
  eyebrow?: string;
  title: string;
  intro: string;
  updated?: string;
  supportCta?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl pb-4 pt-8 sm:pt-12">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1 className={eyebrow ? "mt-2 text-2xl font-extrabold leading-tight tracking-tight text-cream sm:text-[32px]" : "text-2xl font-extrabold leading-tight tracking-tight text-cream sm:text-[32px]"}>
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{intro}</p>
      {updated ? (
        <p className="mt-4 inline-flex items-center rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted">
          Last updated: <time dateTime="2026-12-20">{updated}</time>
        </p>
      ) : null}

      <div className="card mt-8 space-y-8 px-5 py-7 sm:px-8 sm:py-9">
        {children}
      </div>

      {supportCta && (
      <div className="mt-4 flex flex-col items-start gap-4 rounded-2xl border border-line bg-raised px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <p className="text-sm font-extrabold text-cream">
            Still have a question?
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Raise a support ticket with your order ID and we will reply in
            your account and by email. Telegram ({TELEGRAM_SUPPORT_DISPLAY}) is a
            backup.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2.5">
          <Link href="/contact" className="btn-primary px-5 py-3">
            Raise a support ticket
          </Link>
          <a
            href={telegramSupportLink("Hi Digit Socialz! I have a question.")}
            target="_blank"
            rel="noreferrer"
            className="btn-ghost px-5 py-3"
          >
            <ChatIcon className="h-4 w-4" /> Telegram
          </a>
        </div>
      </div>
      )}

      <nav
        aria-label="Legal and company pages"
        className="mt-4 flex flex-wrap gap-x-5 text-sm font-semibold text-muted"
      >
        {[
          ["/about", "About"],
          ["/contact", "Contact"],
          ["/privacy", "Privacy policy"],
          ["/terms", "Terms of service"],
          ["/refund-policy", "Refund & warranty"],
        ].map(([href, label]) => (
          <Link
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center transition-colors duration-150 hover:text-accent"
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function LegalSection({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-cream before:h-4 before:w-1 before:rounded-full before:bg-accent before:content-['']">
        {heading}
      </h2>
      {/* Inline links are accent-coloured, but button links must keep
          their own text colour (e.g. .btn-primary is on-accent on an
          accent background) — exclude every .btn-* variant here. */}
      <div className="mt-2.5 space-y-3 text-sm leading-[1.75] text-muted [&_a:not(.btn-primary,.btn-accent,.btn-secondary,.btn-ghost,.btn-white,.btn-inverse)]:font-semibold [&_a:not(.btn-primary,.btn-accent,.btn-secondary,.btn-ghost,.btn-white,.btn-inverse)]:text-accent [&_a:not(.btn-primary,.btn-accent,.btn-secondary,.btn-ghost,.btn-white,.btn-inverse)]:underline-offset-4 [&_a:not(.btn-primary,.btn-accent,.btn-secondary,.btn-ghost,.btn-white,.btn-inverse):hover]:underline [&_strong]:font-bold [&_strong]:text-cream">
        {children}
      </div>
    </section>
  );
}

export function LegalList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-accent">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
