"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { markAllNoticesRead, markNoticeRead } from "@/server/inapp";

type FormState = { ok: boolean; message: string } | null;

export async function markReadAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("tasks:work");
    const r = await markNoticeRead(actor, String(fd.get("noticeId") ?? ""));
    revalidatePath("/admin/inbox");
    return r.ok ? { ok: true, message: "পড়া হয়েছে" } : { ok: false, message: "পাওয়া যায়নি" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function markAllReadAction(_: FormState): Promise<FormState> {
  try {
    const actor = await requirePermission("tasks:work");
    await markAllNoticesRead(actor);
    revalidatePath("/admin/inbox");
    return { ok: true, message: "সব পড়া হয়েছে" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
