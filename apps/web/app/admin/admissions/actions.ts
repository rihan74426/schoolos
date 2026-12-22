"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { changeStatus, convertApplication, createApplication } from "@/server/admissions";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function createApplicationAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("admissions:write");
    const email = text(fd, "email").trim();
    const note = text(fd, "note").trim();
    const r = await createApplication({
      firstName: text(fd, "firstName"), lastName: text(fd, "lastName"), dateOfBirth: text(fd, "dateOfBirth"), gender: text(fd, "gender"), gradeLevelId: text(fd, "gradeLevelId"),
      guardian: { fullName: text(fd, "guardianName"), phone: text(fd, "phone"), relationship: text(fd, "relationship") || "Guardian", ...(email ? { email } : {}) },
      ...(note ? { note } : {}),
    }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/admissions");
    return { ok: true, message: "Application added" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function changeStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("admissions:write");
    const reason = text(fd, "reason").trim();
    const r = await changeStatus({ applicationId: text(fd, "applicationId"), status: text(fd, "status"), ...(reason ? { reason } : {}) }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/admissions");
    return { ok: true, message: "Updated" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function convertApplicationAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("admissions:write");
    const sectionId = text(fd, "sectionId");
    const r = await convertApplication({ applicationId: text(fd, "applicationId"), studentNumber: text(fd, "studentNumber"), ...(sectionId ? { sectionId } : {}) }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/admissions");
    revalidatePath("/admin/students");
    return { ok: true, message: "Student created" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
