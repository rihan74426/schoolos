"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { updateCalendarPolicy } from "@/server/policy";
import { clearSlot, setSlot } from "@/server/timetable";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function setSlotAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("timetable:write");
    const [subjectId, teacherMembershipId] = text(fd, "choice").split("|");
    const r = await setSlot({ sectionId: text(fd, "sectionId"), weekday: Number(fd.get("weekday")), period: Number(fd.get("period")), subjectId, ...(text(fd, "roomId") ? { roomId: text(fd, "roomId") } : {}), ...(teacherMembershipId ? { teacherMembershipId, joint: fd.get("joint") === "on" } : {}) }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/schedule");
    return { ok: true, message: r.warning ? `Saved. ${r.warning}` : "Saved" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function clearSlotAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("timetable:write");
    const r = await clearSlot({ sectionId: text(fd, "sectionId"), weekday: Number(fd.get("weekday")), period: Number(fd.get("period")) }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/schedule");
    return { ok: true, message: "Cleared" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function saveCalendarAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("settings:write");
    const periodTimes = text(fd, "periodTimes").split("\n").map((l) => l.trim()).filter(Boolean);
    const r = await updateCalendarPolicy({ periodsPerDay: Number(fd.get("periodsPerDay")), periodTimes }, Number(fd.get("version")), actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/schedule");
    return { ok: true, message: "Periods saved" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
