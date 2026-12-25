import { can, PATTERN_IDS } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { listPapers, listTemplates, paperChoices } from "@/server/papers";
import { archiveTemplateAction, createPaperAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PapersPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const t = makeT(await getMessages());
  const canWrite = can(actor.role, "papers:write");
  const [papers, choices, templates] = await Promise.all([listPapers(actor), canWrite ? paperChoices(actor) : Promise.resolve(null), listTemplates(actor)]);
  const manage = can(actor.role, "papers:template");
  return (
    <>
      <PageHeading title="Question papers" description="Write, check the marks, review and approve. Printing is allowed only for approved papers." />
      <p className="mb-3 mt-0 text-sm"><Link className="font-semibold text-brand" href="/admin/papers/bank">Question bank</Link></p>
      {choices ? (
        <Card className="mb-4">
          <ActionForm action={createPaperAction} submitLabel="Create paper" className="grid gap-3 md:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">Class<Select name="gradeLevelId" required><option value="">Choose…</option>{choices.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></label>
            <label className="grid gap-1 text-sm font-medium">Subject<Select name="subjectId" required><option value="">Choose…</option>{choices.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
            <label className="grid gap-1 text-sm font-medium">Language<Select name="lang" defaultValue="bn"><option value="bn">Bangla</option><option value="en">English</option><option value="ar">Arabic</option></Select></label>
            <label className="grid gap-1 text-sm font-medium">Layout<Select name="layout" defaultValue="WRITTEN"><option value="WRITTEN">Written</option><option value="ORAL">Oral</option></Select></label>
            {templates.length ? <label className="grid gap-1 text-sm font-medium md:col-span-4">School template (sets language, layout, time, marks and sections)<Select name="templateId" defaultValue=""><option value="">None: start empty</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.lang} · {t.fullMarks} marks · {t.sections} sections</option>)}</Select></label> : null}
            <label className="grid gap-1 text-sm font-medium md:col-span-4">{t("ppPattern")}<Select name="patternId" defaultValue=""><option value="">{t("ppPatternNone")}</option><option value="auto">{t("ppPatternAuto")}</option>{PATTERN_IDS.map((id) => <option key={id} value={id}>{t(`patName_${id}`)}</option>)}</Select></label>
            <label className="grid gap-1 text-sm font-medium md:col-span-2">Exam name<Input name="examName" required maxLength={200} /></label>
            <label className="grid gap-1 text-sm font-medium">Minutes<Input name="durationMinutes" type="number" min={0} max={600} defaultValue={150} required /></label>
            <label className="grid gap-1 text-sm font-medium">Full marks<Input name="fullMarks" type="number" min={1} max={1000} defaultValue={100} required /></label>
          </ActionForm>
        </Card>
      ) : null}
      {manage && templates.length ? (
        <Card className="mb-4">
          <p className="m-0 mb-2 text-sm font-semibold">School templates</p>
          <ul className="m-0 grid list-none gap-2 p-0">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{t.name} <span className="text-fg-muted">· {t.fullMarks} marks · {t.sections} sections</span></span>
                <ActionForm action={archiveTemplateAction} submitLabel="Remove" className="flex"><input type="hidden" name="id" value={t.id} /></ActionForm>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        {papers.length ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {papers.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <Link className="font-semibold text-brand" href={`/admin/papers/${p.id}`}>{p.className} · {p.subjectName} · {p.examName}</Link>
                <span className="flex items-center gap-2 text-fg-muted">{p.fullMarks} marks <Badge>{p.status}</Badge></span>
              </li>
            ))}
          </ul>
        ) : <p className="m-0 text-sm text-fg-muted">No papers yet.</p>}
      </Card>
    </>
  );
}
