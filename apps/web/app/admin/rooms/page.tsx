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
import { listCaretakers, listRooms } from "@/server/rooms";
import { createRoomAction } from "./actions";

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
  const [rooms, staff] = await Promise.all([listRooms(actor, showRetired), write ? listCaretakers(actor) : Promise.resolve([])]);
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
      <a href={showRetired ? "/admin/rooms" : "/admin/rooms?retired=1"} className="text-sm font-semibold text-brand">{showRetired ? t("roomHideRetired") : t("roomShowRetired")}</a>
    </>
  );
}
