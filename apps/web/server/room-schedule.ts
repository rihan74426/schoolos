import "server-only";
import mongoose from "mongoose";
import { can } from "@schoolos/core";
import { AcademicYear, GradeLevel, Room, Section, Subject, TimetableSlot } from "@schoolos/db";
import type { Actor } from "./auth";
import { timetableShape } from "./timetable";

type SecDoc = { _id: unknown; name: string; gradeLevelId: unknown; homeRoomId?: unknown };
type SlotDoc = { sectionId: unknown; weekday: number; period: number; subjectId: unknown; teacherMembershipId?: unknown; joint?: boolean; roomId?: unknown };

async function currentYearData(actor: Actor) {
  const { institutionId } = actor;
  const year = (await AcademicYear.findOne({ institutionId, isCurrent: true }).lean()) as unknown as { _id: unknown } | null;
  if (!year) return null;
  const [sections, slots, levels] = await Promise.all([
    Section.find({ institutionId, academicYearId: year._id }).lean() as unknown as Promise<SecDoc[]>,
    TimetableSlot.find({ institutionId, academicYearId: year._id }).lean() as unknown as Promise<SlotDoc[]>,
    GradeLevel.find({ institutionId }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
  ]);
  const lvl = new Map(levels.map((l) => [String(l._id), l.name]));
  const label = new Map(sections.map((s) => [String(s._id), `${lvl.get(String(s.gradeLevelId)) ?? "Class"} ${s.name}`]));
  const home = new Map(sections.filter((s) => s.homeRoomId).map((s) => [String(s._id), String(s.homeRoomId)]));
  return { slots: slots.map((s) => ({ ...s, sectionId: String(s.sectionId) })), label, home };
}

/** One room's week this year: which section uses it in each period (own room or home room). */
export async function getRoomSchedule(actor: Actor, roomId: unknown) {
  if (!can(actor.role, "rooms:read") || !mongoose.isObjectIdOrHexString(roomId)) return null;
  const { institutionId } = actor;
  const room = (await Room.findOne({ _id: roomId, institutionId }, "name capacity").lean()) as unknown as { name: string; capacity: number } | null;
  if (!room) return null;
  const d = await currentYearData(actor);
  const shape = await timetableShape(institutionId);
  if (!d) return { room, shape, slots: [] as Array<{ weekday: number; period: number; subject: string; section: string }> };
  const mine = d.slots.filter((s) => (s.roomId ? String(s.roomId) : d.home.get(s.sectionId)) === String(roomId));
  const subs = (await Subject.find({ institutionId, _id: { $in: [...new Set(mine.map((s) => String(s.subjectId)))] } }, "name").lean()) as unknown as Array<{ _id: unknown; name: string }>;
  const sn = new Map(subs.map((s) => [String(s._id), s.name]));
  return { room, shape, slots: mine.map((s) => ({ weekday: s.weekday, period: s.period, subject: sn.get(String(s.subjectId)) ?? "—", section: d.label.get(s.sectionId) ?? "—" })) };
}
