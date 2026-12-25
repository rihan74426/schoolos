import { Notice } from "@/components/ui/notice";
import { inlineForm, plainList } from "@/lib/form-classes";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { getExamDetail } from "@/server/exams";
import { listCorrections } from "@/server/results";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { openExamAction, publishExamAction, setPassOverrideAction, setScheduleAction, syncPapersAction, updateAssessmentAction, updateExamRulesAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ExamPage(props: { params: Promise<{ examId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  const t = makeT(await getMessages());
  if (!can(actor.role, "exams:read")) return <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("exmNoAccess")}</p></Card>;
  const d = await getExamDetail(actor, params.examId);
  if (!d) return <><PageHeading title={t("exdTitle")} description="" /><Card className="mb-4"><Notice tone="error">{t("exdNotFound")}</Notice></Card></>;
  const { exam } = d;
  const draft = exam.status === "DRAFT";
  const published = exam.status === "PUBLISHED";
  const canWrite = can(actor.role, "exams:write");
  const canPublish = can(actor.role, "exams:publish");
  const corrections = published && can(actor.role, "exams:approve") ? await listCorrections(actor, exam.id) : [];
  return (
    <>
      <PageHeading title={exam.name} description={t("exdSub", { term: exam.term ? `${exam.term} · ` : "", status: t(`st_${exam.status}`), version: exam.resultVersion > 1 ? t("exdVersion", { v: exam.resultVersion }) : "" })} />
      <p><Link href="/admin/exams">{t("exdAllExams")}</Link>{canWrite ? <> · <Link href={`/admin/exams/${exam.id}/admit-list`}>{t("exdAdmitList")}</Link> · <Link href={`/admin/exams/${exam.id}/seating`}>{t("exdSeating")}</Link></> : null}{published ? <> · <Link href={`/admin/exams/${exam.id}/results`}>{t("exdResultsLink")}</Link></> : null}</p>

      {draft && canWrite ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("exdOpenFor")}</h2>
          <p className="m-0 text-xs text-fg-muted">{t("exdOpenHint")}</p>
          <ActionForm action={openExamAction} submitLabel={t("exdOpenBtn")}><input type="hidden" name="examId" value={exam.id} /></ActionForm>
        </Card>
      ) : null}

      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("exdPapers")}</h2>
        <p className="m-0 flex flex-wrap gap-3 text-sm"><a className="font-semibold text-brand" href={`/admin/exams/${exam.id}/routine`}>{t("exdRoutine")}</a><a className="font-semibold text-brand" href={`/admin/exams/${exam.id}/admit-cards`}>{t("exdAdmitCards")}</a></p>
        {canWrite && !published ? (
          <>
            <p className="m-0 text-xs text-fg-muted">{t("exdSyncHint")}</p>
            <ActionForm action={syncPapersAction} submitLabel={t("exdSync")}><input type="hidden" name="examId" value={exam.id} /></ActionForm>
          </>
        ) : null}
        <div className="overflow-x-auto"><table><thead><tr><th>{t("resSection")}</th><th>{t("exdSubject")}</th><th>{t("exdFullMarks")}</th><th>{t("exdDateTime")}</th><th>{t("exdSheet")}</th><th /></tr></thead><tbody>
          {d.papers.map((p) => (
            <tr key={p.id}>
              <td>{p.section}</td><td>{p.subject}{p.isCore ? " ★" : ""}</td>
              <td>{draft && canWrite ? (
                <ActionForm action={updateAssessmentAction} submitLabel={t("exdSave")} className={inlineForm}>
                  <input type="hidden" name="assessmentId" value={p.id} />
                  <Input name="maxMarks" type="number" min={1} max={1000} defaultValue={p.maxMarks} aria-label={t("exdFullMarks")} />
                  <Input name="date" type="date" defaultValue={p.date ?? ""} aria-label={t("exdExamDate")} />
                </ActionForm>) : p.maxMarks}</td>
              <td>{canWrite && !published ? (
                <ActionForm action={setScheduleAction} submitLabel={t("exdSet")} className={inlineForm}>
                  <input type="hidden" name="assessmentId" value={p.id} />
                  <Input name="date" type="date" required defaultValue={p.date ?? ""} aria-label={t("exdExamDate")} />
                  <Input name="startTime" type="time" required defaultValue={p.startTime ?? ""} aria-label={t("exdStart")} />
                  <Input name="endTime" type="time" required defaultValue={p.endTime ?? ""} aria-label={t("exdEnd")} />
                </ActionForm>) : p.date ? `${p.date}${p.startTime ? ` ${p.startTime}-${p.endTime}` : ""}` : "—"}</td>
              <td>{p.sheetStatus ? `${t(`st_${p.sheetStatus}`)} (${p.entered})` : "—"}</td>
              <td>{p.sheetStatus ? <Link href={`/admin/exams/sheets/${p.id}`}>{t("exdView")}</Link> : null}</td>
            </tr>
          ))}
        </tbody></table></div>
        <p className="m-0 text-xs text-fg-muted">{t("exdCore")}</p>
      </Card>

      {canPublish && !published ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("exdPassRule")}</h2>
          <p className="m-0 text-xs text-fg-muted">{t("exdPassHint")}</p>
          <ActionForm action={updateExamRulesAction} submitLabel={t("exdSaveRule")}>
            <input type="hidden" name="examId" value={exam.id} />
            <label>{t("exdRule")}<Select name="passRule" defaultValue={exam.passRule}><option value="ALL_SUBJECTS">{t("exdPassAllShort")}</option><option value="CORE_ONLY">{t("exmPassCore")}</option></Select></label>
          </ActionForm>
          {!draft ? (<>
            <h3 className="m-0 text-sm font-semibold">{t("exdOverrideTitle")}</h3>
            {d.overrides.length ? <ul className={plainList}>{d.overrides.map((o) => <li key={o.studentId}>{o.student}: {o.reason}
              <ActionForm action={setPassOverrideAction} submitLabel={t("exdRemove")} className={inlineForm}><input type="hidden" name="examId" value={exam.id} /><input type="hidden" name="studentId" value={o.studentId} /><input type="hidden" name="remove" value="1" /><input type="hidden" name="reason" value="Removing the earlier decision" /></ActionForm></li>)}</ul> : null}
            <ActionForm action={setPassOverrideAction} submitLabel={t("exdPassStudent")}>
              <input type="hidden" name="examId" value={exam.id} />
              <label>{t("stuStudent")}<Select name="studentId" required>{d.students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></label>
              <label>{t("apvReason")}<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
            </ActionForm>
          </>) : null}
        </Card>
      ) : null}

      {canPublish && exam.status === "APPROVED" ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("exdPublish")}</h2>
          <p className="m-0 text-xs text-fg-muted">{t("exdPublishHint")}</p>
          <ActionForm action={publishExamAction} submitLabel={t("exdPublish")}><input type="hidden" name="examId" value={exam.id} /></ActionForm>
        </Card>
      ) : null}

      {corrections.length ? <Notice tone="hint">{t("exdCorrWaiting", { n: corrections.length })} <Link href="/admin/exams/approvals">{t("exdReview")}</Link></Notice> : null}
    </>
  );
}
