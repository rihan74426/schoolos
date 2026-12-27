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
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const actor = await resolveActiveMembership();
  const t = makeT(await getMessages());
  await connectDb();
  const today = todayInDhaka();
  const sections = can(actor.role, "attendance:report") ? await attendanceSections(actor) : [];
  return (
    <>
      <PageHeading title={t("rpTitle")} description={t("rpDesc")} />
      {sections.length ? (
        <Card>
          <CardTitle>{t("rpAttendance")}</CardTitle>
          <form method="get" action="/admin/reports/attendance" className="grid gap-3 md:grid-cols-4 md:items-end">
            <label className="grid gap-1 text-sm font-medium">{t("rpFrom")}<Input type="date" name="from" defaultValue={`${today.slice(0, 8)}01`} max={today} required /></label>
            <label className="grid gap-1 text-sm font-medium">{t("rpTo")}<Input type="date" name="to" defaultValue={today} max={today} required /></label>
            <label className="grid gap-1 text-sm font-medium">{t("rpSection")}<Select name="section" defaultValue=""><option value="">{t("rpAllMine")}</option>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></label>
            <Button type="submit">{t("rpDownload")}</Button>
          </form>
          <p className="mb-0 mt-2 text-xs text-fg-muted">{t("rpNote")}</p>
        </Card>
      ) : <Card><p className="m-0 text-sm text-fg-muted">{t("rpNone")}</p></Card>}
    </>
  );
}
