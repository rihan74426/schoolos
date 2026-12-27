import Link from "next/link";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/server/auth";
import { promotionOverview } from "@/server/promotion";
import { listUndoablePromotions } from "@/server/promotion-undo";
import { previewRollover } from "@/server/rollover";
import { applyRolloverAction, undoPromotionAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function PromotionPage(props: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await props.searchParams;
  const t = makeT(await getMessages());
  const actor = await requirePermission("promotion:manage");
  await connectDb();
  const o = await promotionOverview(actor, sp.from);
  const fromId = sp.from ?? o.years.find((y) => y.current)?.id ?? o.years[0]?.id ?? "";
  const toId = sp.to && sp.to !== fromId ? sp.to : o.years.find((y) => y.id !== fromId)?.id ?? "";
  const pre = fromId && toId ? await previewRollover(actor, { fromYearId: fromId, toYearId: toId, copyTimetable: true }) : null;
  const undoable = await listUndoablePromotions(actor);
  return (
    <>
      <PageHeading title={t("prmTitle")} description={t("prmDesc")} />
      <Card className="mb-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">{t("prmFrom")}
            <select name="from" defaultValue={fromId}>{o.years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.current ? t("prmCurrent") : ""}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-sm">{t("prmTo")}
            <select name="to" defaultValue={toId}>{o.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
          </label>
          <button type="submit" className="rounded-md border px-3 py-1.5 text-sm">{t("prmShow")}</button>
        </form>
        {o.years.length < 2 ? <p className="mt-3 mb-0 text-sm text-fg-muted">{t("prmNeedYear")}</p> : null}
      </Card>
      {pre && pre.ok ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-1 text-base font-semibold">{t("prmStep1", { to: pre.to, from: pre.from })}</h2>
          <p className="m-0 mb-2 text-sm text-fg-muted">{t("prmStep1Info", { sections: pre.newSections, existing: pre.existingSections, teachers: pre.teacherLinks, slots: pre.timetableSlots })}</p>
          {pre.newSections || pre.teacherLinks || pre.timetableSlots ? (
            <ActionForm action={applyRolloverAction} submitLabel={t("prmCopy")}>
              <input type="hidden" name="fromYearId" value={fromId} /><input type="hidden" name="toYearId" value={toId} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyTeachers" defaultChecked /> {t("prmCopyTeachers")}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyTimetable" defaultChecked /> {t("prmCopyTimetable")}</label>
            </ActionForm>
          ) : <p className="m-0 text-sm">{t("prmNothingCopy")}</p>}
        </Card>
      ) : null}
      <Card className="mb-4">
        {o.sections.length ? (
          <div className="overflow-x-auto"><table><thead><tr><th>{t("prmClass")}</th><th>{t("prmSection")}</th><th>{t("prmWaiting")}</th><th /></tr></thead><tbody>
            {o.sections.map((s) => (
              <tr key={s.id}><td>{s.grade}</td><td>{s.name}</td><td>{s.waiting ? t("prmWaitingN", { n: s.waiting }) : t("prmDone")}</td>
                <td>{s.waiting && toId ? <Link href={`/admin/promotion/${s.id}?from=${fromId}&to=${toId}`}>{t("prmReview")}</Link> : null}</td></tr>
            ))}
          </tbody></table></div>
        ) : <p className="m-0 text-sm text-fg-muted">{t("prmNoSections")}</p>}
      </Card>
      {undoable.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-1 text-base font-semibold">{t("prmUndoHead")}</h2>
          <p className="m-0 mb-2 text-xs text-fg-muted">{t("prmUndoHelp")}</p>
          {undoable.map((u) => (
            <div key={u.id} className="mb-3 rounded-md border p-3">
              <p className="m-0 mb-1 text-sm"><b>{u.section}</b>: {u.fromYear} → {u.toYear}, {u.at} · {Object.entries(u.counts).filter(([, n]) => n).map(([k, n]) => t(`prmCount_${k}`, { n })).join(", ")}</p>
              <ActionForm action={undoPromotionAction} submitLabel={t("prmUndo")}>
                <input type="hidden" name="auditId" value={u.id} />
                <input name="reason" placeholder={t("prmReason")} minLength={10} maxLength={200} required />
              </ActionForm>
            </div>
          ))}
        </Card>
      ) : null}
    </>
  );
}
