import { connectDb } from "@schoolos/db";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth";
import { getCalendarPage } from "@/server/holidays";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";
import { addHolidayAction, removeHolidayAction } from "./actions";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["calSun", "calMon", "calTue", "calWed", "calThu", "calFri", "calSat"] as const;

export default async function CalendarPage() {
  const actor = await requirePermission("calendar:read");
  const t = makeT(await getMessages());
  await connectDb();
  const p = await getCalendarPage(actor);
  if (!p) return <PageHeading title={t("calTitle")} description="" />;
  const week = p.weekendDays.length ? p.weekendDays.map((d) => t(WEEKDAYS[d])).join(", ") : t("calNoWeekly");
  const rows = (past: boolean) => p.holidays.filter((h) => h.past === past);
  const list = (past: boolean) => rows(past).map((h) => (
    <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm first:border-t-0">
      <span><b>{h.title}</b> <span className="text-fg-muted">{h.from === h.to ? h.from : `${h.from} → ${h.to}`} · {t("calDays", { n: h.days })}</span></span>
      {p.canSet ? (
        <ActionForm action={removeHolidayAction} submitLabel={t("calRemove")} confirm={t("calConfirmRemove", { title: h.title })}>
          <input type="hidden" name="id" value={h.id} />
        </ActionForm>
      ) : null}
    </li>
  ));
  return (
    <>
      <PageHeading title={t("calTitle")} description={t("calDesc")} />
      <Card className="mb-4">
        <p className="m-0 text-sm">{t("calWeekly", { days: week })}</p>
        <p className="m-0 mt-1 text-xs text-fg-muted">{p.todayClosed ? t("calTodayClosed") : t("calTodayOpen")} · {t("calUsedFor")}</p>
      </Card>
      {p.canSet ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("calAddTitle")}</h2>
          <ActionForm action={addHolidayAction} submitLabel={t("calAdd")}>
            <Input name="title" placeholder={t("calPhTitle")} required minLength={2} maxLength={80} aria-label={t("calName")} />
            <Input name="from" type="date" required aria-label={t("calFrom")} />
            <Input name="to" type="date" aria-label={t("calTo")} />
          </ActionForm>
          <p className="mb-0 mt-2 text-xs text-fg-muted">{t("calToHint")}</p>
        </Card>
      ) : null}
      <Card className="mb-4">
        <h2 className="m-0 mb-2 text-base font-semibold">{t("calUpcoming")}</h2>
        {rows(false).length ? <ul className="m-0 list-none p-0">{list(false)}</ul> : <p className="m-0 text-sm text-fg-muted">{t("calNone")}</p>}
      </Card>
      {rows(true).length ? (
        <Card className="mb-4">
          <h2 className="m-0 mb-2 text-base font-semibold">{t("calPast")}</h2>
          <ul className="m-0 list-none p-0">{list(true)}</ul>
        </Card>
      ) : null}
    </>
  );
}
