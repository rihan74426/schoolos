import { can, PATTERN_IDS } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import Link from "next/link";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PaperCreateFields } from "@/components/admin/paper-create-fields";
import { pick } from "@/lib/client-t";
import { resolveActiveMembership } from "@/server/auth";
import { listPapers, listTemplates, paperChoices } from "@/server/papers";
import { archiveTemplateAction, createPaperAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PapersPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const messages = await getMessages();
  const t = makeT(messages);
  const canWrite = can(actor.role, "papers:write");
  const [papers, choices, templates] = await Promise.all([listPapers(actor), canWrite ? paperChoices(actor) : Promise.resolve(null), listTemplates(actor)]);
  const manage = can(actor.role, "papers:template");
  return (
    <>
      <PageHeading title={t("pplTitle")} description={t("pplDesc")} />
      <div className="mb-4 flex justify-end">
        <Button asChild variant="secondary"><Link href="/admin/papers/bank">{t("pplBank")}</Link></Button>
      </div>
      {choices ? (
        <Card className="mb-4">
          {choices.levels.length && choices.subjects.length ? (
            <details open={papers.length === 0}>
              <summary className="min-h-tap cursor-pointer rounded-[10px] text-base font-semibold text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">{t("pplCreate")}</summary>
              <ActionForm action={createPaperAction} submitLabel={t("pplCreate")} className="mt-3 grid max-w-3xl gap-4">
                <PaperCreateFields choices={choices} labels={{ ...pick(messages, "ppl"), ...pick(messages, "ppPattern") }}
                  patterns={PATTERN_IDS.map((id: string) => ({ id, label: t(`patName_${id}`) }))}
                  templates={templates.map((x) => ({ id: x.id, label: t("pplTemplateLine", { name: x.name, lang: t(x.lang === "ar" ? "pplArabic" : x.lang === "en" ? "pplEnglish" : "pplBangla"), marks: x.fullMarks, sections: x.sections }) }))} />
              </ActionForm>
            </details>
          ) : <p className="m-0 text-sm text-fg-muted">{t("pplNoChoices")}</p>}
        </Card>
      ) : null}
      <Card>
        <h2 className="m-0 text-base font-semibold">{t("pplRecent")}</h2>
        {papers.length ? (
          <ul className="m-0 list-none divide-y divide-line p-0">
            {papers.map((p) => (
              <li key={p.id}>
                <Link href={`/admin/papers/${p.id}`} prefetch={false} className="grid min-h-tap gap-2 rounded-[10px] px-2 py-3 text-start hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand sm:grid-cols-[1fr_auto] sm:items-center">
                  <span className="grid min-w-0 gap-1">
                    <span className="break-words font-semibold text-brand">{p.examName}</span>
                    <span className="break-words text-sm text-fg-muted">{p.className} · {p.subjectName} · {t("pplMarks", { n: p.fullMarks })}</span>
                  </span>
                  <span className="justify-self-start sm:justify-self-end"><Badge>{t(`ppSt_${p.status}`)}</Badge></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="m-0 text-sm text-fg-muted">{t("pplNone")}</p>}
      </Card>
      {manage && templates.length ? (
        <Card className="mt-4">
          <details>
            <summary className="min-h-tap cursor-pointer text-sm font-semibold">{t("pplTemplates")}</summary>
            <ul className="m-0 mt-3 grid list-none gap-2 p-0">
            {templates.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>{x.name} <span className="text-fg-muted">· {t("pplMarks", { n: x.fullMarks })} · {x.sections}</span></span>
                <ActionForm action={archiveTemplateAction} submitLabel={t("pplRemove")} variant="secondary" className="flex"><input type="hidden" name="id" value={x.id} /></ActionForm>
              </li>
            ))}
            </ul>
          </details>
        </Card>
      ) : null}
    </>
  );
}
