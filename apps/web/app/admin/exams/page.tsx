import { plainList } from "@/lib/form-classes";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { StatusBadge } from "@/components/admin/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { resolveActiveMembership } from "@/server/auth";
import { listExams, mySheets } from "@/server/exams";
import { createExamAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function ExamsPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const t = makeT(await getMessages());
  const heading = <PageHeading title={t("exmTitle")} description={t("exmSub")} />;
  if (!can(actor.role, "exams:read")) return <>{heading}<Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("exmNoAccess")}</p></Card></>;
  const [{ exams, years, levels }, mine] = await Promise.all([listExams(actor), mySheets(actor)]);
  return (
    <>
      {heading}
      {mine.length ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("exmMarksToEnter")}</h2>
          <ul className={plainList}>{mine.map((m) => <li key={m.assessmentId}><Link href={`/admin/exams/sheets/${m.assessmentId}`}>{m.exam} · {m.subject} · {m.section}</Link>{m.returnReason ? <span className="text-err">{" "}{t("exmSentBack", { reason: m.returnReason })}</span> : null} <span className="m-0 text-xs text-fg-muted">{t("exmEntered", { n: m.entered })}</span></li>)}</ul>
        </Card>
      ) : null}
      <p><Link href="/admin/exams/verify">{t("avLink")}</Link></p>
      {can(actor.role, "exams:approve") ? <p><Link href="/admin/exams/approvals">{t("exmQueueLink")}</Link></p> : null}
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("exmExams")}</h2>
        {exams.length ? (
          <div className="overflow-x-auto"><table className="table-cards"><thead><tr><th>{t("exmExam")}</th><th>{t("exmClass")}</th><th>{t("exmYear")}</th><th>{t("exmStatus")}</th><th /></tr></thead><tbody>
            {exams.map((e) => <tr key={e.id}><td data-label={t("exmExam")}><strong>{e.name}</strong>{e.term ? ` · ${e.term}` : ""}</td><td data-label={t("exmClass")}>{e.level}</td><td data-label={t("exmYear")}>{e.year}</td><td data-label={t("exmStatus")}><StatusBadge status={e.status} />{e.resultVersion > 1 ? ` v${e.resultVersion}` : ""}</td><td data-label=""><Link className="font-semibold text-brand" href={`/admin/exams/${e.id}`}>{t("exmOpen")}</Link></td></tr>)}
          </tbody></table></div>
        ) : <EmptyState title={t("exmNone")}>{t("exmNoneHint")}</EmptyState>}
      </Card>
      {can(actor.role, "exams:write") ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("exmNew")}</h2>
          <p className="m-0 text-xs text-fg-muted">{t("exmNewHint")}</p>
          <ActionForm action={createExamAction} submitLabel={t("exmCreate")}>
            <label>{t("exmName")}<Input name="name" required maxLength={60} placeholder={t("exmNamePh")} /></label>
            <label>{t("exmTerm")}<Input name="term" maxLength={40} placeholder={t("exmTermPh")} /></label>
            <label>{t("exmAcademicYear")}<Select name="academicYearId" required>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select></label>
            <label>{t("exmClass")}<Select name="gradeLevelId" required>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></label>
            <label>{t("exmPassRule")}<Select name="passRule"><option value="ALL_SUBJECTS">{t("exmPassAll")}</option><option value="CORE_ONLY">{t("exmPassCore")}</option></Select></label>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
