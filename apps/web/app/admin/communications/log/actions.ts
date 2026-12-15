"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { resolveUncertain } from "@/server/notifications";

export async function resolveUncertainAction(id: string, decision: "RESEND" | "DISMISS"): Promise<{ ok: boolean; error?: string }> {
  try {
    const actor = await requirePermission("notices:send");
    if (decision !== "RESEND" && decision !== "DISMISS") return { ok: false, error: "Invalid choice" };
    const res = await resolveUncertain(actor, String(id), decision);
    if (res.ok) revalidatePath("/admin/communications/log");
    return res;
  } catch (error) {
    return { ok: false, error: authFailure(error).error };
  }
}
