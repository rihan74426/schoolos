"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { addDepartmentGoal, updateDepartmentProgress } from "@/server/departments";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(permission: "departments:set" | "departments:update", done: string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<{ ok: boolean; error?: string }>): Promise<FormState> {
  try {
    const actor = await requirePermission(permission);
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: String(r.error) };
    revalidatePath("/admin/departments");
    return { ok: true, message: done };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function addDepartmentGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("departments:set", "Department goal added", (a) => addDepartmentGoal(a, { academicYearId: text(fd, "yearId"), department: text(fd, "department"), title: text(fd, "title"), target: Number(text(fd, "target")), unit: text(fd, "unit") }));
}

export async function updateProgressAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("departments:update", "Progress saved", (a) => updateDepartmentProgress(a, { goalId: text(fd, "goalId"), value: Number(text(fd, "value")), note: text(fd, "note"), version: Number(text(fd, "version")) }));
}
