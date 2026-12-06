import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { schoolWeekdays, timetableSlotInputSchema, timetableSlotKeySchema } from "@schoolos/core";
import { AuditEvent, GradeLevel, Section, Staff, Subject, TeachingAssignment, TimetableSlot, withOptionalTransaction } from "@schoolos/db";
import { getInstitutionPolicy } from "./policy";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
type Ok = { ok: true };
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;
const DEFAULT_PERIODS = 7;

/** School days and period count come from policy (data), with safe fallbacks when no policy exists yet. */
export async function timetableShape(institutionId: unknown) {
  const p = (await getInstitutionPolicy(institutionId))?.policy as { calendar?: { weekendDays?: number[]; periodsPerDay?: number; periodTimes?: string[] } } | undefined;
  const periods = p?.calendar?.periodsPerDay ?? DEFAULT_PERIODS;
  return { weekdays: schoolWeekdays(p?.calendar?.weekendDays ?? []), periods: Math.min(Math.max(periods, 1), 12), times: p?.calendar?.periodTimes ?? [] };
}

type SlotRow = { _id: unknown; weekday: number; period: number; subjectId: unknown; teacherMembershipId?: unknown; sectionId?: unknown; joint?: boolean };

async function names(institutionId: unknown, subjectIds: unknown[], teacherIds: unknown[]) {
  const [subjects, staff] = await Promise.all([
    subjectIds.length ? (Subject.find({ institutionId, _id: { $in: subjectIds } }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>) : [],
    teacherIds.length ? (Staff.find({ institutionId, membershipId: { $in: teacherIds } }, "membershipId fullName").lean() as unknown as Promise<Array<{ membershipId: unknown; fullName: string }>>) : [],
  ]);
  return {
    subject: new Map(subjects.map((s) => [String(s._id), s.name])),
    teacher: new Map(staff.map((s) => [String(s.membershipId), s.fullName])),
  };
}

async function decorate(institutionId: unknown, rows: SlotRow[], extra?: (r: SlotRow) => Record<string, unknown>) {
  const n = await names(institutionId, [...new Set(rows.map((r) => String(r.subjectId)))], [...new Set(rows.map((r) => r.teacherMembershipId).filter(Boolean).map(String))]);
  return rows.map((r) => ({
    weekday: r.weekday,
    period: r.period,
    subjectId: String(r.subjectId),
    subject: n.subject.get(String(r.subjectId)) ?? "—",
    teacherMembershipId: r.teacherMembershipId ? String(r.teacherMembershipId) : "",
    teacher: r.teacherMembershipId ? n.teacher.get(String(r.teacherMembershipId)) ?? "" : "",
    joint: r.joint === true,
    ...(extra ? extra(r) : {}),
  }));
}

/** One section's week. Caller has already decided the actor may see this section. */
export async function getSectionTimetable(institutionId: unknown, sectionId: string) {
  if (!isObjectIdOrHexString(sectionId)) return null;
  const section = (await Section.findOne({ _id: sectionId, institutionId }).lean()) as unknown as { academicYearId: unknown } | null;
  if (!section) return null;
  const rows = (await TimetableSlot.find({ institutionId, sectionId, academicYearId: section.academicYearId }).lean()) as unknown as SlotRow[];
  return { shape: await timetableShape(institutionId), slots: await decorate(institutionId, rows) };
}

/** One teacher's week, optionally limited to some sections (e.g. the current year). Always scoped by institution. */
export async function getTeacherTimetable(institutionId: unknown, membershipId: unknown, sectionIds?: string[]) {
  const rows = (await TimetableSlot.find({ institutionId, teacherMembershipId: membershipId, ...(sectionIds ? { sectionId: { $in: sectionIds } } : {}) }).lean()) as unknown as SlotRow[];
  const used = [...new Set(rows.map((r) => String(r.sectionId)))];
  const sections = used.length ? ((await Section.find({ institutionId, _id: { $in: used } }).lean()) as unknown as Array<{ _id: unknown; name: string; gradeLevelId: unknown; academicYearId: unknown }>) : [];
  const levels = sections.length ? ((await GradeLevel.find({ institutionId, _id: { $in: sections.map((s) => s.gradeLevelId) } }).lean()) as unknown as Array<{ _id: unknown; name: string }>) : [];
  const lvl = new Map(levels.map((l) => [String(l._id), l.name]));
  const label = new Map(sections.map((s) => [String(s._id), `${lvl.get(String(s.gradeLevelId)) ?? "Class"} – ${s.name}`]));
  return { shape: await timetableShape(institutionId), slots: await decorate(institutionId, rows, (r) => ({ section: label.get(String(r.sectionId)) ?? "—" })) };
}

/** A teacher's own week across sections. Scoped to the actor's membership, never a client-supplied id. */
export async function getMyTimetable(actor: Actor) {
  return getTeacherTimetable(actor.institutionId, actor.membershipId);
}

/** Parent view of their own child's section. The caller must have passed the guardian ownChild gate. */
export async function getTimetableForSection(institutionId: unknown, sectionId: unknown) {
  return getSectionTimetable(institutionId, String(sectionId));
}

async function audit(actor: Actor, action: string, entityId: unknown, metadata: Record<string, unknown>, txn: ClientSession | null) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "TimetableSlot", entityId: String(entityId), metadata }], txn ? { session: txn } : {});
}

export async function setSlot(input: unknown, actor: Actor): Promise<Ok | Fail> {
  const parsed = timetableSlotInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid timetable entry" };
  const { sectionId, weekday, period, subjectId, teacherMembershipId } = parsed.data;
  const joint = Boolean(parsed.data.joint && teacherMembershipId); // joint needs a teacher
  const { institutionId } = actor;
  const [section, shape] = await Promise.all([
    Section.findOne({ _id: sectionId, institutionId, status: "ACTIVE" }).lean() as unknown as Promise<{ academicYearId: unknown } | null>,
    timetableShape(institutionId),
  ]);
  if (!section) return { ok: false, error: "Section not found" };
  if (!shape.weekdays.includes(weekday)) return { ok: false, error: "That day is a weekend" };
  if (period > shape.periods) return { ok: false, error: `This school has ${shape.periods} periods a day` };
  if (!(await Subject.exists({ _id: subjectId, institutionId, status: "ACTIVE" }))) return { ok: false, error: "Subject not found" };
  if (teacherMembershipId) {
    // The teacher must actually teach this subject in this section (active assignment).
    const ok = await TeachingAssignment.exists({ institutionId, membershipId: teacherMembershipId, sectionId, subjectId, status: "ACTIVE" });
    if (!ok) return { ok: false, error: "That teacher is not assigned to this subject in this section" };
    // Same teacher at the same time elsewhere is allowed only as a joint class: both rows joint, same subject.
    // (Plain slots are also guarded by a unique index; joint rows are checked here.)
    const clashes = (await TimetableSlot.find({ institutionId, academicYearId: section.academicYearId, teacherMembershipId, weekday, period, sectionId: { $ne: sectionId } }, "subjectId joint").lean()) as unknown as Array<{ subjectId: unknown; joint?: boolean }>;
    if (clashes.length && !(joint && clashes.every((c) => c.joint === true && String(c.subjectId) === subjectId))) {
      return { ok: false, error: "That teacher already has a class at that time. To teach two sections together, mark both as a joint class with the same subject." };
    }
  }
  const key = { institutionId, academicYearId: section.academicYearId, sectionId, weekday, period };
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const before = (await TimetableSlot.findOneAndUpdate(
        key,
        teacherMembershipId ? { $set: { subjectId, teacherMembershipId, joint } } : { $set: { subjectId, joint: false }, $unset: { teacherMembershipId: "" } },
        { upsert: true, new: false, ...opts },
      ).lean()) as unknown as { _id: unknown; subjectId: unknown; teacherMembershipId?: unknown; joint?: boolean } | null;
      await audit(actor, "TIMETABLE_SLOT_SET", `${sectionId}:${weekday}:${period}`, {
        sectionId, weekday, period,
        before: before ? { subjectId: String(before.subjectId), teacherMembershipId: before.teacherMembershipId ? String(before.teacherMembershipId) : null, joint: before.joint === true } : null,
        after: { subjectId, teacherMembershipId: teacherMembershipId ?? null, joint },
      }, txn);
    });
    return { ok: true };
  } catch (e) {
    // The teacher index names teacherMembershipId; anything else is a concurrent write to the same section slot.
    if (isDup(e)) {
      const teacherClash = Boolean((e as { keyPattern?: Record<string, number> }).keyPattern?.teacherMembershipId);
      return { ok: false, error: teacherClash ? "That teacher already has a class at that time" : "Someone just changed this slot. Reload and try again." };
    }
    throw e;
  }
}

export async function clearSlot(input: unknown, actor: Actor): Promise<Ok | Fail> {
  const parsed = timetableSlotKeySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid timetable entry" };
  const { sectionId, weekday, period } = parsed.data;
  const { institutionId } = actor;
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const gone = (await TimetableSlot.findOneAndDelete({ institutionId, sectionId, weekday, period }, opts).lean()) as unknown as { subjectId: unknown; teacherMembershipId?: unknown } | null;
    if (!gone) return;
    await audit(actor, "TIMETABLE_SLOT_CLEARED", `${sectionId}:${weekday}:${period}`, {
      sectionId, weekday, period,
      before: { subjectId: String(gone.subjectId), teacherMembershipId: gone.teacherMembershipId ? String(gone.teacherMembershipId) : null },
    }, txn);
  });
  return { ok: true };
}

/** Subject+teacher pairs that may be placed in a section: its ACTIVE subject assignments. */
export async function sectionChoices(institutionId: unknown, sectionId: string) {
  if (!isObjectIdOrHexString(sectionId)) return [];
  const rows = (await TeachingAssignment.find({ institutionId, sectionId, status: "ACTIVE", subjectId: { $exists: true } }).lean()) as unknown as Array<{ subjectId: unknown; membershipId: unknown }>;
  const n = await names(institutionId, [...new Set(rows.map((r) => String(r.subjectId)))], rows.map((r) => r.membershipId));
  return rows
    .map((r) => ({ value: `${r.subjectId}|${r.membershipId}`, label: `${n.subject.get(String(r.subjectId)) ?? "Subject"} — ${n.teacher.get(String(r.membershipId)) ?? "Teacher"}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
