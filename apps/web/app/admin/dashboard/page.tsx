import { buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { STAFF_PROFILE_ROLES, can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { KpiCard } from "@/components/admin/kpi-card";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { quickActions, splitKpis } from "@/lib/home";
import { getKpis } from "@/server/dashboard";
import { resolveActiveMembership } from "@/server/auth";
import { getSetupProgress } from "@/server/setup";
import { getStaffProfile } from "@/server/staff";

export const dynamic = "force-dynamic";

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(new Date())) % 24;
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function DashboardPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  // Invited staff finish their profile before using the dashboard.
  if (STAFF_PROFILE_ROLES.includes(actor.role) && !(await getStaffProfile(actor.institutionId, actor.membershipId))) {
    redirect("/admin/welcome");
  }
  const progress = await getSetupProgress(actor.institutionId);
  const kpis = await getKpis(actor);
  const { attention, calm } = splitKpis(kpis);
  const actions = quickActions((permission) => can(actor.role, permission));
  const setupDone = !progress.next;

  return (
    <>
      <PageHeading title={greeting()} description="Your school at a glance." />
      {attention.length ? (
        <section aria-labelledby="attention-h" className="mb-6">
          <h2 id="attention-h" className="m-0 mb-3 text-lg font-semibold text-fg">Needs attention</h2>
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-3">
            {attention.map((k) => <KpiCard key={k.key} kpi={k} />)}
          </div>
        </section>
      ) : kpis.length ? (
        <p className="m-0 mb-6 rounded-card border border-line bg-surface p-4 text-sm text-fg shadow-card">Nothing needs attention right now.</p>
      ) : null}
      {actions.length ? (
        <section aria-labelledby="actions-h" className="mb-6">
          <h2 id="actions-h" className="m-0 mb-3 text-lg font-semibold text-fg">Do next</h2>
          <ul className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 xs:grid-cols-2 lg:grid-cols-4">
            {actions.map((a, i) => (
              <li key={a.href}>
                <Link href={a.href} className={buttonVariants({ variant: i === 0 ? "primary" : "secondary", className: "w-full justify-center" })}>{a.label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {progress.next ? (
        <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-card border border-line border-s-4 border-s-brand bg-surface p-4 shadow-card sm:p-5">
          <div className="min-w-0">
            <p className="m-0 mb-1 text-xs font-bold uppercase tracking-[0.12em] text-fg-muted">Getting started</p>
            <h2 className="m-0 mb-1 text-base font-semibold text-fg">Set up your institution</h2>
            <p className="m-0 text-sm text-fg-muted">Next: {progress.next.title.toLowerCase()}.</p>
          </div>
          <Link className={buttonVariants({ className: "w-full sm:w-auto" })} href={progress.next.href}>Continue setup</Link>
          <Link className="text-sm font-semibold text-brand" href="/admin/setup">See all steps</Link>
        </section>
      ) : null}
      {!setupDone ? (
        <details className="mb-6 rounded-card border border-line bg-surface p-4 shadow-card">
          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold text-fg">
            <span>Setup checklist</span>
            <Badge>{progress.completed} of {progress.total} complete</Badge>
          </summary>
          <div className="my-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={progress.completed} aria-valuemin={0} aria-valuemax={progress.total} aria-label="Setup progress">
            <div className="h-full rounded-full bg-grad transition-[width] duration-300 ease-brand" style={{ width: `${progress.total ? Math.round((progress.completed / progress.total) * 100) : 0}%` }} />
          </div>
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {progress.steps.map((step, index) => (
              <li key={step.key}>
                <Link href={step.href} className="flex min-h-14 items-center gap-3.5 rounded-card border border-line bg-surface p-3.5 transition duration-200 ease-brand hover:border-brand">
                  <span aria-hidden="true" className={step.done ? "grid size-8 flex-none place-items-center rounded-full bg-ok text-sm font-bold text-white" : "grid size-8 flex-none place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand"}>{step.done ? "✓" : index + 1}</span>
                  <span className="grid min-w-0 gap-0.5">
                    <strong className="text-sm text-fg">{step.title}</strong>
                    <small className="text-xs leading-normal text-fg-muted">{step.description}</small>
                  </span>
                  <span aria-hidden="true" className="ms-auto text-fg-muted rtl:-scale-x-100">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {calm.length ? (
        <section aria-label="Everything else" className="mb-6">
          <h2 className="m-0 mb-3 text-lg font-semibold text-fg">Running smoothly</h2>
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4">
            {calm.map((k) => <KpiCard key={k.key} kpi={k} />)}
          </div>
        </section>
      ) : null}
    </>
  );
}
