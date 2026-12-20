"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { applyPromotion } from "@/server/promotion";
import { undoPromotion } from "@/server/promotion-undo";
import { applyRollover } from "@/server/rollover";

type FormState = { ok: boolean; message: string } | null;

/** Reads decision_<studentId> fields. The server re-checks every id, target and enrollment. */
export async function applyPromotionAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("promotion:manage");
    const get = (k: string) => String(fd.get(k) ?? "").trim();
    const decisions = [...fd.keys()].filter((k) => k.startsWith("decision_")).map((k) => ({ studentId: k.slice(9), decision: get(k) }));
    const r = await applyPromotion(actor, { fromYearId: get("fromYearId"), toYearId: get("toYearId"), sectionId: get("sectionId"), promoteSectionId: get("promoteSectionId") || undefined, retainSectionId: get("retainSectionId") || undefined, decisions });
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/promotion");
    return { ok: true, message: `Moved ${r.moved} student(s).` };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

/** Copies sections and teacher assignments into the new year. Safe to repeat. Students are moved separately, by review. */
export async function applyRolloverAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("promotion:manage");
    const get = (k: string) => String(fd.get(k) ?? "").trim();
    const r = await applyRollover(actor, { fromYearId: get("fromYearId"), toYearId: get("toYearId"), copyTeachers: fd.get("copyTeachers") === "on", copyTimetable: fd.get("copyTimetable") === "on" });
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/promotion");
    return { ok: true, message: `Created ${r.sectionsCreated} section(s), linked ${r.teachersLinked} teacher assignment(s), copied ${r.slotsCopied} timetable period(s).` };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

/** Puts one applied promotion back. Needs a reason; refused if students moved again or attendance was taken. */
export async function undoPromotionAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("promotion:manage");
    const r = await undoPromotion(actor, { auditId: String(fd.get("auditId") ?? ""), reason: String(fd.get("reason") ?? "") });
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/promotion");
    return { ok: true, message: `Restored ${r.restored} student(s).` };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
