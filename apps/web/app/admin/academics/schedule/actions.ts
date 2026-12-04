"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { clearSlot, setSlot } from "@/server/timetable";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function setSlotAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("timetable:write");
    const [subjectId, teacherMembershipId] = text(fd, "choice").split("|");
    const r = await setSlot({ sectionId: text(fd, "sectionId"), weekday: Number(fd.get("weekday")), period: Number(fd.get("period")), subjectId, ...(teacherMembershipId ? { teacherMembershipId } : {}) }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/schedule");
    return { ok: true, message: "Saved" };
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
