import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { ROOM_CHECKLIST, can, inspectionInputSchema, inspectionResult, roomChecks, roomInputSchema } from "@schoolos/core";
import { AcademicYear, AuditEvent, Enrollment, GradeLevel, Membership, Room, RoomInspection, Section, TimetableSlot, withOptionalTransaction } from "@schoolos/db";
import { Staff } from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };
type Ok<T = object> = { ok: true } & T;
const fail = (error: string): Fail => ({ ok: false, error });
const NOT_FOUND = fail("Room not found.");
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
const canWrite = (a: Actor) => can(a.role, "rooms:write");
const canRead = (a: Actor) => can(a.role, "rooms:read");

export type RoomView = {
  id: string; name: string; number: string; building: string; floor: string; capacity: number; rows: number | null; columns: number | null;
  facilities: string[]; caretakerMembershipId: string | null; active: boolean; status: string; lastInspection: { at: string; checked: number; total: number } | null; version: number;
};

type Lean = {
  _id: unknown; name: string; number?: string; building?: string; floor?: string; capacity: number; rows?: number; columns?: number; facilities?: string[];
  caretakerMembershipId?: unknown; active: boolean; status: string; lastInspection?: { at?: Date; checked?: number; total?: number }; version: number;
};

const view = (r: Lean): RoomView => ({
  id: String(r._id), name: r.name, number: r.number ?? "", building: r.building ?? "", floor: r.floor ?? "", capacity: r.capacity,
  rows: r.rows ?? null, columns: r.columns ?? null, facilities: r.facilities ?? [], caretakerMembershipId: r.caretakerMembershipId ? String(r.caretakerMembershipId) : null,
  active: r.active, status: r.status, version: r.version,
  lastInspection: r.lastInspection?.at ? { at: r.lastInspection.at.toISOString(), checked: r.lastInspection.checked ?? 0, total: r.lastInspection.total ?? 0 } : null,
});

async function audit(txn: ClientSession | null, actor: Actor, action: string, roomId: unknown, metadata: Record<string, unknown> = {}) {
  await AuditEvent.create([{ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action, entityType: "Room", entityId: String(roomId), metadata }], txn ? { session: txn } : {});
}

/** A caretaker must be an active member of THIS school. */
async function caretakerOk(actor: Actor, id: string): Promise<boolean> {
  if (!id) return true;
  if (!isId(id)) return false;
  return Boolean(await Membership.findOne({ _id: id, institutionId: actor.institutionId, active: true, role: { $nin: ["GUARDIAN", "STUDENT"] } }).lean());
}

export async function listRooms(actor: Actor, includeRetired = false): Promise<RoomView[]> {
  if (!canRead(actor)) return [];
  const rows = (await Room.find({ institutionId: actor.institutionId, ...(includeRetired ? {} : { active: true }) }).sort({ building: 1, name: 1 }).limit(500).lean()) as unknown as Lean[];
  return rows.map(view);
}

const duplicate = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: number }).code === 11000;

export async function createRoom(actor: Actor, input: unknown): Promise<Fail | Ok<{ id: string }>> {
  if (!canWrite(actor)) return fail("You cannot add rooms.");
  const parsed = roomInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid room");
  const d = parsed.data;
  if (!(await caretakerOk(actor, d.caretakerMembershipId))) return fail("Choose a staff member from this school.");
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null) => {
      const [room] = await Room.create([{ ...d, caretakerMembershipId: d.caretakerMembershipId || undefined, nameKey: d.name.toLowerCase(), institutionId: actor.institutionId }], txn ? { session: txn } : {});
      await audit(txn, actor, "ROOM_CREATED", room._id, { name: d.name, capacity: d.capacity });
      return { ok: true as const, id: String(room._id) };
    });
  } catch (e) {
    if (duplicate(e)) return fail("A room with that name already exists.");
    throw e;
  }
}

/** Optimistic edit: the form carries the version it was loaded with; a newer save wins and this one is refused. Before/after audited. */
export async function updateRoom(actor: Actor, roomId: unknown, version: unknown, input: unknown): Promise<Fail | Ok> {
  if (!canWrite(actor)) return fail("You cannot edit rooms.");
  if (!isId(roomId)) return NOT_FOUND;
  const parsed = roomInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid room");
  const d = parsed.data;
  if (!(await caretakerOk(actor, d.caretakerMembershipId))) return fail("Choose a staff member from this school.");
  const v = Number(version);
  if (!Number.isInteger(v)) return fail("Reload the page and try again.");
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
      const opts = txn ? { session: txn } : {};
      const before = (await Room.findOneAndUpdate(
        { _id: roomId, institutionId: actor.institutionId, version: v },
        { $set: { ...d, caretakerMembershipId: d.caretakerMembershipId || null, nameKey: d.name.toLowerCase() }, $inc: { version: 1 } },
        { new: false, ...opts },
      ).lean()) as unknown as Lean | null;
      if (!before) return fail("This room changed since you opened it. Reload and try again.");
      await audit(txn, actor, "ROOM_UPDATED", roomId, { before: { name: before.name, capacity: before.capacity, rows: before.rows ?? null, columns: before.columns ?? null }, after: { name: d.name, capacity: d.capacity, rows: d.rows ?? null, columns: d.columns ?? null } });
      return { ok: true };
    });
  } catch (e) {
    if (duplicate(e)) return fail("A room with that name already exists.");
    throw e;
  }
}

/** Retire or restore. History stays; a retired room is just hidden from the default list. */
export async function setRoomActive(actor: Actor, roomId: unknown, active: boolean): Promise<Fail | Ok> {
  if (!canWrite(actor) || !isId(roomId)) return NOT_FOUND;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const hit = await Room.findOneAndUpdate({ _id: roomId, institutionId: actor.institutionId, active: !active }, { $set: { active }, $inc: { version: 1 } }, { new: true, ...(txn ? { session: txn } : {}) });
    if (!hit) return fail("Nothing to change.");
    await audit(txn, actor, active ? "ROOM_RESTORED" : "ROOM_RETIRED", roomId);
    return { ok: true };
  });
}

/** Record a walk-through. Append-only: the row is never edited; the room keeps a snapshot of the newest one. */
export async function recordInspection(actor: Actor, roomId: unknown, input: unknown): Promise<Fail | Ok<{ result: string }>> {
  if (!canWrite(actor) || !isId(roomId)) return NOT_FOUND;
  const parsed = inspectionInputSchema.safeParse(input);
  if (!parsed.success) return fail("Unknown checklist item.");
  const checked = [...new Set(parsed.data.checked)];
  const result = inspectionResult(checked);
  const now = new Date();
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok<{ result: string }>> => {
    const opts = txn ? { session: txn } : {};
    const room = await Room.findOneAndUpdate(
      { _id: roomId, institutionId: actor.institutionId, active: true },
      { $set: { status: result, lastInspection: { at: now, byMembershipId: actor.membershipId, checked: checked.length, total: ROOM_CHECKLIST.length } } },
      { new: true, ...opts },
    );
    if (!room) return NOT_FOUND;
    await RoomInspection.create([{ institutionId: actor.institutionId, roomId, byMembershipId: actor.membershipId, checked, total: ROOM_CHECKLIST.length, result, note: parsed.data.note }], opts);
    await audit(txn, actor, "ROOM_INSPECTED", roomId, { result, checked: checked.length });
    return { ok: true, result };
  });
}

export async function recentInspections(actor: Actor, roomId: unknown): Promise<Array<{ at: string; result: string; checked: number; total: number; note: string }>> {
  if (!canRead(actor) || !isId(roomId)) return [];
  const rows = (await RoomInspection.find({ institutionId: actor.institutionId, roomId }).sort({ createdAt: -1 }).limit(5).lean()) as unknown as Array<{ createdAt: Date; result: string; checked: string[]; total: number; note?: string }>;
  return rows.map((r) => ({ at: r.createdAt.toISOString(), result: r.result, checked: r.checked.length, total: r.total, note: r.note ?? "" }));
}

/** Caretaker choices: active staff of this school with their profile name. For room editors, so it does not reuse the task manager's staff list. */
export type Caretaker = { membershipId: string; role: string; name: string | null; designation: string | null };
export async function listCaretakers(actor: Actor): Promise<Caretaker[]> {
  if (!canWrite(actor)) return [];
  const members = (await Membership.find({ institutionId: actor.institutionId, active: true, role: { $nin: ["GUARDIAN", "STUDENT"] } }).lean()) as unknown as Array<{ _id: unknown; role: string }>;
  const profiles = (await Staff.find({ institutionId: actor.institutionId, membershipId: { $in: members.map((m) => m._id) } }).lean()) as unknown as Array<{ membershipId: unknown; fullName: string; designation?: string }>;
  const byId = new Map(profiles.map((p) => [String(p.membershipId), p]));
  return members.map((m) => ({ membershipId: String(m._id), role: m.role, name: byId.get(String(m._id))?.fullName ?? null, designation: byId.get(String(m._id))?.designation ?? null }));
}

export type SectionRoomRow = { id: string; name: string; gradeName: string; homeRoomId: string | null; students: number };
export type RoomChecks = { overCapacity: Array<{ sectionId: string; roomId: string; students: number; capacity: number }>; doubleBooked: Array<{ roomId: string; weekday: number; period: number; sectionIds: string[] }>; withoutRoom: string[]; notReady: string[] };
export type RoomOverview = { sections: SectionRoomRow[]; checks: RoomChecks; rooms: Array<{ id: string; name: string }> };

/** Current-year sections with their home room and student count, plus the room problems found from them and the timetable. */
export async function roomOverview(actor: Actor): Promise<RoomOverview> {
  const empty = { sections: [], rooms: [], checks: { overCapacity: [], doubleBooked: [], withoutRoom: [], notReady: [] } };
  if (!canRead(actor)) return empty;
  const { institutionId } = actor;
  const year = (await AcademicYear.findOne({ institutionId, isCurrent: true }).lean()) as unknown as { _id: unknown } | null;
  if (!year) return empty;
  const [rooms, sections, grades, counts, slots] = await Promise.all([
    Room.find({ institutionId, active: true }).lean() as unknown as Promise<Lean[]>,
    Section.find({ institutionId, academicYearId: year._id, status: "ACTIVE" }).sort({ name: 1 }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; gradeLevelId: unknown; homeRoomId?: unknown }>>,
    GradeLevel.find({ institutionId }).lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>,
    Enrollment.aggregate([{ $match: { institutionId: new mongoose.Types.ObjectId(String(institutionId)), academicYearId: year._id, status: "ACTIVE" } }, { $group: { _id: "$sectionId", n: { $sum: 1 } } }]) as Promise<Array<{ _id: unknown; n: number }>>,
    TimetableSlot.find({ institutionId, academicYearId: year._id }).lean() as unknown as Promise<Array<{ sectionId: unknown; weekday: number; period: number; joint?: boolean; roomId?: unknown }>>,
  ]);
  const gradeName = new Map(grades.map((g) => [String(g._id), g.name]));
  const count = new Map(counts.map((c) => [String(c._id), c.n]));
  const rows: SectionRoomRow[] = sections.map((s) => ({ id: String(s._id), name: s.name, gradeName: gradeName.get(String(s.gradeLevelId)) ?? "", homeRoomId: s.homeRoomId ? String(s.homeRoomId) : null, students: count.get(String(s._id)) ?? 0 }));
  const checks: RoomChecks = roomChecks({
    rooms: rooms.map((r) => ({ id: String(r._id), capacity: r.capacity, status: r.status })),
    sections: rows,
    slots: slots.map((x) => ({ sectionId: String(x.sectionId), weekday: x.weekday, period: x.period, joint: Boolean(x.joint), ...(x.roomId ? { roomId: String(x.roomId) } : {}) })),
  });
  return { sections: rows, checks, rooms: rooms.map((r) => ({ id: String(r._id), name: r.name })) };
}

/** Set or clear a section's home room. Both must belong to this school; the room must be active. */
export async function assignHomeRoom(actor: Actor, sectionId: unknown, roomId: unknown): Promise<Fail | Ok> {
  if (!canWrite(actor)) return fail("You cannot assign rooms.");
  if (!isId(sectionId)) return fail("Section not found.");
  const clearing = roomId === "" || roomId === null || roomId === undefined;
  if (!clearing && !isId(roomId)) return NOT_FOUND;
  const { institutionId } = actor;
  if (!clearing && !(await Room.findOne({ _id: roomId, institutionId, active: true }).lean())) return NOT_FOUND;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | Ok> => {
    const opts = txn ? { session: txn } : {};
    const before = (await Section.findOneAndUpdate(
      { _id: sectionId, institutionId, status: "ACTIVE" },
      clearing ? { $unset: { homeRoomId: 1 } } : { $set: { homeRoomId: roomId } },
      { new: false, ...opts },
    ).lean()) as unknown as { homeRoomId?: unknown } | null;
    if (!before) return fail("Section not found.");
    await audit(txn, actor, "SECTION_ROOM_SET", sectionId, { before: before.homeRoomId ? String(before.homeRoomId) : null, after: clearing ? null : String(roomId) });
    return { ok: true };
  });
}
