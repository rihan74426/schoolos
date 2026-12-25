"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authFailure, requirePermission } from "@/server/auth";
import { suggestRemake } from "@/server/ai-paper";
import { archiveQuestion, saveToBank } from "@/server/question-bank";
import { approvePaper, archiveTemplate, clonePaper, createTemplateFromPaper, createPaper, deletePaper, returnPaper, savePaper, submitPaper } from "@/server/papers";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function createPaperAction(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  try {
    const actor = await requirePermission("papers:write");
    const r = await createPaper(actor, {
      gradeLevelId: text(fd, "gradeLevelId"), subjectId: text(fd, "subjectId"), lang: text(fd, "lang"), layout: text(fd, "layout"),
      examName: text(fd, "examName"), templateId: text(fd, "templateId") || undefined, patternId: text(fd, "patternId") || undefined, durationMinutes: Number(fd.get("durationMinutes")), fullMarks: Number(fd.get("fullMarks")),
    });
    if (!r.ok) return { ok: false, message: r.error };
    id = r.id;
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
  redirect(`/admin/papers/${id}`);
}

/** Editor save: `body` is the whole paper content as JSON; the service validates it again. */
export async function savePaperAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("papers:write");
    let body: unknown;
    try { body = JSON.parse(text(fd, "body")); } catch { return { ok: false, message: "Could not read the paper" }; }
    const r = await savePaper(actor, text(fd, "id"), Number(fd.get("version")), body);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath(`/admin/papers/${text(fd, "id")}`);
    return { ok: true, message: "Saved" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

async function step(fd: FormData, perm: "papers:write" | "papers:approve", run: (actor: Awaited<ReturnType<typeof requirePermission>>, id: string) => Promise<{ ok: boolean; error?: string }>, done: string): Promise<FormState> {
  try {
    const actor = await requirePermission(perm);
    const id = text(fd, "id");
    const r = await run(actor, id);
    if (!r.ok) return { ok: false, message: r.error ?? "Failed" };
    revalidatePath(`/admin/papers/${id}`);
    revalidatePath("/admin/papers");
    return { ok: true, message: done };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export const submitPaperAction = async (_: FormState, fd: FormData) => step(fd, "papers:write", (a, id) => submitPaper(a, id), "Sent for review");
export const approvePaperAction = async (_: FormState, fd: FormData) => step(fd, "papers:approve", (a, id) => approvePaper(a, id), "Approved");
export const returnPaperAction = async (_: FormState, fd: FormData) => step(fd, "papers:approve", (a, id) => returnPaper(a, id, text(fd, "reason")), "Returned to draft");

export async function clonePaperAction(_: FormState, fd: FormData): Promise<FormState> {
  let id = "";
  try {
    const actor = await requirePermission("papers:write");
    const r = await clonePaper(actor, text(fd, "id"));
    if (!r.ok) return { ok: false, message: r.error };
    id = r.id;
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
  redirect(`/admin/papers/${id}`);
}

export async function deletePaperAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("papers:write");
    const r = await deletePaper(actor, text(fd, "id"));
    if (!r.ok) return { ok: false, message: r.error };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
  redirect("/admin/papers");
}

export async function bankPaperAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("papers:write");
    const r = await saveToBank(actor, text(fd, "id"));
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/papers/bank");
    return { ok: true, message: `${r.added} added, ${r.existing} already in the bank` };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function archiveQuestionAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("papers:approve");
    const r = await archiveQuestion(actor, text(fd, "id"));
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/papers/bank");
    return { ok: true, message: "Removed from the bank" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function saveTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("papers:template");
    const r = await createTemplateFromPaper(actor, text(fd, "id"), text(fd, "name"));
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/papers");
    return { ok: true, message: "Template saved" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function archiveTemplateAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("papers:template");
    const r = await archiveTemplate(actor, text(fd, "id"));
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/papers");
    return { ok: true, message: "Template removed" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

/** Suggest a rewrite of one question. Returns the suggestion only; the teacher applies it in the editor and saves. */
export async function suggestRemakeAction(input: unknown) {
  try {
    const actor = await requirePermission("ai:remake");
    return await suggestRemake(actor, input);
  } catch (error) {
    return { ok: false as const, error: authFailure(error).error };
  }
}
