"use server";

import { revalidatePath } from "next/cache";
import { parseChapterLines } from "@schoolos/core";
import { authFailure, requirePermission } from "@/server/auth";
import { approveSyllabusDraft, rejectSyllabusDraft, requestSyllabusDraft } from "@/server/ai-syllabus";
import { createBook, saveSyllabus } from "@/server/syllabus";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function saveSyllabusAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("syllabus:write");
    const parsed = parseChapterLines(text(fd, "chapters"));
    if (!parsed.chapters) return { ok: false, message: parsed.error ?? "Invalid chapters" };
    const marks = text(fd, "totalMarks").trim();
    const r = await saveSyllabus({
      gradeLevelId: text(fd, "gradeLevelId"), subjectId: text(fd, "subjectId"),
      ...(text(fd, "bookId") ? { bookId: text(fd, "bookId") } : {}),
      startsOn: text(fd, "startsOn"), endsOn: text(fd, "endsOn"),
      periodsPerWeek: Number(fd.get("periodsPerWeek")),
      nonTeachingWeeks: Number(text(fd, "nonTeachingWeeks") || 0),
      ...(marks ? { totalMarks: Number(marks) } : {}),
      chapters: parsed.chapters,
    }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/syllabus");
    return { ok: true, message: "Syllabus saved" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function createBookAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("syllabus:write");
    const author = text(fd, "author").trim();
    const r = await createBook({ gradeLevelId: text(fd, "gradeLevelId"), subjectId: text(fd, "subjectId"), title: text(fd, "title"), ...(author ? { author } : {}) }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/syllabus");
    return { ok: true, message: "Book added" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function requestDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("ai:use");
    const note = text(fd, "note").trim();
    const bookId = text(fd, "bookId");
    const r = await requestSyllabusDraft({
      gradeLevelId: text(fd, "gradeLevelId"), subjectId: text(fd, "subjectId"),
      ...(bookId ? { bookId } : {}), chapterCount: Number(text(fd, "chapterCount") || 10),
      language: text(fd, "language") || "en", ...(note ? { note } : {}),
    }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/syllabus");
    return { ok: true, message: "Draft ready below. Nothing is saved until you approve it." };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function approveDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("ai:approve");
    await requirePermission("syllabus:write");
    const parsed = parseChapterLines(text(fd, "chapters"));
    if (!parsed.chapters) return { ok: false, message: parsed.error ?? "Invalid chapters" };
    const r = await approveSyllabusDraft(text(fd, "draftId"), {
      gradeLevelId: text(fd, "gradeLevelId"), subjectId: text(fd, "subjectId"),
      ...(text(fd, "bookId") ? { bookId: text(fd, "bookId") } : {}),
      startsOn: text(fd, "startsOn"), endsOn: text(fd, "endsOn"),
      periodsPerWeek: Number(fd.get("periodsPerWeek")),
      nonTeachingWeeks: Number(text(fd, "nonTeachingWeeks") || 0),
      chapters: parsed.chapters,
    }, actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/syllabus");
    return { ok: true, message: "Draft approved and saved as the syllabus" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function rejectDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("ai:approve");
    const r = await rejectSyllabusDraft(text(fd, "draftId"), actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/academics/syllabus");
    return { ok: true, message: "Draft discarded" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
