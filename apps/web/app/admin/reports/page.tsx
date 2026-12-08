import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { resolveActiveMembership } from "@/server/auth";
import { attendanceSections } from "@/server/attendance";
import { todayInDhaka } from "@/server/dates";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const actor = await resolveActiveMembership();
  await connectDb();
  const today = todayInDhaka();
  const sections = can(actor.role, "attendance:report") ? await attendanceSections(actor) : [];
  return (
    <>
      <PageHeading title="Reports" description="Downloads for attendance. Fee arrears are under Finance." />
      {sections.length ? (
        <Card>
          <CardTitle>Attendance (CSV)</CardTitle>
          <form method="get" action="/admin/reports/attendance" className="grid gap-3 md:grid-cols-4 md:items-end">
            <label className="grid gap-1 text-sm font-medium">From<Input type="date" name="from" defaultValue={`${today.slice(0, 8)}01`} max={today} required /></label>
            <label className="grid gap-1 text-sm font-medium">To<Input type="date" name="to" defaultValue={today} max={today} required /></label>
            <label className="grid gap-1 text-sm font-medium">Section<Select name="section" defaultValue=""><option value="">All my sections</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></label>
            <Button type="submit">Download</Button>
          </form>
          <p className="mb-0 mt-2 text-xs text-fg-muted">Submitted days only, at most 92 days. Counts per student; notes are not included.</p>
        </Card>
      ) : <Card><p className="m-0 text-sm text-fg-muted">No reports available for your role.</p></Card>}
    </>
  );
}
