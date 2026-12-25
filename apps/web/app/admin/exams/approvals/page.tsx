import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { resolveActiveMembership } from "@/server/auth";
import { approvalQueue } from "@/server/exams";
import { listCorrections } from "@/server/results";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { approveSheetAction, decideCorrectionAction, returnSheetAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const t = makeT(await getMessages());
  const heading = <PageHeading title={t("apvTitle")} description={t("apvSub")} />;
  if (!can(actor.role, "exams:approve")) return <>{heading}<Card className="mb-4"><p className="m-0 text-sm text-fg-muted">{t("apvNoAccess")}</p></Card></>;
  const [queue, corrections] = await Promise.all([approvalQueue(actor.institutionId), listCorrections(actor)]);
  const canDecide = can(actor.role, "exams:publish");
  const val = (v: { status: string; marks?: number | null }) => (v.status === "PRESENT" ? String(v.marks) : t(`st_${v.status}`));
  return (
    <>
      {heading}
      <p><Link href="/admin/exams">{t("apvBack")}</Link></p>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("apvWaiting")}</h2>
        {queue.length ? queue.map((q) => (
          <div key={q.assessmentId} className="grid gap-2 border-b border-border py-3.5 last:border-b-0">
            <strong>{q.exam} · {q.subject} · {q.section}</strong> <span className="m-0 text-xs text-fg-muted">{t("apvStudents", { n: q.entered })} · <Link href={`/admin/exams/sheets/${q.assessmentId}`}>{t("apvReview")}</Link></span>
            <ActionForm action={approveSheetAction} submitLabel={t("apvApprove")}><input type="hidden" name="assessmentId" value={q.assessmentId} /></ActionForm>
            <ActionForm action={returnSheetAction} submitLabel={t("apvSendBack")}>
              <input type="hidden" name="assessmentId" value={q.assessmentId} />
              <label>{t("apvReason")}<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
            </ActionForm>
          </div>
        )) : <EmptyState title={t("apvNothing")} />}
      </Card>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("apvCorrections")}</h2>
        {corrections.length ? corrections.map((c) => (
          <div key={c.id} className="grid gap-2 border-b border-border py-3.5 last:border-b-0">
            <strong>{c.exam} · {c.subject} · {c.student}</strong>
            <p>{t("apvChange", { before: val(c.before), after: val(c.after), max: c.maxMarks, reason: c.reason })}</p>
            {canDecide ? (<>
              <ActionForm action={decideCorrectionAction} submitLabel={t("apvApprovePublish")}><input type="hidden" name="correctionId" value={c.id} /><input type="hidden" name="decision" value="approve" /></ActionForm>
              <ActionForm action={decideCorrectionAction} submitLabel={t("apvReject")}>
                <input type="hidden" name="correctionId" value={c.id} /><input type="hidden" name="decision" value="reject" />
                <label>{t("apvRejectReason")}<Textarea name="note" rows={2} required minLength={10} maxLength={300} /></label>
              </ActionForm>
            </>) : <p className="m-0 text-xs text-fg-muted">{t("apvLeadership")}</p>}
          </div>
        )) : <EmptyState title={t("apvNoCorrections")} />}
      </Card>
    </>
  );
}
