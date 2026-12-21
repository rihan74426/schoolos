import Link from "next/link";
import { notFound } from "next/navigation";
import { connectDb } from "@schoolos/db";
import { PageHeading } from "@/components/admin/page-heading";
import { PrintButton } from "@/components/admin/print-button";
import { TimetableGrid } from "@/components/admin/timetable-grid";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/server/auth";
import { getRoomSchedule } from "@/server/room-schedule";

export const dynamic = "force-dynamic";

/** One room's week this year: who uses it in each period. Read-only and printable. */
export default async function RoomSchedulePage({ params }: { params: Promise<{ roomId: string }> }) {
  const actor = await requirePermission("rooms:read");
  const { roomId } = await params;
  await connectDb();
  const r = await getRoomSchedule(actor, roomId);
  if (!r) notFound();
  const used = new Set(r.slots.map((s) => `${s.weekday}:${s.period}`)).size;
  const total = r.shape.weekdays.length * r.shape.periods;
  return (
    <>
      <PageHeading title={`${r.room.name}: সাপ্তাহিক রুটিন`} description={`আসন ${r.room.capacity}। ${total} টি ঘরের মধ্যে ${used} টিতে ব্যবহৃত, ${total - used} টি ফাঁকা।`} />
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/admin/rooms" className="text-sm font-semibold text-brand">← কক্ষের তালিকা</Link>
        <PrintButton label="প্রিন্ট" />
      </div>
      <Card><TimetableGrid shape={r.shape} slots={r.slots.map((s) => ({ weekday: s.weekday, period: s.period, subject: s.subject, section: s.section }))} labels={{ period: "পিরিয়ড", weekdays: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহস্পতি", "শুক্র", "শনি"] }} /></Card>
    </>
  );
}
