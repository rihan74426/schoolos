import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can } from "@schoolos/core";
import { InAppNotice, Membership } from "@schoolos/db";
import type { Actor } from "./auth";

export type NoticeKind = "TASK_INVITED" | "TASK_WITHDRAWN" | "TASK_ACCEPTED" | "TASK_DECLINED" | "TASK_RELEASED" | "TASK_COMPLETED" | "TASK_CANCELLED" | "TASK_DUE" | "APPLICATION_RECEIVED" | "DUTY_ASSIGNED" | "DUTY_REMOVED";
export type Notice = { id: string; kind: string; taskId: string; title: string; read: boolean; at: string };

/**
 * Add a note for one person, inside the caller's transaction so it exists only if the change does.
 * Nobody is notified about their own action.
 */
export async function addNotice(txn: ClientSession | null, actor: Actor, recipient: unknown, kind: NoticeKind, taskId: unknown, title: string): Promise<void> {
  if (!recipient || String(recipient) === String(actor.membershipId)) return;
  await insertNotice(txn, actor.institutionId, recipient, kind, taskId, title);
}

/** Same, with no acting person (the daily reminder job). */
export async function insertNotice(txn: ClientSession | null, institutionId: unknown, recipient: unknown, kind: NoticeKind, taskId: unknown, title: string): Promise<void> {
  await InAppNotice.create([{ institutionId, recipientMembershipId: recipient, kind, entityId: taskId, title: title.slice(0, 120) }], txn ? { session: txn } : {});
}

/**
 * Tell the admissions staff that a public application arrived. Best effort and capped; one note per person per application
 * (a retry never doubles it). Never throws: the applicant's submission must not fail because a note could not be written.
 */
export async function notifyApplicationReceived(institutionId: unknown, applicationId: unknown, applicant: string): Promise<void> {
  try {
    const members = (await Membership.find({ institutionId, active: true }, "_id role").limit(200).lean()) as unknown as Array<{ _id: unknown; role: string }>;
    const to = members.filter((m) => can(m.role, "admissions:write")).slice(0, 50);
    for (const m of to) {
      await InAppNotice.updateOne(
        { institutionId, recipientMembershipId: m._id, kind: "APPLICATION_RECEIVED", entityId: applicationId },
        { $setOnInsert: { institutionId, recipientMembershipId: m._id, kind: "APPLICATION_RECEIVED", entityId: applicationId, title: applicant.slice(0, 120) } },
        { upsert: true },
      );
    }
  } catch {
    /* a missed note is acceptable; the Home tile still counts the application */
  }
}

/** Unread count for the header bell. Only the person's own notes. */
export async function unreadNoticeCount(actor: Actor): Promise<number> {
  return InAppNotice.countDocuments({ institutionId: actor.institutionId, recipientMembershipId: actor.membershipId, readAt: { $exists: false } });
}

export async function myNotices(actor: Actor, limit = 30): Promise<Notice[]> {
  const rows = (await InAppNotice.find({ institutionId: actor.institutionId, recipientMembershipId: actor.membershipId }).sort({ createdAt: -1 }).limit(Math.min(Math.max(limit, 1), 100)).lean()) as unknown as Array<{ _id: unknown; kind: string; entityId: unknown; title?: string; readAt?: Date; createdAt: Date }>;
  return rows.map((r) => ({ id: String(r._id), kind: r.kind, taskId: String(r.entityId), title: r.title ?? "", read: Boolean(r.readAt), at: r.createdAt.toISOString() }));
}

/** Mark one of your own notes read. Someone else's id, or a bad id, changes nothing. */
export async function markNoticeRead(actor: Actor, noticeId: unknown): Promise<{ ok: boolean }> {
  if (!mongoose.isObjectIdOrHexString(noticeId)) return { ok: false };
  const res = await InAppNotice.updateOne({ _id: noticeId, institutionId: actor.institutionId, recipientMembershipId: actor.membershipId, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  return { ok: res.modifiedCount === 1 };
}

export async function markAllNoticesRead(actor: Actor): Promise<{ ok: true; changed: number }> {
  const res = await InAppNotice.updateMany({ institutionId: actor.institutionId, recipientMembershipId: actor.membershipId, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  return { ok: true, changed: res.modifiedCount };
}
