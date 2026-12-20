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

export const dynamic = "force-dynamic";

export default async function PromotionPage(props: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await props.searchParams;
  const actor = await requirePermission("promotion:manage");
  await connectDb();
  const o = await promotionOverview(actor, sp.from);
  const fromId = sp.from ?? o.years.find((y) => y.current)?.id ?? o.years[0]?.id ?? "";
  const toId = sp.to && sp.to !== fromId ? sp.to : o.years.find((y) => y.id !== fromId)?.id ?? "";
  const pre = fromId && toId ? await previewRollover(actor, { fromYearId: fromId, toYearId: toId, copyTimetable: true }) : null;
  const undoable = await listUndoablePromotions(actor);
  return (
    <>
      <PageHeading title="Year-end promotion" description="Review each section, then move students into the new year. Nothing moves until you apply." />
      <Card className="mb-4">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">Move from
            <select name="from" defaultValue={fromId}>{o.years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.current ? " (current)" : ""}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Move into
            <select name="to" defaultValue={toId}>{o.years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
          </label>
          <button type="submit" className="rounded-md border px-3 py-1.5 text-sm">Show sections</button>
        </form>
        {o.years.length < 2 ? <p className="mt-3 mb-0 text-sm text-fg-muted">Create the new academic year first (Institution setup), with its sections for each class.</p> : null}
      </Card>
      {pre && pre.ok ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-1 text-base font-semibold">Step 1: set up {pre.to} from {pre.from}</h2>
          <p className="m-0 mb-2 text-sm text-fg-muted">{pre.newSections} section(s) to create, {pre.existingSections} already there. {pre.teacherLinks} teacher assignment(s) and {pre.timetableSlots} timetable period(s) can follow. Subjects belong to each class, so they carry over. Students are not moved here.</p>
          {pre.newSections || pre.teacherLinks || pre.timetableSlots ? (
            <ActionForm action={applyRolloverAction} submitLabel="Copy sections and teachers">
              <input type="hidden" name="fromYearId" value={fromId} /><input type="hidden" name="toYearId" value={toId} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyTeachers" defaultChecked /> Also copy teacher assignments (active staff only)</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="copyTimetable" defaultChecked /> Also copy the weekly timetable (a teacher is kept only if assigned in the new year and free at that time)</label>
            </ActionForm>
          ) : <p className="m-0 text-sm">Nothing left to copy.</p>}
        </Card>
      ) : null}
      <Card className="mb-4">
        {o.sections.length ? (
          <div className="overflow-x-auto"><table><thead><tr><th>Class</th><th>Section</th><th>Waiting</th><th /></tr></thead><tbody>
            {o.sections.map((s) => (
              <tr key={s.id}><td>{s.grade}</td><td>{s.name}</td><td>{s.waiting ? `${s.waiting} student(s)` : "Done"}</td>
                <td>{s.waiting && toId ? <Link href={`/admin/promotion/${s.id}?from=${fromId}&to=${toId}`}>Review</Link> : null}</td></tr>
            ))}
          </tbody></table></div>
        ) : <p className="m-0 text-sm text-fg-muted">No sections in that year.</p>}
      </Card>
      {undoable.length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-1 text-base font-semibold">Applied by mistake?</h2>
          <p className="m-0 mb-2 text-xs text-fg-muted">Undo puts a section back as it was. It is refused if a student moved again or attendance was taken in the new section. Every undo is recorded with your reason.</p>
          {undoable.map((u) => (
            <div key={u.id} className="mb-3 rounded-md border p-3">
              <p className="m-0 mb-1 text-sm"><b>{u.section}</b>: {u.fromYear} → {u.toYear}, {u.at} · {Object.entries(u.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(", ")}</p>
              <ActionForm action={undoPromotionAction} submitLabel="Undo this promotion">
                <input type="hidden" name="auditId" value={u.id} />
                <input name="reason" placeholder="Reason (at least 10 characters)" minLength={10} maxLength={200} required />
              </ActionForm>
            </div>
          ))}
        </Card>
      ) : null}
    </>
  );
}
