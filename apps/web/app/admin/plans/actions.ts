"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { assignPlanGoal, closePlan, createYearGoal, pushPlanToBoard, savePlan, setYearGoalStatus } from "@/server/plans";

type FormState = { ok: boolean; message: string } | null;
type Res = { ok: boolean; error?: string } & Record<string, unknown>;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(permission: "plans:set" | "plans:work", done: (r: never) => string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<Res>): Promise<FormState> {
  try {
    const actor = await requirePermission(permission);
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: String(r.error) };
    revalidatePath("/admin/plans");
    revalidatePath("/admin/dashboard");
    return { ok: true, message: done(r as never) };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function addYearGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("plans:set", () => "Yearly goal added", (a) => createYearGoal(a, { academicYearId: text(fd, "yearId"), title: text(fd, "title"), description: text(fd, "description") }));
}
export async function yearGoalStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("plans:set", () => "Saved", (a) => setYearGoalStatus(a, text(fd, "goalId"), text(fd, "status"), Number(text(fd, "version"))));
}
export async function savePlanAction(_: FormState, fd: FormData): Promise<FormState> {
  const v = text(fd, "version");
  return run("plans:set", () => "Plan saved", (a) => savePlan(a, { academicYearId: text(fd, "yearId"), month: text(fd, "month"), title: text(fd, "title"), summary: text(fd, "summary"), yearGoalId: text(fd, "yearGoalId") || undefined }, v ? Number(v) : undefined));
}
export async function pushPlanAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("plans:set", () => "Pushed to the front board", (a) => pushPlanToBoard(a, text(fd, "planId")));
}
export async function closePlanAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("plans:set", () => "Plan closed", (a) => closePlan(a, text(fd, "planId")));
}

/** Target "role:TEACHER" or "member:<id>". The service checks rank, school and the plan's month. */
export async function assignPlanGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  const target = text(fd, "target");
  const input = { title: text(fd, "title"), plannedDay: text(fd, "plannedDay") || undefined, ...(target.startsWith("role:") ? { forRole: target.slice(5) } : target.startsWith("member:") ? { forMembershipIds: [target.slice(7)] } : {}) };
  return run("plans:work", (r: { created: number; people: number }) => (r.created ? `Goal given to ${r.people} ${r.people === 1 ? "person" : "people"}.` : "Already given."), (a) => assignPlanGoal(a, text(fd, "planId"), input));
}
