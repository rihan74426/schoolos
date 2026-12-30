"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { addHoliday, removeHoliday } from "@/server/holidays";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function run(done: string, fn: (actor: Awaited<ReturnType<typeof requirePermission>>) => Promise<{ ok: boolean; error?: string }>): Promise<FormState> {
  try {
    const actor = await requirePermission("calendar:set");
    const r = await fn(actor);
    if (!r.ok) return { ok: false, message: String(r.error) };
    revalidatePath("/admin/calendar");
    return { ok: true, message: done };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function addHolidayAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("Holiday added", (a) => addHoliday(a, { title: text(fd, "title"), from: text(fd, "from"), to: text(fd, "to") || text(fd, "from") }));
}

export async function removeHolidayAction(_: FormState, fd: FormData): Promise<FormState> {
  return run("Holiday removed", (a) => removeHoliday(a, text(fd, "id")));
}
