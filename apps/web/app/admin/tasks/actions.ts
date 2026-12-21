"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { locales } from "@schoolos/i18n";
import { authFailure, requirePermission } from "@/server/auth";
import { acceptOffer, createTask, declineOffer, inviteStaff, moveTask, releaseTask, setMyAvailability, withdrawOffer } from "@/server/tasks";
import { makeT } from "@/lib/t";
import { pickLocale } from "@/lib/locale-pick";

type FormState = { ok: boolean; message: string } | null;
type Result = { ok: true } | { ok: false; error: string };
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Every task action: check the permission, run the service, say the outcome in the person's language. */
async function run(permission: "tasks:manage" | "tasks:work", doneKey: string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<Result>): Promise<FormState> {
  try {
    const actor = await requirePermission(permission);
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/tasks");
    revalidatePath("/admin/dashboard");
    const store = await cookies();
    return { ok: true, message: makeT(locales[pickLocale((n) => store.get(n)?.value)] as Record<string, string>)(doneKey) };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function createTaskAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:manage", "taskAdded", (actor) => createTask(actor, {
    title: text(fd, "title"), description: text(fd, "description"), category: text(fd, "category"), priority: text(fd, "priority") || "NORMAL",
    ...(text(fd, "dueDay") ? { dueDay: text(fd, "dueDay") } : {}), ...(text(fd, "dueTime") ? { dueTime: text(fd, "dueTime") } : {}),
  }));
}
export async function inviteAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:manage", "taskDone", (a) => inviteStaff(a, text(fd, "taskId"), text(fd, "membershipId")));
}
export async function withdrawAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:manage", "taskDone", (a) => withdrawOffer(a, text(fd, "taskId")));
}
export async function releaseAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:manage", "taskDone", (a) => releaseTask(a, text(fd, "taskId"), text(fd, "reason")));
}
export async function cancelAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:manage", "taskDone", (a) => moveTask(a, text(fd, "taskId"), "CANCEL"));
}
export async function acceptAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:work", "taskDone", (a) => acceptOffer(a, text(fd, "taskId")));
}
export async function declineAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:work", "taskDone", (a) => declineOffer(a, text(fd, "taskId"), text(fd, "reason")));
}
export async function startAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:work", "taskDone", (a) => moveTask(a, text(fd, "taskId"), "START"));
}
export async function completeAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:work", "taskDone", (a) => moveTask(a, text(fd, "taskId"), "COMPLETE"));
}

export async function availabilityAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("tasks:work", "taskAvailSaved", (a) => setMyAvailability(a, { state: text(fd, "state"), until: text(fd, "until"), note: text(fd, "note") }));
}
