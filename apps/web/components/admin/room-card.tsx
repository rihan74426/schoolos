import Link from "next/link";
import { ROOM_CHECKLIST, ROOM_FACILITIES } from "@schoolos/core";
import { ActionForm } from "@/components/admin/action-form";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { inspectRoomAction, retireRoomAction, updateRoomAction } from "@/app/admin/rooms/actions";
import type { RoomView } from "@/server/rooms";
import type { Caretaker } from "@/server/rooms";
import type { T } from "@/lib/t";

const tone = { NOT_CHECKED: "muted", READY: "ok", NEEDS_ATTENTION: "warn" } as const;
const row = "flex flex-wrap items-center gap-2";
const grid = "grid gap-3 sm:grid-cols-2 [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_label]:font-medium";

export function RoomFields({ t, staff, room }: { t: T; staff: Caretaker[]; room?: RoomView }) {
  return (
    <>
      <label>{t("roomName")}<Input name="name" required maxLength={60} defaultValue={room?.name} /></label>
      <label>{t("roomCapacity")}<Input name="capacity" type="number" min={1} max={1000} required defaultValue={room?.capacity} /></label>
      <label>{t("roomNumber")}<Input name="number" maxLength={20} defaultValue={room?.number} /></label>
      <label>{t("roomBuilding")}<Input name="building" maxLength={60} defaultValue={room?.building} /></label>
      <label>{t("roomFloor")}<Input name="floor" maxLength={20} defaultValue={room?.floor} /></label>
      <label>{t("roomCaretaker")}
        <Select name="caretakerMembershipId" defaultValue={room?.caretakerMembershipId ?? ""}>
          <option value="">—</option>
          {staff.map((s) => <option key={s.membershipId} value={s.membershipId}>{s.name ?? t(`role_${s.role}`)}</option>)}
        </Select>
      </label>
      <label>{t("roomRows")}<Input name="rows" type="number" min={1} max={60} defaultValue={room?.rows ?? ""} /></label>
      <label>{t("roomColumns")}<Input name="columns" type="number" min={1} max={60} defaultValue={room?.columns ?? ""} /></label>
      <fieldset className="m-0 flex flex-wrap gap-3 border-0 p-0 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">{t("roomFacilities")}</legend>
        {ROOM_FACILITIES.map((f: string) => (
          <label key={f} className="!flex items-center gap-2 !font-normal"><input type="checkbox" name="facilities" value={f} defaultChecked={room?.facilities.includes(f)} className="size-5 accent-brand" />{t(`roomFacility_${f}`)}</label>
        ))}
      </fieldset>
    </>
  );
}

export function RoomCard({ room, staff, t, write, lang }: { room: RoomView; staff: Caretaker[]; t: T; write: boolean; lang: string }) {
  const caretaker = staff.find((s) => s.membershipId === room.caretakerMembershipId);
  const when = room.lastInspection ? new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(room.lastInspection.at)) : null;
  return (
    <li className="grid gap-3 rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="grid gap-1">
        <div className={row}>
          <strong className="text-base text-fg">{room.name}</strong>
          <Badge tone={tone[room.status as keyof typeof tone] ?? "muted"}>{t(`roomStatus_${room.status}`)}</Badge>
          {!room.active ? <Badge tone="muted">{t("roomRetired")}</Badge> : null}
          <Link href={`/admin/rooms/${room.id}/schedule`} className="ms-auto text-sm font-semibold text-brand">{t("weeklyTimetable")}</Link>
        </div>
        <p className="m-0 text-xs text-fg-muted">
          {[t("roomSeats", { n: room.capacity }), [room.building, room.floor, room.number].filter(Boolean).join(" · "), room.rows && room.columns ? `${room.rows}×${room.columns}` : "",
            room.facilities.map((f) => t(`roomFacility_${f}`)).join(", "), caretaker ? t("roomCaretakerIs", { name: caretaker.name ?? t(`role_${caretaker.role}`) }) : "",
            when && room.lastInspection ? t("roomLastCheck", { date: when, done: room.lastInspection.checked, total: room.lastInspection.total }) : ""].filter(Boolean).join(" · ")}
        </p>
      </div>
      {write && room.active ? (
        <>
          <details className="rounded-card border border-line p-3">
            <summary className="min-h-11 cursor-pointer text-sm font-semibold text-brand">{t("roomInspect")}</summary>
            <p className="mb-2 mt-2 text-xs text-fg-muted">{t("roomInspectNote")}</p>
            <ActionForm action={inspectRoomAction} submitLabel={t("roomInspectSave")} pendingLabel={t("taskSaving")} className="grid gap-2">
              <input type="hidden" name="roomId" value={room.id} />
              {ROOM_CHECKLIST.map((k: string) => <label key={k} className="flex items-start gap-2 text-sm text-fg"><input type="checkbox" name="checked" value={k} className="mt-0.5 size-5 accent-brand" />{t(`roomCheck_${k}`)}</label>)}
              <label className="grid gap-1 text-sm font-medium">{t("roomNote")}<Input name="note" maxLength={300} /></label>
            </ActionForm>
          </details>
          <details className="rounded-card border border-line p-3">
            <summary className="min-h-11 cursor-pointer text-sm font-semibold text-brand">{t("roomEdit")}</summary>
            <ActionForm action={updateRoomAction} submitLabel={t("roomSave")} pendingLabel={t("taskSaving")} className={`mt-2 ${grid}`}>
              <input type="hidden" name="roomId" value={room.id} />
              <input type="hidden" name="version" value={room.version} />
              <RoomFields t={t} staff={staff} room={room} />
            </ActionForm>
          </details>
        </>
      ) : null}
      {write ? (
        <ActionForm action={retireRoomAction} submitLabel={room.active ? t("roomRetire") : t("roomRestore")} pendingLabel={t("taskSaving")} variant="ghost" className={row}>
          <input type="hidden" name="roomId" value={room.id} />
          <input type="hidden" name="active" value={room.active ? "0" : "1"} />
        </ActionForm>
      ) : null}
    </li>
  );
}
