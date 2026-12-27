import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getPlansPage } from "@/server/plans";
import { getLocale, getMessages } from "@/lib/locale";
import { makeT, type T } from "@/lib/t";
import { addYearGoalAction, pushPlanAction, savePlanAction, yearGoalStatusAction } from "./actions";

export const dynamic = "force-dynamic";
const bar = (t: T, p: { percent: number; done: number; total: number; remaining: number }) => p.total ? t("plnBar", { percent: p.percent, done: p.done, total: p.total, remaining: p.remaining }) : t("plnNoGoals");
const monthNameIn = (locale: string) => (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString(locale, { month: "long", year: "numeric", timeZone: "UTC" });

export default async function PlansPage(props: { searchParams: Promise<{ year?: string }> }) {
  const sp = await props.searchParams;
  const t = makeT(await getMessages());
  const monthName = monthNameIn(await getLocale());
  const actor = await requirePermission("plans:work");
  await connectDb();
  const p = await getPlansPage(actor, sp.year);
  if (!p) return <><PageHeading title={t("plnTitle")} description="" /><Card className="mb-4"><Notice tone="error">{t("plnNoYear")}</Notice></Card></>;
  return (
    <>
      <PageHeading title={t("plnHeading")} description={p.canSet ? t("plnDescSet") : t("plnDescView")} />
      {p.years.length > 1 ? <form method="get" className="mb-3 flex gap-2 print:hidden"><select name="year" aria-label={t("plnShowYear")} defaultValue={p.year.id}>{p.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select><button type="submit" className="rounded-md border px-3 py-1 text-sm">{t("plnShow")}</button></form> : null}
      {p.canSet && p.gaps.length ? <Notice tone="error">{t("plnGaps", { n: p.gaps.length, year: p.year.name, months: p.gaps.slice(0, 6).map(monthName).join(", ") + (p.gaps.length > 6 ? "…" : "") })}</Notice> : null}

      {!p.canSet ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("plnBoard")}</h2>
          {p.board.length ? <ul className="m-0 flex list-none flex-col gap-2 p-0">{p.board.map((b) => <li key={b.id}><Link href={`/admin/plans/${b.id}`}>{monthName(b.month)}: {b.title}</Link> <span className="text-xs text-fg-muted">{bar(t, b.progress)}</span></li>)}</ul> : <p className="m-0 text-sm text-fg-muted">{t("plnBoardEmpty")}</p>}
        </Card>
      ) : (
        <>
          <Card className="mb-4">
            <h2 className="m-0 mb-2 text-base font-semibold">{t("plnYearGoals", { year: p.year.name })}</h2>
            {p.yearGoals.length ? <div className="overflow-x-auto"><table><thead><tr><th>{t("plnGoal")}</th><th>{t("plnPlans")}</th><th>{t("plnProgress")}</th><th /></tr></thead><tbody>
              {p.yearGoals.map((g) => (
                <tr key={g.id}><td><b>{g.title}</b>{g.description ? <div className="text-xs text-fg-muted">{g.description}</div> : null}</td><td>{g.plans}</td><td>{g.status === "ACHIEVED" ? t("plnAchieved") : bar(t, g.progress)}</td>
                  <td><ActionForm action={yearGoalStatusAction} submitLabel={g.status === "ACHIEVED" ? t("plnReopen") : t("plnMarkAchieved")} className="inline"><input type="hidden" name="goalId" value={g.id} /><input type="hidden" name="version" value={g.version} /><input type="hidden" name="status" value={g.status === "ACHIEVED" ? "OPEN" : "ACHIEVED"} /></ActionForm></td></tr>
              ))}
            </tbody></table></div> : <p className="m-0 text-sm text-fg-muted">{t("plnNoYearGoals")}</p>}
            <div className="mt-3"><ActionForm action={addYearGoalAction} submitLabel={t("plnAddYearGoal")}>
              <input type="hidden" name="yearId" value={p.year.id} />
              <Input name="title" placeholder={t("plnPhYearGoal")} required minLength={3} maxLength={140} />
              <Input name="description" placeholder={t("plnPhWhy")} maxLength={1000} />
            </ActionForm></div>
          </Card>
          <Card className="mb-4">
            <h2 className="m-0 mb-2 text-base font-semibold">{t("plnMonthByMonth")}</h2>
            <div className="flex flex-col gap-4">
              {p.months.map(({ month, plan }) => (
                <div key={month} className="rounded-md border p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm"><b>{monthName(month)}</b>
                    <span className="text-xs text-fg-muted">{plan ? `${t(`plnSt${plan.status}`)} · ${bar(t, plan.progress)}` : t("plnNoPlan")}</span>
                    {plan ? <Link href={`/admin/plans/${plan.id}`}>{t("plnOpen")}</Link> : null}
                    {plan?.status === "DRAFT" ? <ActionForm action={pushPlanAction} submitLabel={t("plnPush")} className="inline"><input type="hidden" name="planId" value={plan.id} /></ActionForm> : null}
                  </div>
                  {plan?.status === "CLOSED" ? <p className="m-0 text-sm">{plan.title}</p> : (
                    <ActionForm action={savePlanAction} submitLabel={plan ? t("plnSaveChanges") : t("plnSavePlan")}>
                      <input type="hidden" name="yearId" value={p.year.id} /><input type="hidden" name="month" value={month} />
                      {plan ? <input type="hidden" name="version" value={plan.version} /> : null}
                      <Input name="title" defaultValue={plan?.title ?? ""} placeholder={t("plnPhTitle")} required minLength={3} maxLength={140} />
                      <Input name="summary" defaultValue={plan?.summary ?? ""} placeholder={t("plnPhSummary")} maxLength={2000} />
                      <select name="yearGoalId" defaultValue={plan?.yearGoalId ?? ""}><option value="">{t("plnNotLinked")}</option>{p.yearGoals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
                    </ActionForm>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
