import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { KpiCard } from "@/components/admin/kpi-card";
import { Badge } from "@/components/ui/badge";
import { splitKpis } from "@/lib/home";
import type { Kpi } from "@/lib/kpis";
import type { T } from "@/lib/t";

export type SetupView = { completed: number; total: number; next: { key: string; href: string } | null; steps: Array<{ key: string; href: string; done: boolean }> };

/**
 * The body of the home page. The real dashboard feeds it real numbers; the role preview feeds it sample numbers and wraps it
 * in an inert box. One component, so the preview always looks like the real thing.
 */
export function DashboardView({ t, kpis, actions, progress }: { t: T; kpis: Kpi[]; actions: Array<{ href: string; label: string }>; progress: SetupView | null }) {
  const { attention, calm } = splitKpis(kpis);
  const setupDone = !progress?.next;
  // A new school sees what to build first; once half the steps are done the daily numbers come first.
  const setupFirst = !!progress?.next && progress.completed * 2 < progress.total;
  const setupCard = progress?.next ? (
        <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-card border border-line border-s-4 border-s-brand bg-surface p-4 shadow-card sm:p-5">
          <div className="min-w-0">
            <p className="m-0 mb-1 text-xs font-bold text-fg-muted">{t("gettingStarted")}</p>
            <h2 className="m-0 mb-1 text-base font-semibold text-fg">{t("setupInstitution")}</h2>
            <p className="m-0 text-sm text-fg-muted">{t("setupNext", { step: t(`setup_${progress?.next.key}_title`) })}</p>
          </div>
          <Link className={buttonVariants({ className: "w-full sm:w-auto" })} href={progress?.next.href}>{t("continueSetup")}</Link>
          <Link className="text-sm font-semibold text-brand" href="/admin/setup">{t("seeAllSteps")}</Link>
        </section>
  ) : null;
  return (
    <>
      {setupFirst ? setupCard : null}
      {attention.length ? (
        <section aria-labelledby="attention-h" className="mb-6">
          <h2 id="attention-h" className="m-0 mb-3 text-lg font-semibold text-fg">{t("needsAttention")}</h2>
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-3">
            {attention.map((k) => <KpiCard key={k.key} kpi={k} />)}
          </div>
        </section>
      ) : kpis.length ? (
        <p className="m-0 mb-6 rounded-card border border-line bg-surface p-4 text-sm text-fg shadow-card">{t("allClear")}</p>
      ) : null}
      {actions.length ? (
        <section aria-labelledby="actions-h" className="mb-6">
          <h2 id="actions-h" className="m-0 mb-3 text-lg font-semibold text-fg">{t("doNext")}</h2>
          <ul className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 xs:grid-cols-2 lg:grid-cols-4">
            {actions.map((a, i) => (
              <li key={a.href}>
                <Link href={a.href} className={buttonVariants({ variant: i === 0 ? "primary" : "secondary", className: "w-full justify-center" })}>{a.label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!setupFirst ? setupCard : null}
      {!setupDone ? (
        <details className="mb-6 rounded-card border border-line bg-surface p-4 shadow-card">
          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold text-fg">
            <span>{t("setupChecklist")}</span>
            <Badge>{t("setupCount", { done: progress!.completed, total: progress!.total })}</Badge>
          </summary>
          <div className="my-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={progress!.completed} aria-valuemin={0} aria-valuemax={progress!.total} aria-label={t("setupProgressLabel")}>
            <div className="h-full rounded-full bg-grad transition-[width] duration-300 ease-brand" style={{ width: `${progress!.total ? Math.round((progress!.completed / progress!.total) * 100) : 0}%` }} />
          </div>
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {progress!.steps.map((step, index) => (
              <li key={step.key}>
                <Link href={step.href} className="flex min-h-14 items-center gap-3.5 rounded-card border border-line bg-surface p-3.5 transition duration-200 ease-brand hover:border-brand">
                  <span aria-hidden="true" className={step.done ? "grid size-8 flex-none place-items-center rounded-full bg-ok text-sm font-bold text-white" : "grid size-8 flex-none place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand"}>{step.done ? "✓" : index + 1}</span>
                  <span className="grid min-w-0 gap-0.5">
                    <strong className="text-sm text-fg">{t(`setup_${step.key}_title`)}</strong>
                    <small className="text-xs leading-normal text-fg-muted">{t(`setup_${step.key}_desc`)}</small>
                  </span>
                  <span aria-hidden="true" className="ms-auto text-fg-muted rtl:-scale-x-100">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {calm.length ? (
        <section aria-label={t("runningSmooth")} className="mb-6">
          <h2 className="m-0 mb-3 text-lg font-semibold text-fg">{t("runningSmooth")}</h2>
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4">
            {calm.map((k) => <KpiCard key={k.key} kpi={k} />)}
          </div>
        </section>
      ) : null}
    </>
  );
}
