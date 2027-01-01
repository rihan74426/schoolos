import Link from "next/link";
import { legalUi, type LegalKey, type LegalLang } from "@/lib/legal-copy";

const KEYS: LegalKey[] = ["privacy", "terms", "data-protection", "pilot"];

/** Trust links for the public pages: contact, privacy, terms, data protection, pilot. */
export function SiteFooter({ lang }: { lang: LegalLang }) {
  const ui = legalUi[lang];
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <footer className="mx-auto w-full max-w-5xl border-t border-line px-4 py-6 text-sm text-fg-muted">
      <nav aria-label={ui.footerNote} className="flex flex-wrap gap-x-4 gap-y-2">
        {KEYS.map((k) => <Link key={k} href={`/${k}?lang=${lang}`}>{ui.footer[k]}</Link>)}
        {contact ? <a href={`mailto:${contact}`}>{ui.footerContact}</a> : null}
      </nav>
      <p className="m-0 mt-2 text-xs">{ui.footerNote}</p>
    </footer>
  );
}
