import Link from "next/link";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { ChatIcon } from "./icons";

/** Shared shell for the legal / trust pages: one H1, last-updated date, dark card body. */
export default function LegalPage({
  eyebrow,
  title,
  intro,
  updated = "15 December 2026",
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  updated?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl pt-8 sm:pt-12">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
        {title}
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">{intro}</p>
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-zinc-400">
        Last updated: <time dateTime="2026-12-15">{updated}</time>
      </p>

      <div className="card mt-8 space-y-8 px-5 py-7 sm:px-8 sm:py-9">
        {children}
      </div>

      <div className="card mt-4 flex flex-col items-start gap-4 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <p className="text-sm font-extrabold text-white">
            Still have a question?
          </p>
          <p className="mt-1 text-sm leading-relaxed text-zinc-400">
            Message us on WhatsApp ({WHATSAPP_DISPLAY}) with your order ID and
            we will help.
          </p>
        </div>
        <a
          href={whatsappLink("Hi Digit Socialz! I have a question.")}
          target="_blank"
          rel="noreferrer"
          className="btn-primary shrink-0 px-5 py-3"
        >
          <ChatIcon className="h-4 w-4" /> Chat on WhatsApp
        </a>
      </div>

      <nav
        aria-label="Legal and company pages"
        className="mt-6 flex flex-wrap gap-x-5 gap-y-2 pb-4 text-sm font-semibold text-zinc-400"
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
            className="transition duration-300 hover:text-flame-300"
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
      <h2 className="text-lg font-extrabold tracking-tight text-white">
        {heading}
      </h2>
      <div className="mt-2.5 space-y-3 text-sm leading-relaxed text-zinc-400 [&_a]:font-semibold [&_a]:text-flame-300 [&_a]:underline-offset-4 [&_a:hover]:underline [&_strong]:font-bold [&_strong]:text-zinc-200">
        {children}
      </div>
    </section>
  );
}

export function LegalList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-flame-400">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
