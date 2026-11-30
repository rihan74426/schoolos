"use server";

import { revalidatePath } from "next/cache";
import { connectDb } from "@schoolos/db";
import { authFailure, requirePermission } from "@/server/auth";
import { setMySmsConsent } from "@/server/guardian";

export type FormState = { ok: boolean; message: string } | null;

export async function setMySmsConsentAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    await connectDb();
    const actor = await requirePermission("guardian:read");
    const sms = String(fd.get("sms") ?? "") === "true";
    const result = await setMySmsConsent(actor, sms);
    if (!result.ok) return { ok: false, message: result.error };
    revalidatePath("/guardian");
    return { ok: true, message: sms ? "SMS alerts turned on" : "SMS alerts turned off" };
  } catch (error) {
    return { ok: false, message: authFailure(error).error };
  }
}
