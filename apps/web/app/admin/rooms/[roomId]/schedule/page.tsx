import Link from "next/link";
import { notFound } from "next/navigation";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { PrintButton } from "@/components/admin/print-button";
import { TimetableGrid } from "@/components/admin/timetable-grid";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/server/auth";
import { getRoomSchedule } from "@/server/room-schedule";
import { getMessages } from "@/lib/locale";
import { makeT } from "@/lib/t";

export const dynamic = "force-dynamic";

/** One room's week this year: who uses it in each period. Read-only and printable. */
export default async function RoomSchedulePage({ params }: { params: Promise<{ roomId: string }> }) {
  const actor = await requirePermission("rooms:read");
  const t = makeT(await getMessages());
  const { roomId } = await params;
  await connectDb();
  const r = await getRoomSchedule(actor, roomId);
  if (!r) notFound();
  const used = new Set(r.slots.map((s) => `${s.weekday}:${s.period}`)).size;
  const total = r.shape.weekdays.length * r.shape.periods;
  return (
    <>
      <PageHeading title={t("roomWeekTitle", { room: r.room.name })} description={t("roomUsage", { cap: r.room.capacity, total, used, free: total - used })} />
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/admin/rooms" className="text-sm font-semibold text-brand">{t("roomBackToList")}</Link>
        <PrintButton label={t("printLabel")} />
      </div>
      <Card><TimetableGrid shape={r.shape} slots={r.slots.map((s) => ({ weekday: s.weekday, period: s.period, subject: s.subject, section: s.section }))} labels={{ period: t("gPeriod"), weekdays: [0, 1, 2, 3, 4, 5, 6].map((d) => t(`gWeekday${d}`)) }} /></Card>
    </>
  );
}
