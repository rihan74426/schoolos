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
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { approveDraftAction, createBookAction, rejectDraftAction, requestDraftAction, saveSyllabusAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function SyllabusPage(props: { searchParams: Promise<{ pair?: string }> }) {
  const { pair } = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "structure:read")) {
    return <Card><p className="m-0 text-sm text-fg-muted">{t("sylNoView")}</p></Card>;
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
      <PageHeading title={t("syllabus")} description={t("sylDesc")} />
      <Card className="mb-4">
        {pairs.length === 0 ? <p className="m-0 text-sm text-fg-muted">{t("sylAddSubjects")}</p> : (
          <form method="get" className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
            <label className="grid gap-1 text-sm font-medium text-fg">{t("sylClassSubject")}
              <Select name="pair" defaultValue={chosen?.value ?? ""}>
                <option value="">{t("schChoose")}</option>
                {pairs.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </label>
            <Button type="submit">{t("schOpen")}</Button>
          </form>
        )}
      </Card>

      {chosen && !year ? <Card><p className="m-0 text-sm text-err" role="alert">{t("sylNeedYear")}</p></Card> : null}

      {chosen && saved ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("sylWeeklyPlan")}</h2>
          <p className="m-0 mb-3 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
            {t(saved.plan.nonTeachingWeeks ? "sylSummaryNT" : "sylSummary", { weeks: saved.plan.calendarWeeks, nt: saved.plan.nonTeachingWeeks, ppw: saved.periodsPerWeek, cap: saved.plan.capacity, need: saved.plan.needed })}
            {saved.plan.fits ? <Badge>{t("sylSpare", { n: saved.plan.sparePeriods })}</Badge> : <Badge>{t("sylShort", { n: saved.plan.shortfallPeriods })}</Badge>}
          </p>
          <div className={tableWrap}>
            <table className={dataTable}>
              <thead><tr><th scope="col">{t("sylColChapter")}</th><th scope="col">{t("sylColPeriods")}</th><th scope="col">{t("sylColWeeks")}</th>{saved.totalMarks ? <th scope="col">{t("sylColMarks")}</th> : null}</tr></thead>
              <tbody>
                {(saved.plan.chapters as PlanRow[]).map((c, i) => (
                  <tr key={i}>
                    <td>{c.title}</td><td>{c.periods}</td>
                    <td>{c.startWeek === c.endWeek ? c.startWeek : `${c.startWeek}–${c.endWeek}`}{c.fits ? "" : ` ${t("sylOver")}`}</td>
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
          <h2 className="m-0 text-base font-semibold">{t("sylAiTitle")}</h2>
          <p className="m-0 mb-3 text-sm text-fg-muted">{t("sylAiDesc")}</p>
          <ActionForm action={requestDraftAction} submitLabel={t("sylCreateDraft")}>
            <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
            <input type="hidden" name="subjectId" value={chosen.subjectId} />
            <label>{t("sylChapters")}<Input type="number" name="chapterCount" min={1} max={40} defaultValue={10} /></label>
            <label>{t("sylLanguage")}
              <Select name="language" defaultValue="en"><option value="en">{t("sylLangEn")}</option><option value="bn">{t("sylLangBn")}</option><option value="ar">{t("sylLangAr")}</option></Select>
            </label>
            <label className="wide">{t("sylBookOpt")}
              <Select name="bookId" defaultValue=""><option value="">{t("sylNone")}</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</Select>
            </label>
            <label className="wide">{t("sylHint")}<Input name="note" maxLength={300} /></label>
          </ActionForm>
          {drafts.map((d) => (
            <div key={d.id} className="mt-4 border-t border-border pt-4">
              <p className="m-0 mb-2 flex items-center gap-2 text-sm font-medium">{t("sylDraft")} <Badge>{d.provider}</Badge></p>
              <ActionForm action={approveDraftAction} submitLabel={t("sylApprove")}>
                <input type="hidden" name="draftId" value={d.id} />
                <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
                <input type="hidden" name="subjectId" value={chosen.subjectId} />
                <input type="hidden" name="bookId" value={d.bookId} />
                <label>{t("sylStarts")}<Input type="date" name="startsOn" defaultValue={saved?.startsOn ?? year.startsOn} min={year.startsOn} max={year.endsOn} required /></label>
                <label>{t("sylEnds")}<Input type="date" name="endsOn" defaultValue={saved?.endsOn ?? year.endsOn} min={year.startsOn} max={year.endsOn} required /></label>
                <label>{t("sylPpw")}<Input type="number" name="periodsPerWeek" min={1} max={60} defaultValue={saved?.periodsPerWeek ?? 5} required /></label>
                <label>{t("sylNonTeach")}<Input type="number" name="nonTeachingWeeks" min={0} max={52} defaultValue={saved?.nonTeachingWeeks ?? 0} /></label>
                <label className="wide">{t("sylChaptersEdit")}
                  <Textarea name="chapters" rows={8} required defaultValue={d.chapters.map((c) => `${c.title} | ${c.periods}`).join("\n")} />
                </label>
              </ActionForm>
              <ActionForm action={rejectDraftAction} submitLabel={t("sylDiscard")}>
                <input type="hidden" name="draftId" value={d.id} />
              </ActionForm>
            </div>
          ))}
        </Card>
      ) : null}

      {chosen && year && canEdit ? (
        <>
          <Card className="mb-4">
            <h2 className="m-0 text-base font-semibold">{saved ? t("sylEdit") : t("sylCreate")}</h2>
            <ActionForm action={saveSyllabusAction} submitLabel={t("sylSave")}>
              <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
              <input type="hidden" name="subjectId" value={chosen.subjectId} />
              <label>{t("sylStarts")}<Input type="date" name="startsOn" defaultValue={saved?.startsOn ?? year.startsOn} min={year.startsOn} max={year.endsOn} required /></label>
              <label>{t("sylEnds")}<Input type="date" name="endsOn" defaultValue={saved?.endsOn ?? year.endsOn} min={year.startsOn} max={year.endsOn} required /></label>
              <SessionButtons labels={{ length: t("sylSessionLen"), months: t("sylMonths") }} />
              <label>{t("sylPpw")}<Input type="number" name="periodsPerWeek" min={1} max={60} defaultValue={saved?.periodsPerWeek ?? 5} required /></label>
              <label>{t("sylNonTeach")}<Input type="number" name="nonTeachingWeeks" min={0} max={52} defaultValue={saved?.nonTeachingWeeks ?? 0} /></label>
              <label>{t("sylTotalMarks")}<Input type="number" name="totalMarks" min={1} max={1000} defaultValue={saved?.totalMarks ?? ""} /></label>
              <label className="wide">{t("sylBookOpt")}
                <Select name="bookId" defaultValue={saved?.bookId ?? ""}>
                  <option value="">{t("sylNone")}</option>
                  {books.map((b) => <option key={b.id} value={b.id}>{b.title}{b.author ? ` — ${b.author}` : ""}</option>)}
                </Select>
              </label>
              <label className="wide">{t("sylChaptersHelp")}
                <Textarea name="chapters" rows={8} required defaultValue={(saved?.plan.chapters as PlanRow[] | undefined)?.map((c) => `${c.title} | ${c.periods}${saved?.totalMarks && c.marks !== undefined ? ` | ${c.marks}` : ""}`).join("\n") ?? ""} />
              </label>
            </ActionForm>
          </Card>
          <Card>
            <h2 className="m-0 text-base font-semibold">{t("sylAddBook")}</h2>
            <ActionForm action={createBookAction} submitLabel={t("sylAddBookBtn")}>
              <input type="hidden" name="gradeLevelId" value={chosen.gradeLevelId} />
              <input type="hidden" name="subjectId" value={chosen.subjectId} />
              <label>{t("sylTitleLbl")}<Input name="title" maxLength={160} required /></label>
              <label>{t("sylAuthor")}<Input name="author" maxLength={120} /></label>
            </ActionForm>
          </Card>
        </>
      ) : null}
    </>
  );
}
