"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { authFailure, requirePermission } from "@/server/auth";
import { assignHomeRoom, createRoom, recordInspection, setRoomActive, updateRoom } from "@/server/rooms";
import { makeT } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";

type FormState = { ok: boolean; message: string } | null;
type Result = { ok: true } | { ok: false; error: string };
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(doneKey: string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<Result>): Promise<FormState> {
  try {
    const actor = await requirePermission("rooms:write");
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/rooms");
    const store = await cookies();
    return { ok: true, message: makeT(locales[pickLocale((n) => store.get(n)?.value)] as Record<string, string>)(doneKey) };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

const roomFields = (fd: FormData) => ({
  name: text(fd, "name"), number: text(fd, "number"), building: text(fd, "building"), floor: text(fd, "floor"), capacity: text(fd, "capacity"),
  rows: text(fd, "rows"), columns: text(fd, "columns"), facilities: fd.getAll("facilities").map(String), caretakerMembershipId: text(fd, "caretakerMembershipId"),
});

export async function createRoomAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("roomAdded", (a) => createRoom(a, roomFields(fd)));
}
export async function updateRoomAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("roomSaved", (a) => updateRoom(a, text(fd, "roomId"), text(fd, "version"), roomFields(fd)));
}
export async function inspectRoomAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("roomInspected", (a) => recordInspection(a, text(fd, "roomId"), { checked: fd.getAll("checked").map(String), note: text(fd, "note") }));
}
export async function retireRoomAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("roomSaved", (a) => setRoomActive(a, text(fd, "roomId"), text(fd, "active") === "1"));
}
export async function assignRoomAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("roomSaved", (a) => assignHomeRoom(a, text(fd, "sectionId"), text(fd, "roomId")));
}
