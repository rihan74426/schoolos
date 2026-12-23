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
import { getMyTimetable, getSectionTimetable, roomChoices, sectionChoices } from "@/server/timetable";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getInstitutionPolicy } from "@/server/policy";
import { routineDepartments } from "@/server/routine-documents";
import { clearSlotAction, saveCalendarAction, setSlotAction } from "./actions";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function SchedulePage(props: { searchParams: Promise<{ section?: string }> }) {
  const { section } = await props.searchParams;
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const canEdit = can(actor.role, "timetable:write");
  const heading = <PageHeading title="Timetable" description="Weekly class periods. Teachers are limited to their own assignments." />;

  // Teachers see their own week. Everyone else with structure:read picks a section.
  if (actor.role === "TEACHER") {
    const mine = await getMyTimetable(actor);
    return <>{heading}<Card>{mine.slots.length ? <><TimetableGrid shape={mine.shape} slots={mine.slots} /><p className="mb-0 mt-3 text-sm"><a className="font-semibold text-brand" href="/admin/academics/schedule/teacher-pdf">Download my routine (PDF)</a></p></> : <p className="m-0 text-sm text-fg-muted">No periods are scheduled for you yet.</p>}</Card></>;
  }

  const sections = await listCurrentSections(actor);
  const [departments, policyDoc] = await Promise.all([routineDepartments(actor.institutionId), can(actor.role, "settings:write") ? getInstitutionPolicy(actor.institutionId) : Promise.resolve(null)]);
  const cal = (policyDoc?.policy as { calendar?: { periodsPerDay?: number; periodTimes?: string[] } } | undefined)?.calendar;
  const chosen = sections.find((s) => s.id === section)?.id ?? "";
  const [tt, choices, rooms] = chosen ? await Promise.all([getSectionTimetable(actor.institutionId, chosen), canEdit ? sectionChoices(actor.institutionId, chosen) : Promise.resolve([]), canEdit ? roomChoices(actor.institutionId) : Promise.resolve([])]) : [null, [], []];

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
      </Card>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">Print routines (PDF)</h2>
        <form method="get" className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium text-fg">Class (student routine)
            <Select name="section" defaultValue="all"><option value="all">All classes</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">Department (teachers and master)
            <Select name="department" defaultValue="all"><option value="all">All departments</option>{departments.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">Logo
            <Select name="logo" defaultValue=""><option value="">School default</option><option value="top">Top</option><option value="watermark">Watermark</option><option value="both">Top and watermark</option><option value="none">None</option></Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">Effect from (optional)<Input type="date" name="effect" /></label>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="submit" formAction="/admin/academics/schedule/class-pdf" variant="secondary">Student routine</Button>
            <Button type="submit" formAction="/admin/academics/schedule/teacher-pdf" variant="secondary">Teachers, all together</Button>
            {canEdit ? <Button type="submit" formAction="/admin/academics/schedule/department-pdf" variant="secondary">Department master</Button> : null}
          </div>
        </form>
      </Card>
      {cal && policyDoc ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">Periods and times</h2>
          <ActionForm action={saveCalendarAction} submitLabel="Save periods">
            <input type="hidden" name="version" value={policyDoc.version} />
            <label>Periods per day<Input type="number" name="periodsPerDay" min={1} max={12} defaultValue={cal.periodsPerDay ?? 7} required /></label>
            <label className="wide">Period times, one per line (optional)<Textarea name="periodTimes" rows={4} defaultValue={(cal.periodTimes ?? []).join("\n")} placeholder="8.00-8.40" /></label>
          </ActionForm>
        </Card>
      ) : null}
      {tt ? (
        <>
          <Card className="mb-4"><TimetableGrid shape={tt.shape} slots={tt.slots} /></Card>
          {canEdit ? (
            <>
              <Card className="mb-4">
                <h2 className="m-0 text-base font-semibold">Set a period</h2>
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
                    <label className="wide">{t("schedRoomLabel")}
                      <Select name="roomId"><option value="">{t("schedRoomOwn")}</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>
                    </label>
                    <label className="wide flex items-center gap-2"><input type="checkbox" name="joint" /> Joint class: this teacher takes this subject with another section at the same time</label>
                  </ActionForm>
                )}
              </Card>
              <Card>
                <h2 className="m-0 text-base font-semibold">Clear a period</h2>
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
