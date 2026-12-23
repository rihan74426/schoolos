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
const KIND_LABEL: Record<string, string> = { SABAQ: "Sabaq", SABQI: "Sabqi", MANZIL: "Manzil" };
const ranges = (r: Array<{ para: number; from: number; to: number }>) =>
  r.length ? r.map((x) => `Para ${x.para}, ${x.from === x.to ? `p. ${x.from}` : `pp. ${x.from}–${x.to}`}`).join(" · ") : "Nothing due";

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

  return (
    <>
      <PageHeading title={h.student.name} description={`Roll ${h.student.number} · ${h.progress.pagesMemorized} pages memorized · ${h.progress.completedParas.length} of ${HIFZ_PARAS} paras complete`} />
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href="/admin/hifz">← Hifz</Link>
        {can(actor.role, "student:read") ? <Link href={`/admin/students/${studentId}`}>{t("linkStudentProfile")}</Link> : null}
      </p>

      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Due today</h2>
        <p className="m-0 text-sm"><strong>Sabqi</strong> (last {h.settings.sabqiDays} days, {h.sabqi.pages} pages): {ranges(h.sabqi.ranges)}</p>
        <p className="m-0 mt-1 text-sm"><strong>Manzil</strong> (day {h.manzil.dayIndex} of {h.manzil.cycleDays}, about {h.manzil.perDay} pages a day of {h.manzil.olderPages}): {ranges(h.manzil.ranges)}</p>
      </Card>

      {canWrite ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">Record</h2>
          <ActionForm action={recordEntryAction} submitLabel="Save">
            <input type="hidden" name="studentId" value={h.student.id} />
            <label>Date<Input type="date" name="date" defaultValue={h.today} max={h.today} required /></label>
            <label>Kind
              <Select name="kind" defaultValue="SABAQ">{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            </label>
            <label>Para<Input type="number" name="para" min={1} max={HIFZ_PARAS} defaultValue={h.progress.last?.para ?? 1} required /></label>
            <label>From page<Input type="number" name="fromPage" min={1} max={maxPage} defaultValue={h.progress.last ? Math.min(h.progress.last.page + 1, maxPage) : 1} required /></label>
            <label>To page<Input type="number" name="toPage" min={1} max={maxPage} defaultValue={h.progress.last ? Math.min(h.progress.last.page + 1, maxPage) : 1} required /></label>
            <label>Mistakes (optional)<Input type="number" name="mistakes" min={0} max={200} /></label>
            <label>Quality (optional)
              <Select name="rating" defaultValue=""><option value="">—</option>{HIFZ_RATINGS.map((r) => <option key={r} value={r}>{r[0] + r.slice(1).toLowerCase()}</option>)}</Select>
            </label>
            <label className="wide">Note (optional)<Input name="note" maxLength={300} /></label>
          </ActionForm>
        </Card>
      ) : null}

      <Card>
        <h2 className="m-0 text-base font-semibold">Recent records</h2>
        {h.recent.length === 0 ? <p className="m-0 text-sm text-fg-muted">Nothing recorded yet.</p> : (
          <div className={tableWrap}>
            <table className={dataTable}>
              <thead><tr><th scope="col">Date</th><th scope="col">Kind</th><th scope="col">Where</th><th scope="col">Mistakes</th><th scope="col">Quality</th><th scope="col">Note</th>{canWrite ? <th scope="col" /> : null}</tr></thead>
              <tbody>
                {h.recent.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td><td>{KIND_LABEL[r.kind] ?? r.kind}</td>
                    <td>Para {r.para}, {r.fromPage === r.toPage ? `p. ${r.fromPage}` : `pp. ${r.fromPage}–${r.toPage}`}</td>
                    <td>{r.mistakes ?? "—"}</td><td>{r.rating ? r.rating[0] + r.rating.slice(1).toLowerCase() : "—"}</td><td>{r.note || "—"}</td>
                    {canWrite ? <td><ActionForm action={deleteEntryAction} submitLabel="Delete" confirm={t("confirmDeleteHifz")} className="m-0"><input type="hidden" name="entryId" value={r.id} /></ActionForm></td> : null}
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
