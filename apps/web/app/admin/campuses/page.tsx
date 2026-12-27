import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth";
import { getCampusesPage } from "@/server/campuses";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { addMilestoneAction, createCampusAction, setMilestoneStatusAction, setSectionCampusAction } from "./actions";

export const dynamic = "force-dynamic";

const KINDS = ["NEW_CAMPUS", "NEW_DEPARTMENT", "NEW_CLASSES", "OTHER"] as const;
const STATUSES = ["PLANNED", "IN_PROGRESS", "DONE"] as const;
const Bar = ({ percent }: { percent: number }) => <div className="h-2 w-full overflow-hidden rounded bg-surface-2"><div className="h-2 rounded bg-brand" style={{ width: `${percent}%` }} /></div>;

export default async function CampusesPage() {
  const actor = await requirePermission("campuses:read");
  const t = makeT(await getMessages());
  await connectDb();
  const p = await getCampusesPage(actor);
  if (!p) return <PageHeading title={t("cmpTitle")} description="" />;
  const sel = "rounded-md border bg-transparent px-2 py-1 text-sm";
  return (
    <>
      <PageHeading title={t("cmpHeading")} description={t("cmpDesc", { year: p.year ? ` (${p.year.name})` : "" })} />
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">{t("cmpTitle")}</h2>
        <div className="overflow-x-auto"><table><thead><tr><th>{t("cmpCampus")}</th><th>{t("cmpSections")}</th><th>{t("cmpStudents")}</th></tr></thead><tbody>
          {p.campuses.map((c) => <tr key={c.campusId}><td>{c.name}{c.address ? <span className="block text-xs text-fg-muted">{c.address}</span> : null}</td><td>{c.sections}</td><td>{c.students}</td></tr>)}
          <tr><td className="text-fg-muted">{t("cmpNone")}</td><td>{p.unassigned.sections}</td><td>{p.unassigned.students}</td></tr>
        </tbody></table></div>
        {!p.campuses.length ? <p className="mb-0 mt-2 text-xs text-fg-muted">{t("cmpOneEnough")}</p> : null}
        {p.canSet ? <div className="mt-3"><ActionForm action={createCampusAction} submitLabel={t("cmpAdd")}><Input name="name" placeholder={t("cmpPhName")} required minLength={2} maxLength={80} /><Input name="address" placeholder={t("cmpPhAddress")} maxLength={200} /></ActionForm></div> : null}
      </Card>
      {p.canSet && p.campuses.length && p.sections.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("cmpWhich")}</h2>
          {p.sections.map((s) => (
            <ActionForm key={s.id} action={setSectionCampusAction} submitLabel={t("cmpSave")} className="mb-2">
              <input type="hidden" name="sectionId" value={s.id} />
              <span className="text-sm">{s.label}</span>
              <select name="campusId" defaultValue={s.campusId} className={sel} aria-label={t("cmpCampusFor", { label: s.label })}><option value="">{t("cmpNoCampusOpt")}</option>{p.campuses.map((c) => <option key={c.campusId} value={c.campusId}>{c.name}</option>)}</select>
            </ActionForm>
          ))}
        </Card>
      ) : null}
      <Card className="mb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="m-0 text-base font-semibold">{t("cmpPlan")}</h2><span className="text-sm">{p.progress.percent === null ? t("cmpNoSteps") : t("cmpProgress", { done: p.progress.done, total: p.progress.total, remaining: p.progress.remaining }) + (p.progress.overdue ? t("cmpLate", { n: p.progress.overdue }) : "")}</span></div>
        {p.progress.percent !== null ? <div className="mt-1"><Bar percent={p.progress.percent} /></div> : null}
        {p.milestones.map((m) => (
          <div key={m.id} className="mt-3 rounded-md border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><b>{m.title}</b><span>{t(`cmpKind_${m.kind}`)}{m.campusName ? ` · ${m.campusName}` : ""}{m.dueOn ? t("cmpDue", { date: m.dueOn }) : ""}{m.overdue ? t("cmpLateTag") : ""}</span></div>
            {m.note ? <p className="m-0 text-xs text-fg-muted">{m.note}</p> : null}
            {p.canSet ? (
              <ActionForm action={setMilestoneStatusAction} submitLabel={t("cmpSaveStatus")}>
                <input type="hidden" name="milestoneId" value={m.id} /><input type="hidden" name="version" value={m.version} />
                <select name="status" defaultValue={m.status} className={sel} aria-label={t("cmpStatus")}>{STATUSES.map((k) => <option key={k} value={k}>{t(`cmpSt_${k}`)}</option>)}</select>
              </ActionForm>
            ) : <p className="m-0 text-xs">{t(`cmpSt_${m.status}`)}</p>}
          </div>
        ))}
        {p.canSet ? (
          <div className="mt-3"><ActionForm action={addMilestoneAction} submitLabel={t("cmpAddStep")}>
            <Input name="title" placeholder={t("cmpPhStep")} required minLength={3} maxLength={140} />
            <select name="kind" className={sel} aria-label={t("cmpKindLabel")}>{KINDS.map((k) => <option key={k} value={k}>{t(`cmpKind_${k}`)}</option>)}</select>
            <select name="campusId" className={sel} aria-label={t("cmpCampus")}><option value="">{t("cmpNoCampusYet")}</option>{p.campuses.map((c) => <option key={c.campusId} value={c.campusId}>{c.name}</option>)}</select>
            <Input name="dueOn" type="date" aria-label={t("cmpDueDate")} />
            <Input name="note" placeholder={t("cmpPhNote")} maxLength={300} />
          </ActionForm></div>
        ) : null}
      </Card>
    </>
  );
}
