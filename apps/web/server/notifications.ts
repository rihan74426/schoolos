import "server-only";
import { randomUUID } from "node:crypto";
import { alertLocale, DEFAULT_ABSENCE_TEMPLATES, DEFAULT_RESULT_TEMPLATES, normalizeBdPhone, renderTemplate, smsSegments } from "@schoolos/core";
import { AuditEvent, Guardian, Institution, MessagingChannel, NotificationJob, Student, tenantBulkWrite } from "@schoolos/db";
import { isObjectIdOrHexString } from "mongoose";
import { loadProvider } from "./messaging";
import { rotate } from "./rotate";
import type { Actor } from "./auth";

const MAX_ATTEMPTS = 5;
const STALE_LOCK_MS = 5 * 60_000;
const POLL_EVERY_MS = 5 * 60_000;
const POLL_WINDOW_MS = 24 * 3_600_000;
const backoffMs = (attempt: number) => Math.min(60, 2 ** attempt) * 60_000; // 2, 4, 8, 16, 32 min

/**
 * Queue absence alerts for the ABSENT students of a submitted session. Only guardians who opted in
 * to SMS and have a valid phone; only when the school has an active SMS channel. Idempotent per
 * (session, student, guardian), so corrections never re-send.
 */
export async function enqueueAbsenceAlerts(
  institutionId: unknown,
  input: { sessionId: string; date: string; absentStudentIds: string[] },
) {
  if (!input.absentStudentIds.length) return { queued: 0 };
  if (!(await MessagingChannel.exists({ institutionId, kind: "SMS", active: true }))) return { queued: 0 };

  const [school, students, guardians] = await Promise.all([
    Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean() as unknown as Promise<{ name: string; defaultLocale?: string } | null>,
    Student.find({ institutionId, _id: { $in: input.absentStudentIds } }).lean() as unknown as Promise<Array<{ _id: unknown; firstName: string; lastName?: string }>>,
    Guardian.find({ institutionId, "consent.sms": true, "studentLinks.studentId": { $in: input.absentStudentIds } }).lean() as unknown as Promise<
      Array<{ _id: unknown; phone?: string; alertLocale?: string; studentLinks: Array<{ studentId: unknown }> }>
    >,
  ]);
  const schoolName = school?.name ?? "school";
  // Template follows the school's language; Arabic has no template yet, so it falls back to English.
  const templateFor = (g: { alertLocale?: string }) => (alertLocale(g.alertLocale, school?.defaultLocale) === "bn" ? DEFAULT_ABSENCE_TEMPLATES.bn : DEFAULT_ABSENCE_TEMPLATES.en);
  let queued = 0;
  for (const student of students) {
    const sid = String(student._id);
    const seenPhones = new Set<string>();
    for (const guardian of guardians) {
      if (!guardian.studentLinks.some((l) => String(l.studentId) === sid)) continue;
      const to = guardian.phone ? normalizeBdPhone(guardian.phone) : null;
      if (!to || seenPhones.has(to)) continue;
      seenPhones.add(to);
      const text = renderTemplate(templateFor(guardian), {
        student: [student.firstName, student.lastName].filter(Boolean).join(" "),
        school: schoolName,
        date: input.date,
      });
      const key = `absence:${input.sessionId}:${sid}:${String(guardian._id)}`;
      const res = await NotificationJob.updateOne(
        { institutionId, idempotencyKey: key },
        { $setOnInsert: { institutionId, idempotencyKey: key, kind: "ABSENCE_ALERT", channel: "SMS", studentId: student._id, guardianId: guardian._id, to, text, segments: smsSegments(text).segments, status: "QUEUED", attempts: 0, nextAttemptAt: new Date() } },
        { upsert: true },
      );
      if (res.upsertedCount) queued += 1;
    }
  }
  return { queued };
}

/**
 * Queue "results published" SMS for the students of a just-published exam. Same rules as absence alerts:
 * opted-in guardians with a valid phone, only with an active SMS channel. Idempotent per (exam, student,
 * guardian), so a correction or a retry never re-sends. The text carries no marks or grades.
 */
export async function enqueueResultAlerts(
  institutionId: unknown,
  input: { examId: string; examName: string; studentIds: string[] },
) {
  if (!input.studentIds.length) return { queued: 0 };
  if (!(await MessagingChannel.exists({ institutionId, kind: "SMS", active: true }))) return { queued: 0 };

  const [school, students, guardians] = await Promise.all([
    Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean() as unknown as Promise<{ name: string; defaultLocale?: string } | null>,
    Student.find({ institutionId, _id: { $in: input.studentIds } }).lean() as unknown as Promise<Array<{ _id: unknown; firstName: string; lastName?: string }>>,
    Guardian.find({ institutionId, "consent.sms": true, "studentLinks.studentId": { $in: input.studentIds } }).lean() as unknown as Promise<
      Array<{ _id: unknown; phone?: string; alertLocale?: string; studentLinks: Array<{ studentId: unknown }> }>
    >,
  ]);
  const schoolName = school?.name ?? "school";
  const templateFor = (g: { alertLocale?: string }) => (alertLocale(g.alertLocale, school?.defaultLocale) === "bn" ? DEFAULT_RESULT_TEMPLATES.bn : DEFAULT_RESULT_TEMPLATES.en);
  const ops: Array<{ updateOne: { filter: Record<string, unknown>; update: Record<string, unknown>; upsert: true } }> = [];
  for (const student of students) {
    const sid = String(student._id);
    const seenPhones = new Set<string>();
    for (const guardian of guardians) {
      if (!guardian.studentLinks.some((l) => String(l.studentId) === sid)) continue;
      const to = guardian.phone ? normalizeBdPhone(guardian.phone) : null;
      if (!to || seenPhones.has(to)) continue;
      seenPhones.add(to);
      const text = renderTemplate(templateFor(guardian), {
        student: [student.firstName, student.lastName].filter(Boolean).join(" "),
        school: schoolName,
        exam: input.examName,
      });
      const key = `result:${input.examId}:${sid}:${String(guardian._id)}`;
      ops.push({
        updateOne: {
          filter: { institutionId, idempotencyKey: key },
          update: { $setOnInsert: { institutionId, idempotencyKey: key, kind: "RESULT_PUBLISHED", channel: "SMS", studentId: student._id, guardianId: guardian._id, to, text, segments: smsSegments(text).segments, status: "QUEUED", attempts: 0, nextAttemptAt: new Date() } },
          upsert: true,
        },
      });
    }
  }
  if (!ops.length) return { queued: 0 };
  const res = await tenantBulkWrite(NotificationJob, institutionId, ops, { ordered: false });
  return { queued: res.upsertedCount };
}

/** Send due jobs for one school. Claims are atomic, so overlapping workers never double-send a job. */
export async function processInstitutionQueue(institutionId: unknown, opts: { now?: Date; batch?: number; deadline?: number } = {}) {
  const now = opts.now ?? new Date();
  const batch = opts.batch ?? 50;
  const stats = { sent: 0, retried: 0, failed: 0, delivered: 0, uncertain: 0 };

  // A worker that died mid-send leaves SENDING jobs behind. The provider may already have sent the message and we have no id to check,
  // so these are not retried: staff decide (resend or dismiss) in the delivery log.
  const stale = await NotificationJob.updateMany(
    { institutionId, status: "SENDING", lockedAt: { $lt: new Date(now.getTime() - STALE_LOCK_MS) } },
    { $set: { status: "UNCERTAIN", lastError: "The sender stopped mid-send. It may have gone out. Check, then resend or dismiss." }, $unset: { lockToken: 1, lockedAt: 1 } },
  );
  stats.uncertain += stale.modifiedCount ?? 0;

  const provider = await loadProvider(institutionId);
  if (!provider) return stats;

  // Stop claiming new work once the run's time budget is spent: a function killed mid-send would leave jobs SENDING.
  const late = () => opts.deadline !== undefined && Date.now() > opts.deadline;
  for (let i = 0; i < batch; i += 1) {
    if (late()) break;
    const token = randomUUID();
    const job = (await NotificationJob.findOneAndUpdate(
      { institutionId, status: "QUEUED", nextAttemptAt: { $lte: now } },
      { $set: { status: "SENDING", lockedAt: now, lockToken: token }, $inc: { attempts: 1 } },
      { new: true, sort: { nextAttemptAt: 1 } },
    ).lean()) as { _id: unknown; to: string; text: string; attempts: number } | null;
    if (!job) break;

    const result = await provider.send({ to: job.to, text: job.text });
    if (result.ok) {
      await NotificationJob.updateOne({ _id: job._id, institutionId, status: "SENDING", lockToken: token }, { $set: { status: "SENT", providerId: result.providerId, sentAt: new Date(), lastError: "" }, $unset: { lockedAt: 1, lockToken: 1 } });
      stats.sent += 1;
    } else if (result.uncertain) {
      await NotificationJob.updateOne({ _id: job._id, institutionId, status: "SENDING", lockToken: token }, { $set: { status: "UNCERTAIN", lastError: result.error.slice(0, 300) }, $unset: { lockedAt: 1, lockToken: 1 } });
      stats.uncertain += 1;
    } else if (!result.retryable || job.attempts >= MAX_ATTEMPTS) {
      await NotificationJob.updateOne({ _id: job._id, institutionId, status: "SENDING", lockToken: token }, { $set: { status: "FAILED", lastError: result.error.slice(0, 300) }, $unset: { lockedAt: 1, lockToken: 1 } });
      stats.failed += 1;
    } else {
      await NotificationJob.updateOne(
        { _id: job._id, institutionId, status: "SENDING", lockToken: token },
        { $set: { status: "QUEUED", lastError: result.error.slice(0, 300), nextAttemptAt: new Date(now.getTime() + backoffMs(job.attempts)) }, $unset: { lockedAt: 1, lockToken: 1 } },
      );
      stats.retried += 1;
    }
  }

  // Providers without webhooks (sms.net.bd): poll recent SENT jobs for a final state.
  const pollable = (await NotificationJob.find({
    institutionId,
    status: "SENT",
    providerId: { $exists: true },
    sentAt: { $gte: new Date(now.getTime() - POLL_WINDOW_MS) },
    $or: [{ lastPolledAt: { $exists: false } }, { lastPolledAt: { $lt: new Date(now.getTime() - POLL_EVERY_MS) } }],
  })
    .limit(batch)
    .lean()) as unknown as Array<{ _id: unknown; providerId: string }>;
  for (const job of pollable) {
    if (late()) break;
    const res = await provider.status(job.providerId);
    const set: Record<string, unknown> = { lastPolledAt: now };
    if (res.ok && res.state === "DELIVERED") Object.assign(set, { status: "DELIVERED", deliveredAt: now });
    if (res.ok && res.state === "FAILED") Object.assign(set, { status: "FAILED", lastError: "Provider reported delivery failure" });
    await NotificationJob.updateOne({ _id: job._id, institutionId }, { $set: set });
    if (set.status === "DELIVERED") stats.delivered += 1;
    if (set.status === "FAILED") stats.failed += 1;
  }
  return stats;
}

/** Cron entry: every school with an active SMS channel. Institution is the tenant root, so it is listed unscoped. */
export async function processAllQueues(now = new Date(), budgetMs = 45_000) {
  const ids = rotate((await Institution.find({}).distinct("_id")) as unknown[]);
  const totals = { schools: 0, sent: 0, retried: 0, failed: 0, delivered: 0, skipped: 0, errors: 0 };
  const startedAt = Date.now();
  for (const id of ids) {
    // Stay under the function timeout; skipped schools are picked up by the next run.
    if (Date.now() - startedAt > budgetMs) {
      totals.skipped += 1;
      continue;
    }
    let s: Awaited<ReturnType<typeof processInstitutionQueue>>;
    try {
      s = await processInstitutionQueue(id, { now, deadline: startedAt + budgetMs });
    } catch (e) {
      // One school's provider or database failure must not stop the others.
      totals.errors += 1;
      console.error("notification queue failed", String(id), e instanceof Error ? e.message : e);
      continue;
    }
    totals.schools += 1;
    totals.sent += s.sent;
    totals.retried += s.retried;
    totals.failed += s.failed;
    totals.delivered += s.delivered;
  }
  return totals;
}

const maskPhone = (p: string) => (p.length > 8 ? `${p.slice(0, 6)}****${p.slice(-3)}` : p);

export async function listNotifications(actor: Actor, page = 1) {
  const { institutionId } = actor;
  const size = 25;
  const skip = (Math.max(1, Math.floor(page) || 1) - 1) * size;
  const [rows, total] = await Promise.all([
    NotificationJob.find({ institutionId }).sort({ createdAt: -1 }).skip(skip).limit(size).lean() as unknown as Promise<
      Array<{ _id: unknown; studentId?: unknown; to: string; status: string; attempts: number; lastError?: string; createdAt: Date; segments: number }>
    >,
    NotificationJob.countDocuments({ institutionId }),
  ]);
  // No populate(): join student names with a scoped query.
  const ids = [...new Set(rows.map((r) => String(r.studentId ?? "")).filter(Boolean))];
  const students = ids.length
    ? ((await Student.find({ institutionId, _id: { $in: ids } }).lean()) as unknown as Array<{ _id: unknown; firstName: string; lastName?: string }>)
    : [];
  const names = new Map(students.map((s) => [String(s._id), [s.firstName, s.lastName].filter(Boolean).join(" ")]));
  return {
    total,
    pageSize: size,
    rows: rows.map((r) => ({
      id: String(r._id),
      student: names.get(String(r.studentId)) ?? "—",
      to: maskPhone(r.to),
      status: r.status,
      attempts: r.attempts,
      segments: r.segments,
      error: r.lastError ?? "",
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/**
 * Staff decision for a message that may or may not have been sent. RESEND queues it again (the guardian could get it twice);
 * DISMISS closes it as not resent. Guarded on status, so two clicks or two staff settle it once. Audited without the phone or text.
 */
export async function resolveUncertain(actor: Actor, jobId: string, decision: "RESEND" | "DISMISS"): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isObjectIdOrHexString(jobId)) return { ok: false, error: "Message not found" };
  const { institutionId } = actor;
  const update =
    decision === "RESEND"
      ? { $set: { status: "QUEUED", nextAttemptAt: new Date(), lastError: "Resent by staff after an uncertain send" } }
      : { $set: { status: "FAILED", lastError: "Not resent: staff checked and chose not to send again" } };
  const job = (await NotificationJob.findOneAndUpdate({ _id: jobId, institutionId, status: "UNCERTAIN" }, update, { new: false }).lean()) as { _id: unknown; kind: string } | null;
  if (!job) return { ok: false, error: "Message not found or already handled" };
  await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: decision === "RESEND" ? "NOTIFICATION_RESENT" : "NOTIFICATION_DISMISSED", entityType: "NotificationJob", entityId: String(job._id), metadata: { kind: job.kind, from: "UNCERTAIN" } }]);
  return { ok: true };
}
