import { cookies } from "next/headers";
import { can } from "@schoolos/core";
import { connectDb } from "@schoolos/db";
import { locales } from "@schoolos/i18n";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeading } from "@/components/admin/page-heading";
import { RoomCard, RoomFields } from "@/components/admin/room-card";
import { EmptyState } from "@/components/ui/empty-state";
import { makeT } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";
import { requirePermission } from "@/server/auth";
import { listCaretakers, listRooms, roomOverview } from "@/server/rooms";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { assignRoomAction, createRoomAction } from "./actions";
import { WEEKDAYS } from "@/lib/weekdays";

export const dynamic = "force-dynamic";

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ retired?: string }> }) {
  const actor = await requirePermission("rooms:read");
  await connectDb();
  const store = await cookies();
  const lang = pickLocale((n) => store.get(n)?.value);
  const t = makeT(locales[lang] as Record<string, string>);
  const write = can(actor.role, "rooms:write");
  const { retired } = await searchParams;
  const showRetired = retired === "1";
  const [rooms, staff, overview] = await Promise.all([listRooms(actor, showRetired), write ? listCaretakers(actor) : Promise.resolve([]), roomOverview(actor)]);
  const roomName = new Map(overview.rooms.map((r) => [r.id, r.name]));
  const sectionName = new Map(overview.sections.map((x) => [x.id, `${x.gradeName} ${x.name}`.trim()]));
  const { checks } = overview;
  const problems = checks.overCapacity.length + checks.doubleBooked.length + checks.notReady.length;
  return (
    <>
      <PageHeading title={t("rooms")} description={t("roomsSub")} />
      {write ? (
        <details className="mb-6 rounded-card border border-line bg-surface p-4 shadow-card" open={rooms.length === 0}>
          <summary className="min-h-11 cursor-pointer text-sm font-semibold text-fg">{t("roomAdd")}</summary>
          <ActionForm action={createRoomAction} submitLabel={t("roomAdd")} pendingLabel={t("taskSaving")} className="mt-3 grid gap-3 sm:grid-cols-2 [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium">
            <RoomFields t={t} staff={staff} />
          </ActionForm>
        </details>
      ) : null}
      {rooms.length ? <ul className="m-0 mb-6 grid list-none gap-3 p-0">{rooms.map((r) => <RoomCard key={r.id} room={r} staff={staff} t={t} write={write} lang={lang} />)}</ul> : <div className="mb-6"><EmptyState title={t("roomNone")} /></div>}
      {overview.sections.length ? (
        <section aria-labelledby="rm-sections" className="mb-6">
          <h2 id="rm-sections" className="m-0 mb-1 text-lg font-semibold text-fg">{t("roomSections")}</h2>
          <p className="m-0 mb-3 text-sm text-fg-muted">{problems ? t("roomChecksFound", { n: problems }) : t("roomChecksClear")}</p>
          <ul className="m-0 mb-3 grid list-none gap-1.5 p-0 text-sm">
            {checks.overCapacity.map((c) => <li key={`o${c.sectionId}`}><Badge tone="warn">{t("roomOverCapacity", { section: sectionName.get(c.sectionId) ?? "", students: c.students, room: roomName.get(c.roomId) ?? "", capacity: c.capacity })}</Badge></li>)}
            {checks.doubleBooked.map((c) => <li key={`d${c.roomId}${c.weekday}${c.period}`}><Badge tone="err">{t("roomDoubleBooked", { room: roomName.get(c.roomId) ?? "", day: t(WEEKDAYS[c.weekday] ?? "wd0"), period: c.period, sections: c.sectionIds.map((id) => sectionName.get(id) ?? "").join(", ") })}</Badge></li>)}
            {checks.notReady.map((id) => <li key={`n${id}`}><Badge tone="muted">{t("roomInUseNotReady", { room: roomName.get(id) ?? "" })}</Badge></li>)}
            {checks.withoutRoom.length ? <li><Badge tone="muted">{t("roomSectionsWithout", { n: checks.withoutRoom.length })}</Badge></li> : null}
          </ul>
          <ul className="m-0 grid list-none gap-2 p-0">
            {overview.sections.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3 text-sm">
                <span className="min-w-0"><strong className="text-fg">{`${x.gradeName} ${x.name}`.trim()}</strong><span className="text-fg-muted"> · {t("roomStudents", { n: x.students })}</span></span>
                {write ? (
                  <ActionForm action={assignRoomAction} submitLabel={t("roomSave")} pendingLabel={t("taskSaving")} variant="secondary" className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="sectionId" value={x.id} />
                    <label className="sr-only" htmlFor={`hr-${x.id}`}>{t("roomHome")}</label>
                    <Select id={`hr-${x.id}`} name="roomId" defaultValue={x.homeRoomId ?? ""} className="w-48">
                      <option value="">{t("roomNoHome")}</option>
                      {overview.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </Select>
                  </ActionForm>
                ) : <span className="text-fg-muted">{x.homeRoomId ? roomName.get(x.homeRoomId) : t("roomNoHome")}</span>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <a href={showRetired ? "/admin/rooms" : "/admin/rooms?retired=1"} className="text-sm font-semibold text-brand">{showRetired ? t("roomHideRetired") : t("roomShowRetired")}</a>
    </>
  );
}
