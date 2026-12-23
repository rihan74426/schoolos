import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { PaperEditor } from "@/components/admin/paper-editor";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { getPaper } from "@/server/papers";
import { listBank } from "@/server/question-bank";
import { approvePaperAction, bankPaperAction, clonePaperAction, deletePaperAction, returnPaperAction, saveTemplateAction, savePaperAction, submitPaperAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PaperPage(props: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const r = await getPaper(actor, paperId);
  if (!r) notFound();
  const { paper, writable, check } = r;
  const bank = writable ? await listBank(actor, { gradeLevelId: String(paper.gradeLevelId), subjectId: String(paper.subjectId) }) : [];
  const approver = can(actor.role, "papers:approve");
  const idField = <input type="hidden" name="id" value={paperId} />;
  const pdf = `/admin/papers/${paperId}/pdf`;
  return (
    <>
      <PageHeading title={`${r.className} · ${r.subjectName}`} description={`Status: ${paper.status}${paper.returnReason ? ` · Returned: ${paper.returnReason}` : ""}`} />
      <Card className="mb-4">
        {writable ? (
          <ActionForm action={savePaperAction} submitLabel="Save draft" className="grid gap-4">
            <PaperEditor initial={paper.content as never} id={paperId} version={paper.version} writable bank={bank as never} canAi={can(actor.role, "ai:remake")} />
          </ActionForm>
        ) : <PaperEditor initial={paper.content as never} id={paperId} version={paper.version} writable={false} />}
      </Card>
      <Card className="grid gap-3">
        <form method="get" action={pdf} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-medium">Logo
            <Select name="logo" defaultValue=""><option value="">School default</option><option value="top">Top</option><option value="watermark">Watermark</option><option value="both">Both</option><option value="none">None</option></Select>
          </label>
          {paper.status !== "APPROVED" ? <input type="hidden" name="draft" value="1" /> : null}
          <button type="submit" className="text-sm font-semibold text-brand">{paper.status === "APPROVED" ? "Download PDF" : "Preview draft PDF"}</button>
        </form>
        <div className="flex flex-wrap gap-3">
          {can(actor.role, "papers:template") ? <ActionForm action={saveTemplateAction} submitLabel="Save structure as template" className="flex flex-wrap items-end gap-2">{idField}<Input name="name" required minLength={2} maxLength={120} placeholder="Template name" /></ActionForm> : null}
          {paper.status === "DRAFT" && writable ? <ActionForm action={submitPaperAction} submitLabel="Send for review" className="flex">{idField}</ActionForm> : null}
          {paper.status === "REVIEW" && approver && check.ok ? <ActionForm action={approvePaperAction} submitLabel="Approve" className="flex">{idField}</ActionForm> : null}
          {paper.status !== "DRAFT" && approver ? (
            <ActionForm action={returnPaperAction} submitLabel={paper.status === "APPROVED" ? "Reopen" : "Return"} className="flex flex-wrap items-end gap-2">{idField}<Input name="reason" required minLength={5} placeholder="Reason" /></ActionForm>
          ) : null}
          {can(actor.role, "papers:write") ? <ActionForm action={clonePaperAction} submitLabel="Copy as new draft" className="flex">{idField}</ActionForm> : null}
          {paper.status === "APPROVED" && can(actor.role, "papers:write") ? <ActionForm action={bankPaperAction} submitLabel="Add questions to bank" className="flex">{idField}</ActionForm> : null}
          {paper.status === "DRAFT" && writable ? <ActionForm action={deletePaperAction} submitLabel="Delete draft" confirm={t("confirmDeletePaper")} className="flex">{idField}</ActionForm> : null}
        </div>
      </Card>
    </>
  );
}
