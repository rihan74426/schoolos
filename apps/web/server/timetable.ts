import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { roomClashes, schoolWeekdays, timetableSlotInputSchema, timetableSlotKeySchema } from "@schoolos/core";
import { AuditEvent, Enrollment, GradeLevel, Room, Section, Staff, Subject, TeachingAssignment, TimetableSlot, withOptionalTransaction } from "@schoolos/db";
import { getInstitutionPolicy } from "./policy";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
type Ok = { ok: true; warning?: string };
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;
const DEFAULT_PERIODS = 7;

/** School days and period count come from policy (data), with safe fallbacks when no policy exists yet. */
export async function timetableShape(institutionId: unknown) {
  const p = (await getInstitutionPolicy(institutionId))?.policy as { calendar?: { weekendDays?: number[]; periodsPerDay?: number; periodTimes?: string[] } } | undefined;
  const periods = p?.calendar?.periodsPerDay ?? DEFAULT_PERIODS;
  return { weekdays: schoolWeekdays(p?.calendar?.weekendDays ?? []), periods: Math.min(Math.max(periods, 1), 12), times: p?.calendar?.periodTimes ?? [] };
}

type SlotRow = { _id: unknown; weekday: number; period: number; subjectId: unknown; teacherMembershipId?: unknown; sectionId?: unknown; joint?: boolean; roomId?: unknown };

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

/** Rows get a room name: the period's own room, else `homeRoom(row)` (the section's home room). */
async function decorate(institutionId: unknown, rows: SlotRow[], extra?: (r: SlotRow) => Record<string, unknown>, homeRoom?: (r: SlotRow) => unknown) {
  const n = await names(institutionId, [...new Set(rows.map((r) => String(r.subjectId)))], [...new Set(rows.map((r) => r.teacherMembershipId).filter(Boolean).map(String))]);
  const roomIds = [...new Set(rows.map((r) => r.roomId ?? homeRoom?.(r)).filter(Boolean).map(String))];
  const rooms = roomIds.length ? ((await Room.find({ institutionId, _id: { $in: roomIds } }, "name").lean()) as unknown as Array<{ _id: unknown; name: string }>) : [];
  const roomName = new Map(rooms.map((x) => [String(x._id), x.name]));
  return rows.map((r) => ({
    room: roomName.get(String(r.roomId ?? homeRoom?.(r) ?? "")) ?? "",
    roomOwn: Boolean(r.roomId),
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
  const section = (await Section.findOne({ _id: sectionId, institutionId }).lean()) as unknown as { academicYearId: unknown; homeRoomId?: unknown } | null;
  if (!section) return null;
  const rows = (await TimetableSlot.find({ institutionId, sectionId, academicYearId: section.academicYearId }).lean()) as unknown as SlotRow[];
  return { shape: await timetableShape(institutionId), slots: await decorate(institutionId, rows, undefined, () => section.homeRoomId) };
}

/** One teacher's week, optionally limited to some sections (e.g. the current year). Always scoped by institution. */
export async function getTeacherTimetable(institutionId: unknown, membershipId: unknown, sectionIds?: string[]) {
  const rows = (await TimetableSlot.find({ institutionId, teacherMembershipId: membershipId, ...(sectionIds ? { sectionId: { $in: sectionIds } } : {}) }).lean()) as unknown as SlotRow[];
  const used = [...new Set(rows.map((r) => String(r.sectionId)))];
  const sections = used.length ? ((await Section.find({ institutionId, _id: { $in: used } }).lean()) as unknown as Array<{ _id: unknown; name: string; gradeLevelId: unknown; academicYearId: unknown; homeRoomId?: unknown }>) : [];
  const levels = sections.length ? ((await GradeLevel.find({ institutionId, _id: { $in: sections.map((s) => s.gradeLevelId) } }).lean()) as unknown as Array<{ _id: unknown; name: string }>) : [];
  const lvl = new Map(levels.map((l) => [String(l._id), l.name]));
  const label = new Map(sections.map((s) => [String(s._id), `${lvl.get(String(s.gradeLevelId)) ?? "Class"} – ${s.name}`]));
  return { shape: await timetableShape(institutionId), slots: await decorate(institutionId, rows, (r) => ({ section: label.get(String(r.sectionId)) ?? "—" }), (r) => sections.find((x) => String(x._id) === String(r.sectionId))?.homeRoomId) };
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
  const { sectionId, weekday, period, subjectId, teacherMembershipId, roomId } = parsed.data;
  const joint = Boolean(parsed.data.joint && teacherMembershipId); // joint needs a teacher
  const { institutionId } = actor;
  const [section, shape] = await Promise.all([
    Section.findOne({ _id: sectionId, institutionId, status: "ACTIVE" }).lean() as unknown as Promise<{ academicYearId: unknown; homeRoomId?: unknown } | null>,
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
  let warning: string | undefined;
  const room = roomId ? ((await Room.findOne({ _id: roomId, institutionId, active: true }, "name capacity").lean()) as unknown as { name: string; capacity: number } | null) : null;
  if (roomId && !room) return { ok: false, error: "কক্ষ পাওয়া যায়নি" };
  // The room this period would use (own, else home room) must be free then. Checked on the whole hour of the week, not only explicit rooms.
  const effective = roomId ?? (section.homeRoomId ? String(section.homeRoomId) : null);
  if (effective) {
    const atTime = (await TimetableSlot.find({ institutionId, academicYearId: section.academicYearId, weekday, period, sectionId: { $ne: sectionId } }).lean()) as unknown as Array<SlotRow & { sectionId: unknown }>;
    const others = atTime.length ? ((await Section.find({ institutionId, _id: { $in: atTime.map((x) => x.sectionId) } }, "homeRoomId").lean()) as unknown as Array<{ _id: unknown; homeRoomId?: unknown }>) : [];
    const home = new Map(others.filter((x) => x.homeRoomId).map((x) => [String(x._id), String(x.homeRoomId)]));
    if (section.homeRoomId) home.set(String(sectionId), String(section.homeRoomId));
    const mine = { sectionId: String(sectionId), weekday, period, subjectId, teacherMembershipId, joint, ...(roomId ? { roomId } : {}) };
    const clash = roomClashes([...atTime.map((x) => ({ ...x, sectionId: String(x.sectionId) })), mine], home).find((c) => c.roomId === String(effective) && c.sectionIds.includes(String(sectionId)));
    if (clash) return { ok: false, error: "ওই সময়ে কক্ষটি অন্য শাখা ব্যবহার করছে। অন্য কক্ষ বেছে নিন, অথবা একই শিক্ষক ও বিষয়ে দুটিকেই যৌথ ক্লাস করুন।" };
    const cap = room ? room.capacity : ((await Room.findOne({ _id: effective, institutionId }, "capacity").lean()) as unknown as { capacity: number } | null)?.capacity;
    if (cap) {
      const n = await Enrollment.countDocuments({ institutionId, sectionId, academicYearId: section.academicYearId, status: "ACTIVE" });
      if (n > cap) warning = `কক্ষে ${cap} জন বসতে পারে, কিন্তু শাখায় ${n} জন শিক্ষার্থী আছে।`;
    }
  }
  const key = { institutionId, academicYearId: section.academicYearId, sectionId, weekday, period };
  const unset = { ...(teacherMembershipId ? {} : { teacherMembershipId: "" }), ...(roomId ? {} : { roomId: "" }) };
  const update = { $set: { subjectId, joint, ...(teacherMembershipId ? { teacherMembershipId } : {}), ...(roomId ? { roomId } : {}) }, ...(Object.keys(unset).length ? { $unset: unset } : {}) };
  try {
    await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      const before = (await TimetableSlot.findOneAndUpdate(
        key,
        update,
        { upsert: true, new: false, ...opts },
      ).lean()) as unknown as { _id: unknown; subjectId: unknown; teacherMembershipId?: unknown; joint?: boolean; roomId?: unknown } | null;
      await audit(actor, "TIMETABLE_SLOT_SET", `${sectionId}:${weekday}:${period}`, {
        sectionId, weekday, period,
        before: before ? { subjectId: String(before.subjectId), teacherMembershipId: before.teacherMembershipId ? String(before.teacherMembershipId) : null, joint: before.joint === true, roomId: before.roomId ? String(before.roomId) : null } : null,
        after: { subjectId, teacherMembershipId: teacherMembershipId ?? null, joint, roomId: roomId ?? null },
      }, txn);
    });
    return warning ? { ok: true, warning } : { ok: true };
  } catch (e) {
    // The teacher index names teacherMembershipId; anything else is a concurrent write to the same section slot.
    if (isDup(e)) {
      const kp = (e as { keyPattern?: Record<string, number> }).keyPattern;
      if (kp?.roomId) return { ok: false, error: "ওই সময়ে কক্ষটি আগেই ব্যবহৃত হচ্ছে" };
      const teacherClash = Boolean(kp?.teacherMembershipId);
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

/** Active rooms to pick for a period. Caller has already checked timetable:write. */
export async function roomChoices(institutionId: unknown): Promise<Array<{ id: string; label: string }>> {
  const rooms = (await Room.find({ institutionId, active: true }, "name capacity").sort({ name: 1 }).lean()) as unknown as Array<{ _id: unknown; name: string; capacity: number }>;
  return rooms.map((r) => ({ id: String(r._id), label: `${r.name} (${r.capacity})` }));
}
