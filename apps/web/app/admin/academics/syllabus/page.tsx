import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { SessionButtons } from "@/components/admin/session-buttons";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { dataTable, tableWrap } from "@/lib/form-classes";
import { resolveActiveMembership } from "@/server/auth";
import type { planSyllabus } from "@schoolos/core";
import { listStructure } from "@/server/structure";
import { listSubjects } from "@/server/subjects";
import { getSyllabusPlan, listBooks } from "@/server/syllabus";
import { listSyllabusDrafts } from "@/server/ai-syllabus";
import { approveDraftAction, createBookAction, rejectDraftAction, requestDraftAction, saveSyllabusAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function SyllabusPage(props: { searchParams: Promise<{ pair?: string }> }) {
  const { pair } = await props.searchParams;
  const actor = await resolveActiveMembership();
  await connectDb();
  if (!can(actor.role, "structure:read")) {
    return <Card><p className="m-0 text-sm text-fg-muted">Your role cannot view syllabi.</p></Card>;
  }
  const canEdit = can(actor.role, "syllabus:write");
  const [subj, structure] = await Promise.all([listSubjects(actor.institutionId), listStructure(actor.institutionId)]);
  const levelName = new Map(subj.levels.map((l) => [l.id, l.name]));
  const subjectName = new Map(subj.subjects.map((s) => [s.id, s.name]));
  const pairs = subj.mappings
    .filter((m) => levelName.has(m.gradeLevelId) && subjectName.has(m.subjectId))
    .map((m) => ({ value: `${m.gradeLevelId}|${m.subjectId}`, label: `${levelName.get(m.gradeLevelId)} — ${subjectName.get(m.subjectId)}`, gradeLevelId: m.gradeLevelId, subjectId: m.subjectId }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const chosen = pairs.find((p) => p.value === pair);
  type PlanRow = ReturnType<typeof planSyllabus>["chapters"][number];
  const year = structure.years.find((y) => y.isCurrent);
  const canAi = can(actor.role, "ai:use") && can(actor.role, "ai:approve");
  const [saved, books, drafts] = chosen ? await Promise.all([getSyllabusPlan(actor.institutionId, chosen.gradeLevelId, chosen.subjectId), listBooks(actor.institutionId, chosen.gradeLevelId, chosen.subjectId), canAi ? listSyllabusDrafts(actor.institutionId, chosen.gradeLevelId, chosen.subjectId) : Promise.resolve([])]) : [null, [], []];

  return (
    <>
      <PageHeading title="Syllabus" description="Chapters and class periods per subject. The weekly plan is calculated for you." />
      <Card className="mb-4">
        {pairs.length === 0 ? <p className="m-0 text-sm text-fg-muted">Add subjects to classes in Settings first.</p> : (
          <form method="get" className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
            <label className="grid gap-1 text-sm font-medium text-fg">Class and subject
              <Select name="pair" defaultValue={chosen?.value ?? ""}>
                <option value="">Choose…</option>
                {pairs.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </label>
            <Button type="submit">Open</Button>
          </form>
        )}
      </Card>

      {chosen && !year ? <Card><p className="m-0 text-sm text-err" role="alert">Set a current academic year first.</p></Card> : null}

      {chosen && saved ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">Weekly plan</h2>
          <p className="m-0 mb-3 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
            {saved.plan.calendarWeeks} weeks{saved.plan.nonTeachingWeeks ? ` − ${saved.plan.nonTeachingWeeks} non-teaching` : ""} × {saved.periodsPerWeek} periods = {saved.plan.capacity}; chapters need {saved.plan.needed}.
            {saved.plan.fits ? <Badge>{saved.plan.sparePeriods} spare for revision</Badge> : <Badge>Short by {saved.plan.shortfallPeriods} periods</Badge>}
          </p>
          <div className={tableWrap}>
            <table className={dataTable}>
              <thead><tr><th scope="col">Chapter</th><th scope="col">Periods</th><th scope="col">Weeks</th>{saved.totalMarks ? <th scope="col">Marks</th> : null}</tr></thead>
              <tbody>
                {(saved.plan.chapters as PlanRow[]).map((c, i) => (
                  <tr key={i}>
                    <td>{c.title}</td><td>{c.periods}</td>
                    <td>{c.startWeek === c.endWeek ? c.startWeek : `${c.startWeek}–${c.endWeek}`}{c.fits ? "" : " (over)"}</td>
                    {saved.totalMarks ? <td>{c.marks}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {chosen && year && canEdit && canAi ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">Draft with AI</h2>
          <p className="m-0 mb-3 text-sm text-fg-muted">Suggests chapter names and periods only. No student or staff data is sent. Nothing is saved until you edit and approve it.</p>
          <ActionForm action={requestDraftAction} submitLabel="Create draft">
            <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
            <input type="hidden" name="subjectId" value={chosen.subjectId} />
            <label>Chapters<Input type="number" name="chapterCount" min={1} max={40} defaultValue={10} /></label>
            <label>Language
              <Select name="language" defaultValue="en"><option value="en">English</option><option value="bn">বাংলা</option><option value="ar">العربية</option></Select>
            </label>
            <label className="wide">Book (optional)
              <Select name="bookId" defaultValue=""><option value="">None</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</Select>
            </label>
            <label className="wide">Hint (optional)<Input name="note" maxLength={300} /></label>
          </ActionForm>
          {drafts.map((d) => (
            <div key={d.id} className="mt-4 border-t border-border pt-4">
              <p className="m-0 mb-2 flex items-center gap-2 text-sm font-medium">Draft <Badge>{d.provider}</Badge></p>
              <ActionForm action={approveDraftAction} submitLabel="Approve and save">
                <input type="hidden" name="draftId" value={d.id} />
                <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
                <input type="hidden" name="subjectId" value={chosen.subjectId} />
                <input type="hidden" name="bookId" value={d.bookId} />
                <label>Starts<Input type="date" name="startsOn" defaultValue={saved?.startsOn ?? year.startsOn} min={year.startsOn} max={year.endsOn} required /></label>
                <label>Ends<Input type="date" name="endsOn" defaultValue={saved?.endsOn ?? year.endsOn} min={year.startsOn} max={year.endsOn} required /></label>
                <label>Periods per week<Input type="number" name="periodsPerWeek" min={1} max={60} defaultValue={saved?.periodsPerWeek ?? 5} required /></label>
                <label>Non-teaching weeks<Input type="number" name="nonTeachingWeeks" min={0} max={52} defaultValue={saved?.nonTeachingWeeks ?? 0} /></label>
                <label className="wide">Chapters (edit freely)
                  <Textarea name="chapters" rows={8} required defaultValue={d.chapters.map((c) => `${c.title} | ${c.periods}`).join("\n")} />
                </label>
              </ActionForm>
              <ActionForm action={rejectDraftAction} submitLabel="Discard">
                <input type="hidden" name="draftId" value={d.id} />
              </ActionForm>
            </div>
          ))}
        </Card>
      ) : null}

      {chosen && year && canEdit ? (
        <>
          <Card className="mb-4">
            <h2 className="m-0 text-base font-semibold">{saved ? "Edit syllabus" : "Create syllabus"}</h2>
            <ActionForm action={saveSyllabusAction} submitLabel="Save syllabus">
              <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
              <input type="hidden" name="subjectId" value={chosen.subjectId} />
              <label>Starts<Input type="date" name="startsOn" defaultValue={saved?.startsOn ?? year.startsOn} min={year.startsOn} max={year.endsOn} required /></label>
              <label>Ends<Input type="date" name="endsOn" defaultValue={saved?.endsOn ?? year.endsOn} min={year.startsOn} max={year.endsOn} required /></label>
              <SessionButtons />
              <label>Periods per week<Input type="number" name="periodsPerWeek" min={1} max={60} defaultValue={saved?.periodsPerWeek ?? 5} required /></label>
              <label>Non-teaching weeks<Input type="number" name="nonTeachingWeeks" min={0} max={52} defaultValue={saved?.nonTeachingWeeks ?? 0} /></label>
              <label>Total marks (optional)<Input type="number" name="totalMarks" min={1} max={1000} defaultValue={saved?.totalMarks ?? ""} /></label>
              <label className="wide">Book (optional)
                <Select name="bookId" defaultValue={saved?.bookId ?? ""}>
                  <option value="">None</option>
                  {books.map((b) => <option key={b.id} value={b.id}>{b.title}{b.author ? ` — ${b.author}` : ""}</option>)}
                </Select>
              </label>
              <label className="wide">Chapters, one per line: “Title | periods” or “Title | periods | marks”
                <Textarea name="chapters" rows={8} required defaultValue={(saved?.plan.chapters as PlanRow[] | undefined)?.map((c) => `${c.title} | ${c.periods}${saved?.totalMarks && c.marks !== undefined ? ` | ${c.marks}` : ""}`).join("\n") ?? ""} />
              </label>
            </ActionForm>
          </Card>
          <Card>
            <h2 className="m-0 text-base font-semibold">Add a book</h2>
            <ActionForm action={createBookAction} submitLabel="Add book">
              <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
              <input type="hidden" name="subjectId" value={chosen.subjectId} />
              <label>Title<Input name="title" maxLength={160} required /></label>
              <label>Author (optional)<Input name="author" maxLength={120} /></label>
            </ActionForm>
          </Card>
        </>
      ) : null}
    </>
  );
}
