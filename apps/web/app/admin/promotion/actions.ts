"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { applyPromotion } from "@/server/promotion";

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
