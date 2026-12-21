import Link from "next/link";
import { cookies } from "next/headers";
import { TASK_FILTERS, can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { locales } from "@schoolos/i18n";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { TaskCard } from "@/components/admin/task-card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { subNav, subNavLink } from "@/lib/form-classes";
import { makeT } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";
import { requirePermission } from "@/server/auth";
import { availabilityTone, availabilityText } from "@/lib/availability";
import { getMyAvailability, listStaff, listTasks, myTasks } from "@/server/tasks";
import { availabilityAction, createTaskAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const actor = await requirePermission("tasks:work");
  await connectDb();
  const store = await cookies();
  const t = makeT(locales[pickLocale((n) => store.get(n)?.value)] as Record<string, string>);
  const manage = can(actor.role, "tasks:manage");
  const me = String(actor.membershipId);
  const { f } = await searchParams;
  const filter = (TASK_FILTERS as readonly string[]).includes(f ?? "") ? (f as string) : "all";
  const [staff, all, mine, myAvail] = await Promise.all([listStaff(actor), manage ? listTasks(actor, filter) : Promise.resolve([]), myTasks(actor), getMyAvailability(actor)]);

  return (
    <>
      <PageHeading title={t("tasks")} description={t("tasksSub")} />
      <details className="mb-6 rounded-card border border-line bg-surface p-4 shadow-card">
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-semibold text-fg">
          <span>{t("taskAvailMine")}</span>
          <Badge tone={availabilityTone(myAvail)}>{availabilityText(myAvail, t)}</Badge>
        </summary>
        <p className="mb-3 mt-2 text-xs text-fg-muted">{t("taskAvailHelp")}</p>
        <ActionForm action={availabilityAction} submitLabel={t("taskAvailSave")}>
          <div className="grid gap-3 md:grid-cols-3">
            <label>{t("taskAvailState")}
              <Select name="state" defaultValue={myAvail.state === "NOT_SET" ? "AVAILABLE" : myAvail.state}>
                {["AVAILABLE", "LIMITED", "AWAY"].map((x) => <option key={x} value={x}>{t(`taskAvail_${x}`)}</option>)}
              </Select>
            </label>
            <label>{t("taskAvailUntilLabel")}<Input name="until" type="date" defaultValue={myAvail.until ?? ""} /></label>
            <label>{t("taskAvailNote")}<Input name="note" maxLength={120} defaultValue={myAvail.note} /></label>
          </div>
        </ActionForm>
      </details>
      {mine.offers.length ? (
        <section aria-labelledby="offers-h" className="mb-6">
          <h2 id="offers-h" className="m-0 mb-3 text-lg font-semibold text-fg">{t("taskOffers")}</h2>
          <ul className="m-0 grid list-none gap-3 p-0">{mine.offers.map((x) => <TaskCard key={x.id} task={x} staff={staff} t={t} manage={false} me={me} />)}</ul>
        </section>
      ) : null}
      <section aria-labelledby="mine-h" className="mb-6">
        <h2 id="mine-h" className="m-0 mb-3 text-lg font-semibold text-fg">{t("taskMine")}</h2>
        {mine.mine.length ? <ul className="m-0 grid list-none gap-3 p-0">{mine.mine.map((x) => <TaskCard key={x.id} task={x} staff={staff} t={t} manage={false} me={me} />)}</ul> : <EmptyState title={t("taskNone")} />}
      </section>
      {manage ? (
        <>
          <details className="mb-6 rounded-card border border-line bg-surface p-4 shadow-card" open={all.length === 0 && filter === "all"}>
            <summary className="min-h-11 cursor-pointer text-sm font-semibold text-fg">{t("taskCreate")}</summary>
            <ActionForm action={createTaskAction} submitLabel={t("taskCreate")} pendingLabel={t("taskSaving")} className="mt-3 grid gap-3 md:grid-cols-2 [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
              <label className="md:col-span-2">{t("taskTitle")}<Input name="title" required minLength={3} maxLength={120} /></label>
              <label>{t("taskDue")}<Input name="dueDay" type="date" /></label>
              <label>{t("taskPriority")}
                <Select name="priority" defaultValue="NORMAL">{["LOW", "NORMAL", "HIGH"].map((p) => <option key={p} value={p}>{t(`taskPriority_${p}`)}</option>)}</Select>
              </label>
              <details className="md:col-span-2">
                <summary className="min-h-11 cursor-pointer text-sm font-medium text-brand">{t("taskMore")}</summary>
                <div className="mt-2 grid gap-3 md:grid-cols-2">
                  <label>{t("taskTime")}<Input name="dueTime" type="time" /></label>
                  <label>{t("taskCategory")}<Input name="category" maxLength={40} /></label>
                  <label className="md:col-span-2">{t("taskDescription")}<Textarea name="description" maxLength={2000} rows={3} /></label>
                </div>
              </details>
            </ActionForm>
          </details>
          <nav aria-label={t("tasks")} className={subNav}>
            {["all", ...TASK_FILTERS.filter((x: string) => x !== "all")].map((x) => (
              <Link key={x} href={x === "all" ? "/admin/tasks" : `/admin/tasks?f=${x}`} aria-current={x === filter ? "page" : undefined} className={`${subNavLink} aria-[current=page]:border-brand aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand`}>{t(`taskFilter_${x}`)}</Link>
            ))}
          </nav>
          {all.length ? <ul className="m-0 mb-6 grid list-none gap-3 p-0">{all.map((x) => <TaskCard key={x.id} task={x} staff={staff} t={t} manage me={me} />)}</ul> : <div className="mb-6"><EmptyState title={t("taskNone")} /></div>}
          <section aria-labelledby="staff-h" className="mb-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="staff-h" className="m-0 text-lg font-semibold text-fg">{t("taskStaff")}</h2>
              {can(actor.role, "staff:invite") ? <Link href="/admin/settings/team" className="text-sm font-semibold text-brand">{t("taskInviteStaffLink")}</Link> : null}
            </div>
            <ul className="m-0 grid list-none gap-2 p-0">
              {staff.map((s) => (
                <li key={s.membershipId} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 text-sm">
                  <span className="min-w-0"><strong className="text-fg">{s.name ?? t("taskProfilePending")}</strong><span className="text-fg-muted"> · {s.designation ?? t(`role_${s.role}`)}</span></span>
                  <span className="flex flex-wrap items-center gap-2"><Badge tone={availabilityTone(s.availability)}>{availabilityText(s.availability, t)}</Badge><Badge tone="muted">{t("taskWorkload", { open: s.workload.open, offers: s.workload.offers })}</Badge>{s.availability.note ? <span className="text-xs text-fg-muted">{s.availability.note}</span> : null}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </>
  );
}
