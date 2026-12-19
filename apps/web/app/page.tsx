import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { BrandLockup } from "@/components/brand-mark";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { buttonVariants } from "@/components/ui/button";
import { landingCopy, type LandingLang } from "@/lib/landing-copy";

export const metadata: Metadata = {
  title: { absolute: "SchoolOS: run your school from one calm place" },
  description: "Attendance, fees, exams and guardian messages for Bangladeshi schools and madrasas. In pilot.",
};

const section = "mx-auto grid w-full max-w-5xl gap-6 px-4 py-10 sm:py-14";
const h2 = "m-0 text-2xl font-bold tracking-tight text-fg sm:text-3xl";
const card = "grid content-start gap-2 rounded-card border border-line bg-surface p-4 shadow-card";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  const saved = (await cookies()).get("schoolos-locale")?.value;
  const l: LandingLang = lang === "bn" || lang === "en" ? lang : saved === "bn" ? "bn" : "en";
  const t = landingCopy[l];
  // Signed-in visitors get a way into the app. Clerk sends them back here from /sign-in, so a plain "Sign in" button would look broken.
  const { userId } = await auth();
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const pilotHref = contact ? `mailto:${contact}?subject=SchoolOS%20pilot` : userId ? "/admin/dashboard" : "/sign-in";

  return (
    <main className="min-h-dvh bg-bg text-fg" lang={l}>
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-4">
        <BrandLockup />
        <nav aria-label="Language and sign in" className="flex items-center gap-2 text-sm">
          <Link href="/?lang=en" aria-current={l === "en" ? "true" : undefined} className={l === "en" ? "font-bold text-brand" : "text-fg-muted"}>English</Link>
          <span aria-hidden="true" className="text-line-strong">|</span>
          <Link href="/?lang=bn" aria-current={l === "bn" ? "true" : undefined} className={l === "bn" ? "font-bold text-brand" : "text-fg-muted"}>বাংলা</Link>
          <Link href="/roles" className="text-fg-muted">{t.rolesLink}</Link>
          <Link href={userId ? "/admin/dashboard" : "/sign-in"} className={buttonVariants({ variant: userId ? "primary" : "secondary", size: "sm", className: "ms-2" })}>{userId ? t.openApp : t.signIn}</Link>
        </nav>
      </header>

      <section className={`${section} pt-6 sm:pt-12`}>
        <p className="m-0 w-fit rounded-full border border-line bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">{t.badge}</p>
        <h1 className="m-0 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{t.title}</h1>
        <p className="m-0 max-w-2xl text-base leading-relaxed text-fg-muted sm:text-lg">{t.lead}</p>
        <div className="flex flex-wrap gap-3">
          <a href="#how" className={buttonVariants()}>{t.ctaPrimary}</a>
          <a href={pilotHref} className={buttonVariants({ variant: "secondary" })}>{t.ctaSecondary}</a>
        </div>
      </section>

      <section className={section} aria-labelledby="pain">
        <h2 id="pain" className={h2}>{t.painTitle}</h2>
        <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-3">
          {t.pains.map(([title, text]) => (
            <li key={title} className={card}><strong>{title}</strong><span className="text-sm leading-relaxed text-fg-muted">{text}</span></li>
          ))}
        </ul>
      </section>

      <section id="how" className={section} aria-labelledby="how-h">
        <div className="grid gap-1">
          <h2 id="how-h" className={h2}>{t.howTitle}</h2>
          <p className="m-0 text-fg-muted">{t.howLead}</p>
        </div>
        <ol className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
          {t.steps.map(([n, title, text]) => (
            <li key={title} className={`${card} grid-cols-[auto_1fr] items-start gap-x-3`}>
              <span aria-hidden="true" className="row-span-2 grid size-9 place-items-center rounded-full bg-grad font-bold text-white">{n}</span>
              <strong>{title}</strong>
              <span className="text-sm leading-relaxed text-fg-muted">{text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={section} aria-labelledby="flow-h">
        <div className="grid gap-1">
          <h2 id="flow-h" className={h2}>{t.flowTitle}</h2>
          <p className="m-0 text-fg-muted">{t.flowLead}</p>
        </div>
        <ol className="m-0 grid list-none items-center gap-2 p-0 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
          {t.flow.flatMap((label, i) => [
            <li key={label} className="rounded-card border border-line bg-brand-soft p-4 text-center text-sm font-semibold text-brand">{label}</li>,
            ...(i < t.flow.length - 1 ? [<li key={`a${i}`} aria-hidden="true" className="text-center text-xl text-fg-muted"><span className="sm:hidden">↓</span><span className="hidden sm:inline">→</span></li>] : []),
          ])}
        </ol>
        <ul className="m-0 grid list-none gap-3 p-0 xs:grid-cols-2 md:grid-cols-5">
          {t.roles.map(([role, text]) => (
            <li key={role} className={card}><strong className="text-sm">{role}</strong><span className="text-xs leading-relaxed text-fg-muted">{text}</span></li>
          ))}
        </ul>
      </section>

      <section className={section} aria-labelledby="trust-h">
        <h2 id="trust-h" className={h2}>{t.trustTitle}</h2>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {t.trust.map(([title, text]) => (
            <li key={title} className={card}><strong>{title}</strong><span className="text-sm leading-relaxed text-fg-muted">{text}</span></li>
          ))}
        </ul>
      </section>

      <section className={section} aria-labelledby="vision-h">
        <div className="grid gap-1">
          <h2 id="vision-h" className={h2}>{t.visionTitle}</h2>
          <p className="m-0 max-w-2xl text-fg-muted">{t.visionLead}</p>
        </div>
        <ol className="m-0 grid list-none gap-3 p-0 md:grid-cols-3">
          {t.stages.map((s, i) => (
            <li key={s.tag} className={`${card} ${i === 0 ? "border-brand" : ""}`}>
              <span className="text-xs font-bold uppercase tracking-[0.12em] text-brand">{s.tag}</span>
              <strong>{s.title}</strong>
              <span className="text-sm leading-relaxed text-fg-muted">{s.text}</span>
              <span className="mt-1 w-fit rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-fg-muted">{s.state}</span>
            </li>
          ))}
        </ol>
        <p className="m-0 rounded-card border border-line bg-surface-2 p-4 text-sm font-semibold leading-relaxed">{t.visionRule}</p>
      </section>

      <section className={`${section} pb-16`} aria-labelledby="cta-h">
        <div className="grid gap-3 rounded-[20px] bg-grad p-6 text-white shadow-card sm:p-10">
          <h2 id="cta-h" className="m-0 text-2xl font-bold sm:text-3xl">{t.ctaTitle}</h2>
          <p className="m-0 max-w-2xl leading-relaxed">{t.ctaText}</p>
          <a href={pilotHref} className={buttonVariants({ variant: "secondary", className: "w-full sm:w-fit" })}>{t.ctaButton}</a>
        </div>
        <p className="m-0 text-xs text-fg-muted">{t.pilotNote}</p>
      </section>
    </main>
  );
}
