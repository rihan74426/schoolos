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
import { approveSheetAction, decideCorrectionAction, returnSheetAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const heading = <PageHeading title="Approvals" description="Review submitted mark sheets and result corrections." />;
  if (!can(actor.role, "exams:approve")) return <>{heading}<Card className="mb-4"><p className="m-0 text-sm text-fg-muted">Your role cannot approve marks.</p></Card></>;
  const [queue, corrections] = await Promise.all([approvalQueue(actor.institutionId), listCorrections(actor)]);
  const canDecide = can(actor.role, "exams:publish");
  const val = (v: { status: string; marks?: number | null }) => (v.status === "PRESENT" ? String(v.marks) : v.status.toLowerCase());
  return (
    <>
      {heading}
      <p><Link href="/admin/exams">← Exams</Link></p>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Mark sheets waiting</h2>
        {queue.length ? queue.map((q) => (
          <div key={q.assessmentId} className="grid gap-2 border-b border-border py-3.5 last:border-b-0">
            <strong>{q.exam} · {q.subject} · {q.section}</strong> <span className="m-0 text-xs text-fg-muted">{q.entered} students · <Link href={`/admin/exams/sheets/${q.assessmentId}`}>Review marks</Link></span>
            <ActionForm action={approveSheetAction} submitLabel="Approve"><input type="hidden" name="assessmentId" value={q.assessmentId} /></ActionForm>
            <ActionForm action={returnSheetAction} submitLabel="Send back">
              <input type="hidden" name="assessmentId" value={q.assessmentId} />
              <label>Reason (10+ characters)<Textarea name="reason" rows={2} required minLength={10} maxLength={300} /></label>
            </ActionForm>
          </div>
        )) : <EmptyState title="Nothing waiting." />}
      </Card>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Corrections to published results</h2>
        {corrections.length ? corrections.map((c) => (
          <div key={c.id} className="grid gap-2 border-b border-border py-3.5 last:border-b-0">
            <strong>{c.exam} · {c.subject} · {c.student}</strong>
            <p>{val(c.before)} → {val(c.after)} (full marks {c.maxMarks}). Reason: {c.reason}</p>
            {canDecide ? (<>
              <ActionForm action={decideCorrectionAction} submitLabel="Approve and publish new version"><input type="hidden" name="correctionId" value={c.id} /><input type="hidden" name="decision" value="approve" /></ActionForm>
              <ActionForm action={decideCorrectionAction} submitLabel="Reject">
                <input type="hidden" name="correctionId" value={c.id} /><input type="hidden" name="decision" value="reject" />
                <label>Reason for rejecting (10+ characters)<Textarea name="note" rows={2} required minLength={10} maxLength={300} /></label>
              </ActionForm>
            </>) : <p className="m-0 text-xs text-fg-muted">Leadership decides corrections.</p>}
          </div>
        )) : <EmptyState title="No corrections waiting." />}
      </Card>
    </>
  );
}
