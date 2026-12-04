"use server";

import { revalidatePath } from "next/cache";
import { parseChapterLines } from "@schoolos/core";
import { authFailure, requirePermission } from "@/server/auth";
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
