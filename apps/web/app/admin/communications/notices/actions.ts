"use server";

import { revalidatePath } from "next/cache";
import { connectDb } from "@schoolos/db";
import { parseAudienceValue } from "@schoolos/core";
import { requirePermission } from "@/server/auth";
import { actionFailure } from "@/server/action-error";
import { previewNotice, sendNotice } from "@/server/notices";

export type FormState = { ok: boolean; message: string } | null;
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");
const compose = (fd: FormData) => ({
  title: text(fd, "title"),
  body: text(fd, "body"),
  audience: parseAudienceValue(text(fd, "audience")),
  sendSms: fd.get("sendSms") === "on",
  smsText: fd.get("customSms") === "on" ? text(fd, "smsText") : "",
  nonce: text(fd, "nonce"),
});

export async function previewNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    await connectDb();
    const actor = await requirePermission("notices:send");
    const r = await previewNotice(compose(fd), actor);
    if (!r.ok) return { ok: false, message: r.error };
    const sms = fd.get("sendSms") === "on";
    const lines = [`${r.students} active student(s), ${r.guardians} guardian record(s). Everyone in the group sees it in the app.`];
    if (sms) {
      lines.push(
        r.channelReady
          ? `SMS: ${r.smsRecipients} guardian(s) opted in, ${r.segmentsEach} segment(s) each, ${r.segmentsTotal} total.${r.smsRecipients > r.cap ? ` Over your limit of ${r.cap}: pick a smaller group.` : ""}`
          : "SMS: no provider connected yet, so only the app notice would go out.",
      );
    }
    return { ok: true, message: lines.join(" ") };
  } catch (error) {
    return actionFailure(error, "notices action");
  }
}

export async function sendNoticeAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    await connectDb();
    const actor = await requirePermission("notices:send");
    const r = await sendNotice(compose(fd), actor);
    if (!r.ok) return { ok: false, message: r.error };
    revalidatePath("/admin/communications/notices");
    return { ok: true, message: r.duplicate ? "Already sent." : `Sent. ${r.smsQueued ? `${r.smsQueued} SMS queued; see the delivery log.` : "Guardians see it in the app."}` };
  } catch (error) {
    return actionFailure(error, "notices action");
  }
}
