import { can } from "@schoolos/core";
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
  const heading = <PageHeading title={t("schTitle")} description={t("schDesc")} />;

  // Teachers see their own week. Everyone else with structure:read picks a section.
  if (actor.role === "TEACHER") {
    const mine = await getMyTimetable(actor);
    return <>{heading}<Card>{mine.slots.length ? <><TimetableGrid shape={mine.shape} slots={mine.slots} labels={{ period: t("gPeriod"), weekdays: [0, 1, 2, 3, 4, 5, 6].map((d) => t(`gWeekday${d}`)) }} /><p className="mb-0 mt-3 text-sm"><a className="font-semibold text-brand" href="/admin/academics/schedule/teacher-pdf">{t("schDownloadMine")}</a></p></> : <p className="m-0 text-sm text-fg-muted">{t("schNoneMine")}</p>}</Card></>;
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
          <label className="grid gap-1 text-sm font-medium text-fg">{t("schSection")}
            <Select name="section" defaultValue={chosen}>
              <option value="">{t("schChoose")}</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </label>
          <Button type="submit">{t("schOpen")}</Button>
        </form>
      </Card>
      <Card className="mb-4">
        <h2 className="m-0 text-base font-semibold">{t("schPrintTitle")}</h2>
        <form method="get" className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium text-fg">{t("schClassStudent")}
            <Select name="section" defaultValue="all"><option value="all">{t("schAllClasses")}</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">{t("schDeptLabel")}
            <Select name="department" defaultValue="all"><option value="all">{t("schAllDepts")}</option>{departments.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">{t("schLogo")}
            <Select name="logo" defaultValue=""><option value="">{t("schLogoDefault")}</option><option value="top">{t("schLogoTop")}</option><option value="watermark">{t("schLogoWatermark")}</option><option value="both">{t("schLogoBoth")}</option><option value="none">{t("schLogoNone")}</option></Select>
          </label>
          <label className="grid gap-1 text-sm font-medium text-fg">{t("schEffect")}<Input type="date" name="effect" /></label>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="submit" formAction="/admin/academics/schedule/class-pdf" variant="secondary">{t("schBtnStudent")}</Button>
            <Button type="submit" formAction="/admin/academics/schedule/teacher-pdf" variant="secondary">{t("schBtnTeachers")}</Button>
            {canEdit ? <Button type="submit" formAction="/admin/academics/schedule/department-pdf" variant="secondary">{t("schBtnDept")}</Button> : null}
          </div>
        </form>
      </Card>
      {cal && policyDoc ? (
        <Card className="mb-4">
          <h2 className="m-0 text-base font-semibold">{t("schPeriodsTitle")}</h2>
          <ActionForm action={saveCalendarAction} submitLabel={t("schSavePeriods")}>
            <input type="hidden" name="version" value={policyDoc.version} />
            <label>{t("schPeriodsPerDay")}<Input type="number" name="periodsPerDay" min={1} max={12} defaultValue={cal.periodsPerDay ?? 7} required /></label>
            <label className="wide">{t("schPeriodTimes")}<Textarea name="periodTimes" rows={4} defaultValue={(cal.periodTimes ?? []).join("\n")} placeholder="8.00-8.40" /></label>
          </ActionForm>
        </Card>
      ) : null}
      {tt ? (
        <>
          <Card className="mb-4"><TimetableGrid shape={tt.shape} slots={tt.slots} labels={{ period: t("gPeriod"), weekdays: [0, 1, 2, 3, 4, 5, 6].map((d) => t(`gWeekday${d}`)) }} /></Card>
          {canEdit ? (
            <>
              <Card className="mb-4">
                <h2 className="m-0 text-base font-semibold">{t("schSetTitle")}</h2>
                {choices.length === 0 ? <p className="m-0 text-sm text-fg-muted">{t("schNeedAssign")}</p> : (
                  <ActionForm action={setSlotAction} submitLabel={t("schSavePeriod")}>
                    <input type="hidden" name="sectionId" value={chosen} />
                    <label>{t("schDay")}
                      <Select name="weekday" required>{tt.shape.weekdays.map((d) => <option key={d} value={d}>{t(`gWeekday${d}`)}</option>)}</Select>
                    </label>
                    <label>{t("schPeriod")}
                      <Select name="period" required>{Array.from({ length: tt.shape.periods }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</Select>
                    </label>
                    <label className="wide">{t("schSubjectTeacher")}
                      <Select name="choice" required>{choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>
                    </label>
                    <label className="wide">{t("schedRoomLabel")}
                      <Select name="roomId"><option value="">{t("schedRoomOwn")}</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>
                    </label>
                    <label className="wide flex items-center gap-2"><input type="checkbox" name="joint" /> {t("schJoint")}</label>
                  </ActionForm>
                )}
              </Card>
              <Card>
                <h2 className="m-0 text-base font-semibold">{t("schClearTitle")}</h2>
                <ActionForm action={clearSlotAction} submitLabel={t("schClearBtn")}>
                  <input type="hidden" name="sectionId" value={chosen} />
                  <label>{t("schDay")}
                    <Select name="weekday" required>{tt.shape.weekdays.map((d) => <option key={d} value={d}>{t(`gWeekday${d}`)}</option>)}</Select>
                  </label>
                  <label>{t("schPeriod")}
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
