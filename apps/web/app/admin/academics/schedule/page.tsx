import { can, WEEKDAY_NAMES } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { TimetableGrid } from "@/components/admin/timetable-grid";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { listCurrentSections } from "@/server/students";
import { getMyTimetable, getSectionTimetable, sectionChoices } from "@/server/timetable";
import { clearSlotAction, setSlotAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function SchedulePage(props: { searchParams: Promise<{ section?: string }> }) {
  const { section } = await props.searchParams;
  const actor = await resolveActiveMembership();
  await connectDb();
  const canEdit = can(actor.role, "timetable:write");
  const heading = <PageHeading title="Timetable" description="Weekly class periods. Teachers are limited to their own assignments." />;

  // Teachers see their own week. Everyone else with structure:read picks a section.
  if (actor.role === "TEACHER") {
    const mine = await getMyTimetable(actor);
    return <>{heading}<Card>{mine.slots.length ? <><TimetableGrid shape={mine.shape} slots={mine.slots} /><p className="mb-0 mt-3 text-sm"><a className="font-semibold text-brand" href="/admin/academics/schedule/teacher-pdf">Download my routine (PDF)</a></p></> : <p className="m-0 text-sm text-fg-muted">No periods are scheduled for you yet.</p>}</Card></>;
  }

  const sections = await listCurrentSections(actor);
  const chosen = sections.find((s) => s.id === section)?.id ?? "";
  const [tt, choices] = chosen ? await Promise.all([getSectionTimetable(actor.institutionId, chosen), canEdit ? sectionChoices(actor.institutionId, chosen) : Promise.resolve([])]) : [null, []];

  return (
    <>
      {heading}
      <Card className="mb-4">
        <form method="get" className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
          <label className="grid gap-1 text-sm font-medium text-fg">Section
            <Select name="section" defaultValue={chosen}>
              <option value="">Choose…</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </label>
          <Button type="submit">Open</Button>
        </form>
        <p className="mb-0 mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {chosen ? <a className="font-semibold text-brand" href={`/admin/academics/schedule/class-pdf?section=${chosen}`}>This class (PDF)</a> : null}
          <a className="font-semibold text-brand" href="/admin/academics/schedule/class-pdf?section=all">All classes (PDF)</a>
          <a className="font-semibold text-brand" href="/admin/academics/schedule/teacher-pdf?teacher=all">All teachers (PDF)</a>
        </p>
      </Card>
      {tt ? (
        <>
          <Card className="mb-4"><TimetableGrid shape={tt.shape} slots={tt.slots} /></Card>
          {canEdit ? (
            <>
              <Card className="mb-4">
                <h2>Set a period</h2>
                {choices.length === 0 ? <p className="m-0 text-sm text-fg-muted">Assign teachers to subjects for this section in Settings first.</p> : (
                  <ActionForm action={setSlotAction} submitLabel="Save period">
                    <input type="hidden" name="sectionId" value={chosen} />
                    <label>Day
                      <Select name="weekday" required>{tt.shape.weekdays.map((d) => <option key={d} value={d}>{WEEKDAY_NAMES[d]}</option>)}</Select>
                    </label>
                    <label>Period
                      <Select name="period" required>{Array.from({ length: tt.shape.periods }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</Select>
                    </label>
                    <label className="wide">Subject and teacher
                      <Select name="choice" required>{choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>
                    </label>
                  </ActionForm>
                )}
              </Card>
              <Card>
                <h2>Clear a period</h2>
                <ActionForm action={clearSlotAction} submitLabel="Clear period">
                  <input type="hidden" name="sectionId" value={chosen} />
                  <label>Day
                    <Select name="weekday" required>{tt.shape.weekdays.map((d) => <option key={d} value={d}>{WEEKDAY_NAMES[d]}</option>)}</Select>
                  </label>
                  <label>Period
                    <Select name="period" required>{Array.from({ length: tt.shape.periods }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</Select>
                  </label>
                </ActionForm>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
