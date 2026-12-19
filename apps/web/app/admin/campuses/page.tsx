import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth";
import { getCampusesPage } from "@/server/campuses";
import { addMilestoneAction, createCampusAction, setMilestoneStatusAction, setSectionCampusAction } from "./actions";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { NEW_CAMPUS: "New campus", NEW_DEPARTMENT: "New department", NEW_CLASSES: "New classes", OTHER: "Other" };
const STATUS: Record<string, string> = { PLANNED: "Planned", IN_PROGRESS: "In progress", DONE: "Done" };
const Bar = ({ percent }: { percent: number }) => <div className="h-2 w-full overflow-hidden rounded bg-surface-2"><div className="h-2 rounded bg-brand" style={{ width: `${percent}%` }} /></div>;

export default async function CampusesPage() {
  const actor = await requirePermission("campuses:read");
  await connectDb();
  const p = await getCampusesPage(actor);
  if (!p) return <PageHeading title="Campuses" description="" />;
  const sel = "rounded-md border bg-transparent px-2 py-1 text-sm";
  return (
    <>
      <PageHeading title="Campuses and expansion" description={`Students by campus${p.year ? ` (${p.year.name})` : ""} and the plan to grow. A section belongs to one campus.`} />
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">Campuses</h2>
        <div className="overflow-x-auto"><table><thead><tr><th>Campus</th><th>Sections</th><th>Students</th></tr></thead><tbody>
          {p.campuses.map((c) => <tr key={c.campusId}><td>{c.name}{c.address ? <span className="block text-xs text-fg-muted">{c.address}</span> : null}</td><td>{c.sections}</td><td>{c.students}</td></tr>)}
          <tr><td className="text-fg-muted">No campus set</td><td>{p.unassigned.sections}</td><td>{p.unassigned.students}</td></tr>
        </tbody></table></div>
        {!p.campuses.length ? <p className="mb-0 mt-2 text-xs text-fg-muted">One campus is enough to start. Add more as you grow.</p> : null}
        {p.canSet ? <div className="mt-3"><ActionForm action={createCampusAction} submitLabel="Add campus"><Input name="name" placeholder="Campus name" required minLength={2} maxLength={80} /><Input name="address" placeholder="Address (optional)" maxLength={200} /></ActionForm></div> : null}
      </Card>
      {p.canSet && p.campuses.length && p.sections.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">Which campus is each section on?</h2>
          {p.sections.map((s) => (
            <ActionForm key={s.id} action={setSectionCampusAction} submitLabel="Save" className="mb-2">
              <input type="hidden" name="sectionId" value={s.id} />
              <span className="text-sm">{s.label}</span>
              <select name="campusId" defaultValue={s.campusId} className={sel} aria-label={`Campus for ${s.label}`}><option value="">No campus</option>{p.campuses.map((c) => <option key={c.campusId} value={c.campusId}>{c.name}</option>)}</select>
            </ActionForm>
          ))}
        </Card>
      ) : null}
      <Card className="mb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="m-0 text-base font-semibold">Expansion plan</h2><span className="text-sm">{p.progress.percent === null ? "no steps yet" : `${p.progress.done} of ${p.progress.total} done · ${p.progress.remaining} left${p.progress.overdue ? ` · ${p.progress.overdue} late` : ""}`}</span></div>
        {p.progress.percent !== null ? <div className="mt-1"><Bar percent={p.progress.percent} /></div> : null}
        {p.milestones.map((m) => (
          <div key={m.id} className="mt-3 rounded-md border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><b>{m.title}</b><span>{KIND[m.kind]}{m.campusName ? ` · ${m.campusName}` : ""}{m.dueOn ? ` · due ${m.dueOn}` : ""}{m.overdue ? " · late" : ""}</span></div>
            {m.note ? <p className="m-0 text-xs text-fg-muted">{m.note}</p> : null}
            {p.canSet ? (
              <ActionForm action={setMilestoneStatusAction} submitLabel="Save status">
                <input type="hidden" name="milestoneId" value={m.id} /><input type="hidden" name="version" value={m.version} />
                <select name="status" defaultValue={m.status} className={sel} aria-label="Status">{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </ActionForm>
            ) : <p className="m-0 text-xs">{STATUS[m.status]}</p>}
          </div>
        ))}
        {p.canSet ? (
          <div className="mt-3"><ActionForm action={addMilestoneAction} submitLabel="Add step">
            <Input name="title" placeholder="Step, e.g. Open the girls' campus" required minLength={3} maxLength={140} />
            <select name="kind" className={sel} aria-label="Kind">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select name="campusId" className={sel} aria-label="Campus"><option value="">No campus yet</option>{p.campuses.map((c) => <option key={c.campusId} value={c.campusId}>{c.name}</option>)}</select>
            <Input name="dueOn" type="date" aria-label="Due date" />
            <Input name="note" placeholder="Note (optional)" maxLength={300} />
          </ActionForm></div>
        ) : null}
      </Card>
    </>
  );
}
