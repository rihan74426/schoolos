import "server-only";
import type { ClientSession } from "mongoose";
import { can, institutionPolicySchema, NOTICE_SMS_DEFAULT, NOTICE_SMS_MAX_SEGMENTS, noticeInputSchema, normalizeBdPhone, renderTemplate, smsSegments } from "@schoolos/core";
import { AcademicYear, AuditEvent, GradeLevel, Guardian, Institution, MessagingChannel, Notice, NotificationJob, Section, Student, withOptionalTransaction, tenantBulkWrite } from "@schoolos/db";
import type { Actor } from "./auth";
import { getInstitutionPolicy } from "./policy";

type Fail = { ok: false; error: string };
type Audience = ReturnType<typeof noticeInputSchema.parse>["audience"];

const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;

/** Active students in the audience, or null when the class/section is not in this school. */
async function audienceStudentIds(institutionId: unknown, audience: Audience): Promise<string[] | null> {
  let sectionFilter: Record<string, unknown> = {};
  if (audience.kind === "GRADE") {
    if (!(await GradeLevel.exists({ _id: audience.gradeLevelId, institutionId }))) return null;
    // Current academic year only, so students left in an old year's section are not addressed.
    const year = (await AcademicYear.findOne({ institutionId, isCurrent: true }).select("_id").lean()) as unknown as { _id: unknown } | null;
    const sections = (await Section.find({ institutionId, gradeLevelId: audience.gradeLevelId, ...(year ? { academicYearId: year._id } : {}) }).distinct("_id")) as unknown[];
    sectionFilter = { sectionId: { $in: sections } };
  } else if (audience.kind === "SECTION") {
    if (!(await Section.exists({ _id: audience.sectionId, institutionId }))) return null;
    sectionFilter = { sectionId: audience.sectionId };
  }
  const ids = (await Student.find({ institutionId, status: "ACTIVE", ...sectionFilter }).distinct("_id")) as unknown[];
  return ids.map(String);
}

/** One SMS per distinct phone: opted-in guardians with a valid number, never twice for siblings. */
async function smsRecipients(institutionId: unknown, studentIds: string[]) {
  if (!studentIds.length) return { guardians: 0, recipients: [] as Array<{ to: string; guardianId: string }> };
  const all = (await Guardian.find({ institutionId, "studentLinks.studentId": { $in: studentIds } }).lean()) as unknown as Array<{
    _id: unknown; phone?: string; consent?: { sms?: boolean };
  }>;
  const seen = new Map<string, string>();
  for (const g of all) {
    if (!g.consent?.sms) continue;
    const to = g.phone ? normalizeBdPhone(g.phone) : null;
    if (to && !seen.has(to)) seen.set(to, String(g._id));
  }
  return { guardians: all.length, recipients: [...seen].map(([to, guardianId]) => ({ to, guardianId })) };
}

async function recipientCap(institutionId: unknown): Promise<number> {
  const doc = await getInstitutionPolicy(institutionId);
  const messaging = (doc?.policy as { messaging?: unknown } | undefined)?.messaging;
  return institutionPolicySchema.shape.messaging.parse(messaging).maxRecipientsPerNotice;
}

async function smsText(institutionId: unknown, title: string, body: string, template?: string) {
  const school = (await Institution.findOne({ _id: institutionId }).select("name").lean()) as unknown as { name?: string } | null;
  return renderTemplate(template || NOTICE_SMS_DEFAULT, { school: school?.name ?? "School", title, body });
}

/** Custom wording is capped by segments (cost); the default keeps the old 1000-character limit. */
function smsTooLong(text: string, segments: number, custom: boolean): string | null {
  if (custom) return segments > NOTICE_SMS_MAX_SEGMENTS ? `The SMS is ${segments} segments (${text.length} characters). Keep it to ${NOTICE_SMS_MAX_SEGMENTS} or fewer.` : null;
  return text.length > 1000 ? "Title and message are too long for one SMS" : null;
}

const firstError = (parsed: { error: { issues: Array<{ message: string }> } }) => parsed.error.issues[0]?.message ?? "Check the form";

/** Counts and SMS cost before anything is sent. */
export async function previewNotice(input: unknown, actor: Actor): Promise<Fail | { ok: true; students: number; guardians: number; smsRecipients: number; smsPreview: string; segmentsEach: number; segmentsTotal: number; cap: number; channelReady: boolean }> {
  if (!can(actor.role, "notices:send")) return { ok: false, error: "You cannot send notices" };
  const parsed = noticeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed) };
  const { institutionId } = actor;
  const ids = await audienceStudentIds(institutionId, parsed.data.audience);
  if (!ids) return { ok: false, error: "Class or section not found" };
  const [{ guardians, recipients }, cap, channelReady, text] = await Promise.all([
    smsRecipients(institutionId, ids),
    recipientCap(institutionId),
    MessagingChannel.exists({ institutionId, kind: "SMS", active: true }).then(Boolean),
    smsText(institutionId, parsed.data.title, parsed.data.body, parsed.data.smsText),
  ]);
  const segmentsEach = smsSegments(text).segments;
  const tooLong = smsTooLong(text, segmentsEach, Boolean(parsed.data.smsText));
  if (tooLong) return { ok: false, error: tooLong };
  return { ok: true, students: ids.length, guardians, smsRecipients: recipients.length, smsPreview: text, segmentsEach, segmentsTotal: segmentsEach * recipients.length, cap, channelReady };
}

/**
 * Publish a notice to the guardian app and, if asked, queue one SMS per opted-in guardian phone. Never sends
 * inline. Refuses above the school's recipient cap. The nonce makes a double submit a no-op.
 */
export async function sendNotice(input: unknown, actor: Actor): Promise<Fail | { ok: true; id: string; smsQueued: number; duplicate?: true }> {
  if (!can(actor.role, "notices:send")) return { ok: false, error: "You cannot send notices" };
  const parsed = noticeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed) };
  const { title, body, audience, sendSms, nonce, smsText: smsTemplate } = parsed.data;
  const { institutionId, membershipId } = actor;

  const prior = (await Notice.findOne({ institutionId, nonce }).lean()) as unknown as { _id: unknown; recipientCount: number } | null;
  if (prior) return { ok: true, id: String(prior._id), smsQueued: prior.recipientCount, duplicate: true };

  const ids = await audienceStudentIds(institutionId, audience);
  if (!ids) return { ok: false, error: "Class or section not found" };

  let recipients: Array<{ to: string; guardianId: string }> = [];
  let text = "";
  let segments = 0;
  if (sendSms) {
    if (!(await MessagingChannel.exists({ institutionId, kind: "SMS", active: true }))) return { ok: false, error: "Connect an SMS provider first, or send without SMS" };
    recipients = (await smsRecipients(institutionId, ids)).recipients;
    const cap = await recipientCap(institutionId);
    if (recipients.length > cap) return { ok: false, error: `This would SMS ${recipients.length} guardians; your school's limit is ${cap}. Pick a smaller group.` };
    text = await smsText(institutionId, title, body, smsTemplate);
    segments = smsSegments(text).segments;
    if (!text) return { ok: false, error: "The SMS text is empty" };
    const tooLong = smsTooLong(text, segments, Boolean(smsTemplate));
    if (tooLong) return { ok: false, error: tooLong };
  }

  let createdId: unknown;
  try {
    const id = await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const [notice] = await Notice.create(
        [{ institutionId, title, body, audience, sendSms, ...(sendSms && smsTemplate ? { smsTemplate } : {}), studentCount: ids.length, recipientCount: recipients.length, segmentsTotal: segments * recipients.length, nonce, createdByMembershipId: membershipId }],
        opts,
      );
      createdId = notice._id;
      if (recipients.length) {
        await tenantBulkWrite(
          NotificationJob, institutionId, recipients.map(({ to, guardianId }) => {
            const key = `notice:${notice._id}:${guardianId}`;
            return {
              updateOne: {
                filter: { institutionId, idempotencyKey: key },
                update: { $setOnInsert: { institutionId, idempotencyKey: key, kind: "NOTICE", channel: "SMS", guardianId, to, text, segments, status: "QUEUED", attempts: 0, nextAttemptAt: new Date() } },
                upsert: true,
              },
            };
          }),
          { ordered: false, ...opts },
        );
      }
      await AuditEvent.create(
        [{ institutionId, actorMembershipId: membershipId, action: "NOTICE_SENT", entityType: "Notice", entityId: String(notice._id), metadata: { title, audience, sendSms, customSms: Boolean(sendSms && smsTemplate), students: ids.length, smsRecipients: recipients.length, segmentsTotal: segments * recipients.length } }],
        opts,
      );
      return String(notice._id);
    });
    return { ok: true, id, smsQueued: recipients.length };
  } catch (error) {
    if (isDup(error)) {
      const again = (await Notice.findOne({ institutionId, nonce }).lean()) as unknown as { _id: unknown; recipientCount: number } | null;
      if (again) return { ok: true, id: String(again._id), smsQueued: again.recipientCount, duplicate: true };
    }
    if (createdId) { // standalone Mongo has no rollback: undo what was written so a retry starts clean
      await NotificationJob.deleteMany({ institutionId, kind: "NOTICE", status: "QUEUED", idempotencyKey: { $regex: `^notice:${String(createdId)}:` } }).catch(() => null);
      await Notice.deleteOne({ _id: createdId, institutionId }).catch(() => null);
    }
    throw error;
  }
}

/** Recent notices for staff, with readable audience names. */
export async function listNotices(actor: Actor, limit = 20) {
  if (!can(actor.role, "notices:send")) return [];
  const { institutionId } = actor;
  const rows = (await Notice.find({ institutionId }).sort({ createdAt: -1 }).limit(limit).lean()) as unknown as Array<{
    _id: unknown; title: string; body: string; sendSms: boolean; studentCount: number; recipientCount: number; segmentsTotal: number; createdAt: Date;
    audience: { kind: string; gradeLevelId?: unknown; sectionId?: unknown };
  }>;
  const gradeIds = rows.map((r) => r.audience.gradeLevelId).filter(Boolean);
  const sectionIds = rows.map((r) => r.audience.sectionId).filter(Boolean);
  const [grades, sections] = await Promise.all([
    gradeIds.length ? (GradeLevel.find({ institutionId, _id: { $in: gradeIds } }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>) : [],
    sectionIds.length ? (Section.find({ institutionId, _id: { $in: sectionIds } }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; gradeLevelId: unknown }>>) : [],
  ]);
  const gradeName = new Map(grades.map((g) => [String(g._id), g.name]));
  const sectionName = new Map(sections.map((s) => [String(s._id), s.name]));
  return rows.map((r) => ({
    id: String(r._id), title: r.title, body: r.body, sendSms: r.sendSms, students: r.studentCount, smsQueued: r.recipientCount, segments: r.segmentsTotal, at: r.createdAt.toISOString(),
    audience: r.audience.kind === "ALL" ? "Everyone" : r.audience.kind === "GRADE" ? `Class ${gradeName.get(String(r.audience.gradeLevelId)) ?? ""}`.trim() : `Section ${sectionName.get(String(r.audience.sectionId)) ?? ""}`.trim(),
  }));
}

/** Class and section choices for the composer. */
export async function noticeAudienceOptions(actor: Actor) {
  const { institutionId } = actor;
  const [grades, sections] = await Promise.all([
    GradeLevel.find({ institutionId }).sort({ order: 1, name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    Section.find({ institutionId, status: "ACTIVE" }).sort({ name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; gradeLevelId: unknown }>>,
  ]);
  const gradeName = new Map(grades.map((g) => [String(g._id), g.name]));
  return {
    grades: grades.map((g) => ({ value: `GRADE:${String(g._id)}`, label: `All of ${g.name}` })),
    sections: sections.map((s) => ({ value: `SECTION:${String(s._id)}`, label: `${gradeName.get(String(s.gradeLevelId)) ?? "Class"} – ${s.name}` })),
  };
}
