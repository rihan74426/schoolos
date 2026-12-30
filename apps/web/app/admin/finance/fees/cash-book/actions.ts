"use server";

import { revalidatePath } from "next/cache";
import { authFailure, requirePermission } from "@/server/auth";
import { closeCashDay, reopenCashDay } from "@/server/cash-close";

type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function closeCashDayAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("fees:write");
    const r = await closeCashDay(actor, text(fd, "date"));
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/finance/fees/cash-book");
    return { ok: true, message: "Day closed" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}

export async function reopenCashDayAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("fees:reverse");
    const r = await reopenCashDay(actor, { date: text(fd, "date"), reason: text(fd, "reason") });
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/finance/fees/cash-book");
    return { ok: true, message: "Day reopened" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
