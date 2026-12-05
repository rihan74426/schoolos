"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { deleteEntry, recordEntry } from "@/server/hifz";
import { updateHifzPolicy } from "@/server/policy";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function recordEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("hifz:write");
    const mistakes = text(fd, "mistakes").trim();
    const rating = text(fd, "rating");
    const note = text(fd, "note").trim();
    const r = await recordEntry({
      studentId: text(fd, "studentId"), date: text(fd, "date"), kind: text(fd, "kind"),
      para: Number(fd.get("para")), fromPage: Number(fd.get("fromPage")), toPage: Number(fd.get("toPage")),
      ...(mistakes ? { mistakes: Number(mistakes) } : {}), ...(rating ? { rating } : {}), ...(note ? { note } : {}),
    }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/hifz", "layout");
    return { ok: true, message: "Recorded" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function deleteEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("hifz:write");
    const r = await deleteEntry(text(fd, "entryId"), actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/hifz", "layout");
    return { ok: true, message: "Deleted" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function saveHifzPolicyAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("settings:write");
    const r = await updateHifzPolicy(
      { pagesPerPara: Number(fd.get("pagesPerPara")), sabqiDays: Number(fd.get("sabqiDays")), manzilCycleDays: Number(fd.get("manzilCycleDays")) },
      Number(fd.get("version")),
      actor,
    );
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/hifz", "layout");
    return { ok: true, message: "Hifz settings saved" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
