import Link from "next/link";
import { notFound } from "next/navigation";
import { can, HIFZ_PARAS, HIFZ_RATINGS } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { dataTable, tableWrap } from "@/lib/form-classes";
import { resolveActiveMembership } from "@/server/auth";
import { getStudentHifz } from "@/server/hifz";
import { deleteEntryAction, recordEntryAction } from "../actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";
const KINDS = ["SABAQ", "SABQI", "MANZIL"] as const;

export default async function HifzStudentPage(props: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await props.params;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  if (!can(actor.role, "hifz:read")) notFound();
  const h = await getStudentHifz(actor, studentId);
  if (!h) notFound();
  const canWrite = can(actor.role, "hifz:write");
  const maxPage = h.settings.pagesPerPara;
  const ranges = (r: Array<{ para: number; from: number; to: number }>) =>
    r.length ? r.map((x) => (x.from === x.to ? t("hzParaPage", { para: x.para, page: x.from }) : t("hzParaPages", { para: x.para, from: x.from, to: x.to }))).join(" · ") : t("hzNothingDue");
  const rating = (r: string) => t(`hzRating_${r}`);

  return (
    <>
      <PageHeading title={h.student.name} description={t("hzStudentDesc", { roll: h.student.number, pages: h.progress.pagesMemorized, done: h.progress.completedParas.length, total: HIFZ_PARAS })} />
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href="/admin/hifz">{t("hzBack")}</Link>
        {can(actor.role, "student:read") ? <Link href={`/admin/students/${studentId}`}>{t("linkStudentProfile")}</Link> : null}
      </p>

      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("hzDueToday")}</h2>
        <p className="m-0 text-sm"><strong>{t("hzKind_SABQI")}</strong> {t("hzSabqiDue", { days: h.settings.sabqiDays, pages: h.sabqi.pages, ranges: ranges(h.sabqi.ranges) })}</p>
        <p className="m-0 mt-1 text-sm"><strong>{t("hzKind_MANZIL")}</strong> {t("hzManzilDue", { day: h.manzil.dayIndex, cycle: h.manzil.cycleDays, perDay: h.manzil.perDay, older: h.manzil.olderPages, ranges: ranges(h.manzil.ranges) })}</p>
      </Card>

      {canWrite ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("hzRecord")}</h2>
          <ActionForm action={recordEntryAction} submitLabel={t("hzSaveEntry")}>
            <input type="hidden" name="studentId" value={h.student.id} />
            <label>{t("hzDate")}<Input type="date" name="date" defaultValue={h.today} max={h.today} required /></label>
            <label>{t("hzKind")}
              <Select name="kind" defaultValue="SABAQ">{KINDS.map((k) => <option key={k} value={k}>{t(`hzKind_${k}`)}</option>)}</Select>
            </label>
            <label>{t("hzPara")}<Input type="number" name="para" min={1} max={HIFZ_PARAS} defaultValue={h.progress.last?.para ?? 1} required /></label>
            <label>{t("hzFromPage")}<Input type="number" name="fromPage" min={1} max={maxPage} defaultValue={h.progress.last ? Math.min(h.progress.last.page + 1, maxPage) : 1} required /></label>
            <label>{t("hzToPage")}<Input type="number" name="toPage" min={1} max={maxPage} defaultValue={h.progress.last ? Math.min(h.progress.last.page + 1, maxPage) : 1} required /></label>
            <label>{t("hzMistakes")}<Input type="number" name="mistakes" min={0} max={200} /></label>
            <label>{t("hzQuality")}
              <Select name="rating" defaultValue=""><option value="">—</option>{HIFZ_RATINGS.map((r) => <option key={r} value={r}>{rating(r)}</option>)}</Select>
            </label>
            <label className="wide">{t("hzNote")}<Input name="note" maxLength={300} /></label>
          </ActionForm>
        </Card>
      ) : null}

      <Card>
        <h2 className="m-0 text-base font-semibold">{t("hzRecent")}</h2>
        {h.recent.length === 0 ? <p className="m-0 text-sm text-fg-muted">{t("hzNoRecords")}</p> : (
          <div className={tableWrap}>
            <table className={dataTable}>
              <thead><tr><th scope="col">{t("hzDate")}</th><th scope="col">{t("hzKind")}</th><th scope="col">{t("hzWhere")}</th><th scope="col">{t("hzMistakesCol")}</th><th scope="col">{t("hzQualityCol")}</th><th scope="col">{t("hzNoteCol")}</th>{canWrite ? <th scope="col" /> : null}</tr></thead>
              <tbody>
                {h.recent.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td><td>{t(`hzKind_${r.kind}`)}</td>
                    <td>{r.fromPage === r.toPage ? t("hzParaPage", { para: r.para, page: r.fromPage }) : t("hzParaPages", { para: r.para, from: r.fromPage, to: r.toPage })}</td>
                    <td>{r.mistakes ?? "—"}</td><td>{r.rating ? rating(r.rating) : "—"}</td><td>{r.note || "—"}</td>
                    {canWrite ? <td><ActionForm action={deleteEntryAction} submitLabel={t("hzDelete")} confirm={t("confirmDeleteHifz")} className="m-0"><input type="hidden" name="entryId" value={r.id} /></ActionForm></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
