import { Notice } from "@/components/ui/notice";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { MarksEntry } from "@/components/admin/marks-entry";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { getMarkSheet } from "@/server/exams";
import { requestCorrectionAction } from "../../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { pick } from "@/lib/client-t";

export const dynamic = "force-dynamic";

export default async function SheetPage(props: { params: Promise<{ assessmentId: string }> }) {
  const params = await props.params;
  const actor = await resolveActiveMembership();
  await connectDb();
  const messages = await getMessages();
  const t = makeT(messages);
  const m = await getMarkSheet(actor, params.assessmentId);
  if (!m) return <><PageHeading title={t("shtMarks")} description="" /><Card className="mb-4"><Notice tone="error">{t("shtNotFound")}</Notice></Card></>;
  return (
    <>
      <PageHeading title={`${m.paper.subject} · ${m.paper.section}`} description={t("shtSub", { exam: m.exam.name, max: m.paper.maxMarks, date: m.paper.date ? ` · ${m.paper.date}` : "", status: t(`st_${m.sheet.status}`) })} />
      <p><Link href="/admin/exams">{t("shtBack")}</Link></p>
      {m.sheet.returnReason ? <Notice tone="error">{t("shtSentBack", { reason: m.sheet.returnReason })}</Notice> : null}
      {m.exam.status === "DRAFT" ? <Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("shtDraft")}</p></Card> : (
        <Card className="mb-4">
          <MarksEntry assessmentId={m.paper.id} maxMarks={m.paper.maxMarks} students={m.students.map((s) => ({ ...s, status: s.status as "PRESENT" | "ABSENT" | "EXEMPT" | null }))} canEdit={m.canEdit} labels={pick(messages, "mk")} />
          {!m.canEdit && !m.canCorrect ? <p className="m-0 text-xs text-fg-muted">{t("shtLocked", { status: t(`st_${m.sheet.status}`) })}</p> : null}
        </Card>
      )}
      {m.canCorrect ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("shtRequest")}</h2>
          <p className="m-0 text-xs text-fg-muted">{t("shtRequestHint")}</p>
          <ActionForm action={requestCorrectionAction} submitLabel={t("shtSend")}>
            <input type="hidden" name="assessmentId" value={m.paper.id} />
            <label>{t("stuStudent")}<Select name="studentId" required>{m.students.map((s) => <option key={s.id} value={s.id}>{t("shtNow", { name: s.name, num: s.number, value: s.status === "PRESENT" ? String(s.marks) : s.status ? t(`st_${s.status}`) : "—" })}</option>)}</Select></label>
            <label>{t("shtNewValue")}<Select name="status"><option value="PRESENT">{t("shtMarksOpt")}</option><option value="ABSENT">{t("shtAbsent")}</option><option value="EXEMPT">{t("shtExempt")}</option></Select></label>
            <label>{t("shtMarksIf")}<Input name="marks" inputMode="decimal" /></label>
            <label>{t("apvReason")}<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
