"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/server/auth";
import { actionFailure } from "@/server/action-error";
import { saveChannel, setAlertLocale, testChannel } from "@/server/messaging";
import { updateMessagingPolicy } from "@/server/policy";

export type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

export async function saveChannelAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("settings:write");
    const result = await saveChannel(
      { kind: "SMS", provider: text(fd, "provider"), senderId: text(fd, "senderId"), apiKey: text(fd, "apiKey") || undefined },
      actor,
    );
    if (!result.ok) return { ok: false, message: result.error };
    revalidatePath("/admin/communications");
    return { ok: true, message: "SMS channel saved. Send a test message to confirm it works." };
  } catch (error) {
    return actionFailure(error, "communications action");
  }
}

export async function testChannelAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("settings:write");
    const result = await testChannel(text(fd, "phone"), actor);
    revalidatePath("/admin/communications");
    return result.ok ? { ok: true, message: result.detail } : { ok: false, message: result.error };
  } catch (error) {
    return actionFailure(error, "communications action");
  }
}

export async function setAlertLocaleAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("settings:write");
    const result = await setAlertLocale(text(fd, "locale"), actor);
    if (!result.ok) return { ok: false, message: result.error };
    revalidatePath("/admin/communications");
    return { ok: true, message: "Alert language saved" };
  } catch (error) {
    return actionFailure(error, "communications action");
  }
}

export async function saveMessagingPolicyAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requirePermission("settings:write");
    const result = await updateMessagingPolicy(
      {
        maxRecipientsPerNotice: Number(fd.get("maxRecipientsPerNotice")),
        feeReminder: { enabled: fd.get("reminderEnabled") === "on", daysBefore: Number(fd.get("daysBefore")) },
      },
      Number(fd.get("version")),
      actor,
    );
    if (!result.ok) return { ok: false, message: result.error };
    revalidatePath("/admin/communications");
    return { ok: true, message: "Saved" };
  } catch (error) {
    return actionFailure(error, "communications action");
  }
}
