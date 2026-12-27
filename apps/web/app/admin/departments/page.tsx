import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { requirePermission } from "@/server/auth";
import { getDepartmentsPage } from "@/server/departments";
import { addDepartmentGoalAction, updateProgressAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

const Bar = ({ percent }: { percent: number }) => <div className="h-2 w-full overflow-hidden rounded bg-surface-2"><div className="h-2 rounded bg-brand" style={{ width: `${percent}%` }} /></div>;

export default async function DepartmentsPage(props: { searchParams: Promise<{ year?: string }> }) {
  const sp = await props.searchParams;
  const t = makeT(await getMessages());
  const actor = await requirePermission("departments:read");
  await connectDb();
  const p = await getDepartmentsPage(actor, sp.year);
  if (!p) return <><PageHeading title={t("dptTitle")} description="" /><Card className="mb-4"><Notice tone="error">{t("plnNoYear")}</Notice></Card></>;
  return (
    <>
      <PageHeading title={t("dptTitle")} description={t("dptDesc", { year: p.year.name })} />
      {p.years.length > 1 ? <form method="get" className="mb-3 flex gap-2 print:hidden"><select name="year" aria-label={t("plnShowYear")} defaultValue={p.year.id}>{p.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select><button type="submit" className="rounded-md border px-3 py-1 text-sm">{t("dptShow")}</button></form> : null}
      <Card className="mb-4"><p className="m-0 text-sm">{t("dptTotal", { n: p.totalStudents, year: p.year.name })}</p></Card>
      {!p.departments.length ? <Card className="mb-4"><Notice tone="error">{t("dptNone")}</Notice></Card> : null}
      {p.departments.map((d) => (
        <Card key={d.name} className="mb-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="m-0 text-base font-semibold">{d.name}</h2>
            <span className="text-sm">{t("dptSummary", { n: d.total, progress: d.progress === null ? t("dptNoGoal") : t("dptOfGoals", { n: d.progress }) })}</span>
          </div>
          {d.progress !== null ? <div className="mt-1"><Bar percent={d.progress} /></div> : <p className="mb-0 mt-1 text-xs text-fg-muted">{t("dptNoGoalYet")}</p>}
          <div className="mt-3 overflow-x-auto"><table><thead><tr><th>{t("dptClass")}</th><th>{t("dptStudents")}</th></tr></thead><tbody>
            {d.classes.map((c) => <tr key={c.gradeLevelId}><td>{c.name}</td><td>{c.students}</td></tr>)}
          </tbody></table></div>
          {d.goals.map((g) => (
            <div key={g.id} className="mt-3 rounded-md border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><b>{g.title}</b><span>{t("dptGoalLine", { current: g.current, target: g.target, unit: g.unit, remaining: g.remaining })}</span></div>
              <div className="my-1"><Bar percent={g.percent} /></div>
              {g.lastNote ? <p className="m-0 text-xs text-fg-muted">{t("dptLastNote", { note: g.lastNote })}</p> : null}
              <ActionForm action={updateProgressAction} submitLabel={t("dptUpdate")}>
                <input type="hidden" name="goalId" value={g.id} /><input type="hidden" name="version" value={g.version} />
                <Input name="value" type="number" min={0} step="any" defaultValue={g.current} aria-label={t("dptReached")} required />
                <Input name="note" placeholder={t("dptPhNote")} maxLength={200} />
              </ActionForm>
            </div>
          ))}
          {p.canSet ? (
            <div className="mt-3"><ActionForm action={addDepartmentGoalAction} submitLabel={t("dptAddGoal")}>
              <input type="hidden" name="yearId" value={p.year.id} /><input type="hidden" name="department" value={d.name} />
              <Input name="title" placeholder={t("dptPhGoal")} required minLength={3} maxLength={140} />
              <Input name="target" type="number" min={1} step="any" placeholder={t("dptPhTarget")} required />
              <Input name="unit" placeholder={t("dptPhUnit")} maxLength={20} />
            </ActionForm></div>
          ) : null}
        </Card>
      ))}
      {p.unassigned.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-1 text-base font-semibold">{t("dptUnassigned")}</h2>
          <p className="m-0 mb-2 text-xs text-fg-muted">{t("dptUnassignedHelp")}</p>
          <ul className="m-0 pl-5 text-sm">{p.unassigned.map((c) => <li key={c.gradeLevelId}>{t("dptClassStudents", { name: c.name, n: c.students })}</li>)}</ul>
        </Card>
      ) : null}
    </>
  );
}
