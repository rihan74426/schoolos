"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { addMilestone, createCampus, setMilestoneStatus, setSectionCampus } from "@/server/campuses";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(done: string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<{ ok: boolean; error?: string }>): Promise<FormState> {
  try {
    const actor = await requirePermission("campuses:set");
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: String(r.error) };
    revalidatePath("/admin/campuses");
    return { ok: true, message: done };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function createCampusAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("Campus added", (a) => createCampus(a, { name: text(fd, "name"), address: text(fd, "address") }));
}

export async function setSectionCampusAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("Campus saved", (a) => setSectionCampus(a, { sectionId: text(fd, "sectionId"), campusId: text(fd, "campusId") || null }));
}

export async function addMilestoneAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("Step added", (a) => addMilestone(a, { title: text(fd, "title"), kind: text(fd, "kind") || "OTHER", campusId: text(fd, "campusId") || null, dueOn: text(fd, "dueOn"), note: text(fd, "note") }));
}

export async function setMilestoneStatusAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("Step updated", (a) => setMilestoneStatus(a, { milestoneId: text(fd, "milestoneId"), status: text(fd, "status"), version: Number(text(fd, "version")) }));
}
