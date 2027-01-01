import Link from "next/link";
import { cookies } from "next/headers";
import { BrandLockup } from "@/components/brand-mark";
import { SiteFooter } from "@/components/site-footer";
import { buttonVariants } from "@/components/ui/button";
import { legalCopy, legalUi, type LegalKey, type LegalLang } from "@/lib/legal-copy";

/** Language for public pages: ?lang= wins, then the saved locale cookie, else English (Arabic falls back to English here). */
export async function publicLang(lang?: string): Promise<LegalLang> {
  const saved = (await cookies()).get("schoolos-locale")?.value;
  return lang === "bn" || lang === "en" ? lang : saved === "bn" ? "bn" : "en";
}

export async function LegalPage({ kind, searchParams }: { kind: LegalKey; searchParams: Promise<{ lang?: string }> }) {
  const l = await publicLang((await searchParams).lang);
  const doc = legalCopy[l][kind];
  const ui = legalUi[l];
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <main className="min-h-dvh bg-bg text-fg" lang={l}>
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-4">
        <BrandLockup />
        <Link href={`/?lang=${l}`} className="text-sm text-fg-muted">{ui.back}</Link>
      </header>
      <article className="mx-auto grid w-full max-w-3xl gap-4 px-4 pb-12 pt-4">
        <h1 className="m-0 text-3xl font-bold tracking-tight">{doc.title}</h1>
        <p className="m-0 text-fg-muted">{doc.intro}</p>
        {kind === "pilot" ? null : <p className="m-0 rounded-card border border-line bg-surface-2 p-3 text-sm font-semibold">{ui.draft}</p>}
        {doc.sections.map(([h, p]) => (
          <section key={h} className="grid gap-1">
            <h2 className="m-0 text-lg font-semibold">{h}</h2>
            <p className="m-0 leading-relaxed text-fg-muted">{p}</p>
          </section>
        ))}
        {kind === "pilot" || kind === "data-protection" ? (
          contact ? <a href={`mailto:${contact}?subject=SchoolOS%20${kind}`} className={buttonVariants({ className: "w-full sm:w-fit" })}>{ui.contact}</a> : <p className="m-0 text-sm text-fg-muted">{ui.noContact}</p>
        ) : null}
      </article>
      <SiteFooter lang={l} />
    </main>
  );
}
