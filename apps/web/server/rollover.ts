import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { can, planRollover, rolloverInputSchema } from "@schoolos/core";
import { AcademicYear, AuditEvent, Membership, Room, Section, Subject, TeachingAssignment, TimetableSlot, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
type Year = { _id: unknown; name: string; status: string };
type Sec = { _id: unknown; gradeLevelId: unknown; name: string; campusId?: unknown; homeRoomId?: unknown };
type Slot = { sectionId: unknown; weekday: number; period: number; subjectId: unknown; teacherMembershipId?: unknown; joint?: boolean; roomId?: unknown };
type Assign = { membershipId: unknown; sectionId: unknown; subjectId?: unknown };

async function load(actor: Actor, input: unknown) {
  if (!can(actor.role, "promotion:manage")) return fail("You cannot manage the year rollover.");
  const p = rolloverInputSchema.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the years.");
  const { institutionId } = actor;
  const [from, to] = await Promise.all([
    AcademicYear.findOne({ _id: p.data.fromYearId, institutionId }).lean() as unknown as Promise<Year | null>,
    AcademicYear.findOne({ _id: p.data.toYearId, institutionId }).lean() as unknown as Promise<Year | null>,
  ]);
  if (!from || !to) return fail("Academic year not found");
  if (to.status === "ARCHIVED") return fail("The new year is archived.");
  const [source, target, assigns, slots] = await Promise.all([
    Section.find({ institutionId, academicYearId: from._id, status: { $ne: "ARCHIVED" } }).lean() as unknown as Promise<Sec[]>,
    Section.find({ institutionId, academicYearId: to._id }).lean() as unknown as Promise<Sec[]>,
    p.data.copyTeachers ? (TeachingAssignment.find({ institutionId, academicYearId: from._id, status: "ACTIVE" }).lean() as unknown as Promise<Assign[]>) : Promise.resolve([] as Assign[]),
    p.data.copyTimetable ? (TimetableSlot.find({ institutionId, academicYearId: from._id }).lean() as unknown as Promise<Slot[]>) : Promise.resolve([] as Slot[]),
  ]);
  const plan = planRollover(source.map((s) => ({ id: String(s._id), gradeLevelId: String(s.gradeLevelId), name: s.name })), target.map((s) => ({ id: String(s._id), gradeLevelId: String(s.gradeLevelId), name: s.name })));
  return { ok: true as const, p: p.data, from, to, source, assigns, slots, plan, institutionId };
}

export type RolloverPreview = { from: string; to: string; newSections: number; existingSections: number; teacherLinks: number; timetableSlots: number };

/** What a rollover would copy. Nothing is written. */
export async function previewRollover(actor: Actor, input: unknown): Promise<Fail | ({ ok: true } & RolloverPreview)> {
  const c = await load(actor, input);
  if (!c.ok) return c;
  return { ok: true, from: c.from.name, to: c.to.name, newSections: c.plan.toCreate.length, existingSections: c.plan.existing.length, teacherLinks: c.assigns.length, timetableSlots: c.slots.length };
}

/**
 * Copy sections (same class, name, campus, home room) and, if asked, the active teacher assignments into the new year.
 * Safe to run twice: every row is an upsert on its natural key, so nothing is duplicated and nothing existing is changed.
 * Students are not moved here; that is the reviewed promotion step. Subjects belong to a class, so they carry over as they are.
 */
export async function applyRollover(actor: Actor, input: unknown): Promise<Fail | { ok: true; sectionsCreated: number; teachersLinked: number; slotsCopied: number }> {
  const c = await load(actor, input);
  if (!c.ok) return c;
  const { institutionId, to, from } = c;
  const idMap = new Map(c.plan.existing.map((e) => [e.sourceId, e.targetId]));
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true; sectionsCreated: number; teachersLinked: number; slotsCopied: number }> => {
    const opts = txn ? { session: txn } : {};
    let sectionsCreated = 0;
    for (const s of c.plan.toCreate) {
      const src = c.source.find((x) => String(x._id) === s.id) as Sec;
      const r = await Section.updateOne(
        { institutionId, academicYearId: to._id, gradeLevelId: src.gradeLevelId, name: src.name },
        { $setOnInsert: { status: "ACTIVE", ...(src.campusId ? { campusId: src.campusId } : {}), ...(src.homeRoomId ? { homeRoomId: src.homeRoomId } : {}) } },
        { upsert: true, ...opts },
      );
      sectionsCreated += r.upsertedCount;
    }
    const fresh = (await Section.find({ institutionId, academicYearId: to._id }, "gradeLevelId name").lean() as unknown as Sec[]);
    for (const s of c.source) {
      const t = fresh.find((x) => String(x.gradeLevelId) === String(s.gradeLevelId) && x.name.trim().toLowerCase() === s.name.trim().toLowerCase());
      if (t) idMap.set(String(s._id), String(t._id));
    }
    let teachersLinked = 0;
    if (c.assigns.length) {
      const active = new Set((await Membership.find({ institutionId, active: true, _id: { $in: [...new Set(c.assigns.map((a) => a.membershipId))] } }, "_id").lean() as unknown as Array<{ _id: unknown }>).map((m) => String(m._id)));
      for (const a of c.assigns) {
        const target = idMap.get(String(a.sectionId));
        if (!target || !active.has(String(a.membershipId))) continue;
        // A section-wide row must have NO subjectId field (attendance looks for $exists:false), so match it with an operator, which an upsert never copies into the new row.
        const key = { institutionId, membershipId: a.membershipId, sectionId: target, status: "ACTIVE", subjectId: a.subjectId ? a.subjectId : { $exists: false } };
        const r = await TeachingAssignment.updateOne(key, { $setOnInsert: { academicYearId: to._id } }, { upsert: true, ...opts });
        teachersLinked += r.upsertedCount;
      }
    }
    // Timetable: only for sections that now exist in the new year. A teacher is kept only if they hold an ACTIVE assignment for that
    // section and subject in the new year and are not already busy at that time (joint classes excepted); otherwise the period is copied without one.
    let slotsCopied = 0;
    if (c.slots.length) {
      const subjectIds = [...new Set(c.slots.map((s) => String(s.subjectId)))];
      const okSubjects = new Set((await Subject.find({ institutionId, _id: { $in: subjectIds } }, "_id").lean() as unknown as Array<{ _id: unknown }>).map((x) => String(x._id)));
      const targetSections = [...new Set(c.slots.map((s) => idMap.get(String(s.sectionId))).filter(Boolean))];
      const assigned = new Set((await TeachingAssignment.find({ institutionId, status: "ACTIVE", sectionId: { $in: targetSections }, subjectId: { $exists: true } }, "membershipId sectionId subjectId").lean() as unknown as Array<{ membershipId: unknown; sectionId: unknown; subjectId: unknown }>).map((a) => `${a.membershipId}|${a.sectionId}|${a.subjectId}`));
      const busy = new Set((await TimetableSlot.find({ institutionId, academicYearId: to._id, teacherMembershipId: { $type: "objectId" }, joint: false }, "teacherMembershipId weekday period").lean() as unknown as Array<{ teacherMembershipId: unknown; weekday: number; period: number }>).map((x) => `${x.teacherMembershipId}|${x.weekday}|${x.period}`));
      const activeRooms = new Set((await Room.find({ institutionId, active: true, _id: { $in: [...new Set(c.slots.map((s) => s.roomId).filter(Boolean).map(String))] } }, "_id").lean() as unknown as Array<{ _id: unknown }>).map((r) => String(r._id)));
      const roomBusy = new Set((await TimetableSlot.find({ institutionId, academicYearId: to._id, roomId: { $type: "objectId" }, joint: false }, "roomId weekday period").lean() as unknown as Array<{ roomId: unknown; weekday: number; period: number }>).map((x) => `${x.roomId}|${x.weekday}|${x.period}`));
      for (const s of c.slots) {
        const target = idMap.get(String(s.sectionId));
        if (!target || !okSubjects.has(String(s.subjectId))) continue;
        let teacher: unknown = null;
        if (s.teacherMembershipId && assigned.has(`${s.teacherMembershipId}|${target}|${s.subjectId}`)) {
          const k = `${s.teacherMembershipId}|${s.weekday}|${s.period}`;
          if (s.joint || !busy.has(k)) { teacher = s.teacherMembershipId; if (!s.joint) busy.add(k); }
        }
        // A period's own room is kept only if the room is still active and not already taken then; otherwise the section's home room applies.
        let room: unknown = null;
        if (s.roomId && activeRooms.has(String(s.roomId))) {
          const rk = `${s.roomId}|${s.weekday}|${s.period}`;
          if (s.joint || !roomBusy.has(rk)) { room = s.roomId; if (!s.joint) roomBusy.add(rk); }
        }
        const r = await TimetableSlot.updateOne(
          { institutionId, sectionId: target, weekday: s.weekday, period: s.period },
          { $setOnInsert: { academicYearId: to._id, subjectId: s.subjectId, joint: Boolean(s.joint), ...(teacher ? { teacherMembershipId: teacher } : {}), ...(room ? { roomId: room } : {}) } },
          { upsert: true, ...opts },
        );
        slotsCopied += r.upsertedCount;
      }
    }
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "YEAR_ROLLOVER", entityType: "AcademicYear", entityId: String(to._id), metadata: { from: from.name, to: to.name, sectionsCreated, teachersLinked, slotsCopied, copyTeachers: c.p.copyTeachers, copyTimetable: c.p.copyTimetable } }], opts);
    return { ok: true, sectionsCreated, teachersLinked, slotsCopied };
  });
}
