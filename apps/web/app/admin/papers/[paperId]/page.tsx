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
import { pick } from "@/lib/client-t";

export const dynamic = "force-dynamic";

export default async function PaperPage(props: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await props.params;
  const actor = await resolveActiveMembership();
  const messages = await getMessages();
  const t = makeT(messages);
  const labels = { ...pick(messages, "pe"), ...pick(messages, "ppKind_") };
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
      <PageHeading title={`${r.className} · ${r.subjectName}`} description={t("pvStatus", { status: t(`ppSt_${paper.status}`) }) + (paper.returnReason ? t("pvReturned", { reason: paper.returnReason }) : "")} />
      <Card className="mb-4">
        {writable ? (
          <ActionForm action={savePaperAction} submitLabel={t("pvSaveDraft")} className="grid gap-4">
            <PaperEditor initial={paper.content as never} id={paperId} version={paper.version} writable bank={bank as never} canAi={can(actor.role, "ai:remake")} labels={labels} />
          </ActionForm>
        ) : <PaperEditor initial={paper.content as never} id={paperId} version={paper.version} writable={false} labels={labels} />}
      </Card>
      <Card className="grid gap-3">
        <form method="get" action={pdf} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-medium">{t("pvLogo")}
            <Select name="logo" defaultValue=""><option value="">{t("pvLogoDefault")}</option><option value="top">{t("pvLogoTop")}</option><option value="watermark">{t("pvLogoWatermark")}</option><option value="both">{t("pvLogoBoth")}</option><option value="none">{t("pvLogoNone")}</option></Select>
          </label>
          {paper.status !== "APPROVED" ? <input type="hidden" name="draft" value="1" /> : null}
          <button type="submit" className="text-sm font-semibold text-brand">{paper.status === "APPROVED" ? t("pvDownload") : t("pvPreview")}</button>
        </form>
        <div className="flex flex-wrap gap-3">
          {can(actor.role, "papers:template") ? <ActionForm action={saveTemplateAction} submitLabel={t("pvSaveTemplate")} className="flex flex-wrap items-end gap-2">{idField}<Input name="name" required minLength={2} maxLength={120} placeholder={t("pvTemplateName")} /></ActionForm> : null}
          {paper.status === "DRAFT" && writable ? <ActionForm action={submitPaperAction} submitLabel={t("pvSend")} className="flex">{idField}</ActionForm> : null}
          {paper.status === "REVIEW" && approver && check.ok ? <ActionForm action={approvePaperAction} submitLabel={t("pvApprove")} className="flex">{idField}</ActionForm> : null}
          {paper.status !== "DRAFT" && approver ? (
            <ActionForm action={returnPaperAction} submitLabel={paper.status === "APPROVED" ? t("pvReopen") : t("pvReturn")} className="flex flex-wrap items-end gap-2">{idField}<Input name="reason" required minLength={5} placeholder={t("pvReason")} /></ActionForm>
          ) : null}
          {can(actor.role, "papers:write") ? <ActionForm action={clonePaperAction} submitLabel={t("pvClone")} className="flex">{idField}</ActionForm> : null}
          {paper.status === "APPROVED" && can(actor.role, "papers:write") ? <ActionForm action={bankPaperAction} submitLabel={t("pvToBank")} className="flex">{idField}</ActionForm> : null}
          {paper.status === "DRAFT" && writable ? <ActionForm action={deletePaperAction} submitLabel={t("pvDelete")} confirm={t("confirmDeletePaper")} className="flex">{idField}</ActionForm> : null}
        </div>
      </Card>
    </>
  );
}
