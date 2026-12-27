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
      <PageHeading title={t("pplTitle")} description={t("pplDesc")} />
      <p className="mb-3 mt-0 text-sm"><Link className="font-semibold text-brand" href="/admin/papers/bank">{t("pplBank")}</Link></p>
      {choices ? (
        <Card className="mb-4">
          <ActionForm action={createPaperAction} submitLabel={t("pplCreate")} className="grid gap-3 md:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">{t("pplClass")}<Select name="gradeLevelId" required><option value="">{t("pplChoose")}</option>{choices.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></label>
            <label className="grid gap-1 text-sm font-medium">{t("pplSubject")}<Select name="subjectId" required><option value="">{t("pplChoose")}</option>{choices.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
            <label className="grid gap-1 text-sm font-medium">{t("pplLanguage")}<Select name="lang" defaultValue="bn"><option value="bn">{t("pplBangla")}</option><option value="en">{t("pplEnglish")}</option><option value="ar">{t("pplArabic")}</option></Select></label>
            <label className="grid gap-1 text-sm font-medium">{t("pplLayout")}<Select name="layout" defaultValue="WRITTEN"><option value="WRITTEN">{t("pplWritten")}</option><option value="ORAL">{t("pplOral")}</option></Select></label>
            {templates.length ? <label className="grid gap-1 text-sm font-medium md:col-span-4">{t("pplTemplate")}<Select name="templateId" defaultValue=""><option value="">{t("pplNoTemplate")}</option>{templates.map((x) => <option key={x.id} value={x.id}>{t("pplTemplateLine", { name: x.name, lang: x.lang, marks: x.fullMarks, sections: x.sections })}</option>)}</Select></label> : null}
            <label className="grid gap-1 text-sm font-medium md:col-span-4">{t("ppPattern")}<Select name="patternId" defaultValue=""><option value="">{t("ppPatternNone")}</option><option value="auto">{t("ppPatternAuto")}</option>{PATTERN_IDS.map((id) => <option key={id} value={id}>{t(`patName_${id}`)}</option>)}</Select></label>
            <label className="grid gap-1 text-sm font-medium md:col-span-2">{t("pplExamName")}<Input name="examName" required maxLength={200} /></label>
            <label className="grid gap-1 text-sm font-medium">{t("pplMinutes")}<Input name="durationMinutes" type="number" min={0} max={600} defaultValue={150} required /></label>
            <label className="grid gap-1 text-sm font-medium">{t("pplFullMarks")}<Input name="fullMarks" type="number" min={1} max={1000} defaultValue={100} required /></label>
          </ActionForm>
        </Card>
      ) : null}
      {manage && templates.length ? (
        <Card className="mb-4">
          <p className="m-0 mb-2 text-sm font-semibold">{t("pplTemplates")}</p>
          <ul className="m-0 grid list-none gap-2 p-0">
            {templates.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{x.name} <span className="text-fg-muted">· {t("pplMarks", { n: x.fullMarks })} · {x.sections}</span></span>
                <ActionForm action={archiveTemplateAction} submitLabel={t("pplRemove")} className="flex"><input type="hidden" name="id" value={x.id} /></ActionForm>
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
                <span className="flex items-center gap-2 text-fg-muted">{t("pplMarks", { n: p.fullMarks })} <Badge>{t(`ppSt_${p.status}`)}</Badge></span>
              </li>
            ))}
          </ul>
        ) : <p className="m-0 text-sm text-fg-muted">{t("pplNone")}</p>}
      </Card>
    </>
  );
}
