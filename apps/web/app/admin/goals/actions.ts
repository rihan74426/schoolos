"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { addGoals, removeGoal, setGoalDone } from "@/server/goals";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(done: (r: never) => string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>): Promise<FormState> {
  try {
    const actor = await requirePermission("goals:own");
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: String(r.error) };
    revalidatePath("/admin/goals");
    revalidatePath("/admin/dashboard");
    return { ok: true, message: done(r as never) };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

/** Target "me", "role:TEACHER" or "member:<id>". Only goals:assign roles can pick anything but "me"; the service enforces it. */
export async function addGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  const target = text(fd, "target") || "me";
  const input = {
    period: text(fd, "period"), periodKey: text(fd, "periodKey") || undefined, title: text(fd, "title"), plannedDay: text(fd, "plannedDay") || undefined,
    ...(target.startsWith("role:") ? { forRole: target.slice(5) } : target.startsWith("member:") ? { forMembershipIds: [target.slice(7)] } : {}),
  };
  return run((r: { created: number; people: number }) => (r.created ? `Goal added for ${r.people} ${r.people === 1 ? "person" : "people"}.` : "That goal already exists."), (actor) => addGoals(actor, input));
}

export async function toggleGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(() => "Saved", (actor) => setGoalDone(actor, text(fd, "goalId"), text(fd, "done") === "1", text(fd, "note")));
}

export async function removeGoalAction(_: FormState, fd: FormData): Promise<FormState> {
  return run(() => "Goal removed", (actor) => removeGoal(actor, text(fd, "goalId")));
}
