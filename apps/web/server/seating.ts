import "server-only";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { ACCOMMODATION_KINDS, autoSeat, can, frontRowMisses, scheduleConflicts, seatsOf } from "@schoolos/core";
import { Assessment, AuditEvent, Exam, ExamAccommodation, ExamSeat, Room, Student, withOptionalTransaction } from "@schoolos/db";
import type { Actor } from "./auth";
import { examCandidates, examSectionIds } from "./candidates";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const isId = (v: unknown) => mongoose.isObjectIdOrHexString(v);
const MAX_STUDENTS = 2000;
const fullName = (s: { firstName: string; lastName?: string }) => [s.firstName, s.lastName].filter(Boolean).join(" ");

type RoomDoc = { _id: unknown; name: string; capacity: number; rows?: number; columns?: number };
const asRoom = (r: RoomDoc) => ({ id: String(r._id), capacity: r.capacity, rows: r.rows, columns: r.columns });

/** Seating changes who sits where, so it needs the exam-setup permission and an exam that is not published. */
async function loadExam(actor: Actor, examId: unknown) {
  if (!can(actor.role, "exams:write")) return fail("You cannot change seating.");
  if (!isId(examId)) return fail("Exam not found");
  const exam = (await Exam.findOne({ _id: examId, institutionId: actor.institutionId }).lean()) as unknown as { _id: unknown; status: string } | null;
  if (!exam) return fail("Exam not found");
  if (exam.status === "PUBLISHED") return fail("A published exam cannot be re-seated");
  return { ok: true as const, exam };
}

type Slot = { id: string; date?: string; startTime?: string; endTime?: string };
const slotsOf = async (institutionId: unknown, examId: unknown): Promise<Slot[]> =>
  ((await Assessment.find({ institutionId, examId }).lean()) as unknown as Array<{ _id: unknown; date?: string; startTime?: string; endTime?: string }>)
    .map((a) => ({ id: String(a._id), date: a.date, startTime: a.startTime, endTime: a.endTime }));

/** A room cannot hold two exams at overlapping times. Only exams that already have seats in the room, and only timed papers, are compared. */
async function roomClash(actor: Actor, examId: unknown, roomIds: string[]): Promise<string | null> {
  const { institutionId } = actor;
  const mine = (await slotsOf(institutionId, examId)).filter((s) => s.date && s.startTime && s.endTime);
  if (!mine.length) return null;
  const others = (await ExamSeat.distinct("examId", { institutionId, roomId: { $in: roomIds }, examId: { $ne: examId } })) as unknown[];
  for (const other of others) {
    const theirs = await slotsOf(institutionId, other);
    // Different exams (different classes) can share a day, so compare every pair of timed slots across the two exams.
    for (const a of mine) for (const b of theirs) {
      if (a.date === b.date && b.startTime && b.endTime && scheduleConflicts([{ ...a, id: "a" }, { ...b, id: "b" }]).length) {
        const name = ((await Exam.findOne({ _id: other, institutionId }).lean()) as unknown as { name: string } | null)?.name ?? "another exam";
        return `A chosen room is already used by ${name} on ${a.date} (${b.startTime}-${b.endTime}).`;
      }
    }
  }
  return null;
}

export async function generateSeatingPlan(actor: Actor, examId: unknown, roomIds: unknown, separateSections: boolean, audience: Record<string, string> = {}): Promise<Fail | { ok: true; seated: number }> {
  const ctx = await loadExam(actor, examId);
  if (!ctx.ok) return ctx;
  const ids = Array.isArray(roomIds) ? [...new Set(roomIds.map(String))] : [];
  if (!ids.length || !ids.every(isId)) return fail("Choose at least one room.");
  const { institutionId } = actor;
  const rooms = (await Room.find({ institutionId, active: true, _id: { $in: ids } }).lean()) as unknown as RoomDoc[];
  if (rooms.length !== ids.length) return fail("Choose rooms from this school.");
  const aud = (id: string) => (audience[id] === "MALE" || audience[id] === "FEMALE" ? audience[id] : "ALL");
  const ordered = ids.map((id) => ({ ...(rooms.find((r) => String(r._id) === id) as RoomDoc), audience: aud(id) }));
  const kids = (await examCandidates(institutionId, examId, { limit: MAX_STUDENTS + 1 })).students;
  if (kids.length > MAX_STUDENTS) return fail(`Too many students for one plan (limit ${MAX_STUDENTS}).`);
  const front = new Set(((await ExamAccommodation.find({ institutionId, examId, kind: "FRONT_ROW" }, "studentId").lean()) as unknown as Array<{ studentId: unknown }>).map((a) => String(a.studentId)));
  const plan = autoSeat({ students: kids.map((k) => ({ id: String(k._id), sectionId: String(k.sectionId), roll: k.studentNumber, gender: k.gender, frontRow: front.has(String(k._id)) })), rooms: ordered.map((r) => ({ ...asRoom(r), audience: r.audience })), separateSections });
  if (!plan.ok || !plan.seats) return fail(plan.error ?? "Could not seat the students.");
  const seats = plan.seats;
  const clash = await roomClash(actor, examId, ids);
  if (clash) return fail(clash);
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    await ExamSeat.deleteMany({ institutionId, examId }, opts);
    await ExamSeat.insertMany(seats.map((s: { studentId: string; roomId: string; row: number; column: number }) => ({ institutionId, examId, ...s })), opts);
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "SEATING_GENERATED", entityType: "Exam", entityId: String(examId), metadata: { rooms: ids.length, students: seats.length, separateSections, boysRooms: ids.filter((i) => aud(i) === "MALE").length, girlsRooms: ids.filter((i) => aud(i) === "FEMALE").length } }], opts);
  });
  return { ok: true, seated: seats.length };
}

/** Move one candidate (by student number) to a free seat. The unique indexes make a taken seat fail even under a race. */
export async function moveCandidate(actor: Actor, examId: unknown, studentNumber: string, roomId: unknown, row: unknown, column: unknown): Promise<Fail | { ok: true }> {
  const ctx = await loadExam(actor, examId);
  if (!ctx.ok) return ctx;
  if (!isId(roomId)) return fail("Choose a room.");
  const r = Number(row), c = Number(column);
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 1 || c < 1) return fail("Enter a row and column of 1 or more.");
  const { institutionId } = actor;
  const room = (await Room.findOne({ _id: roomId, institutionId, active: true }).lean()) as unknown as RoomDoc | null;
  if (!room) return fail("Choose a room from this school.");
  if (!room.rows || !room.columns || r > room.rows || c > room.columns) return fail("That seat is outside the room's layout.");
  const student = (await Student.findOne({ institutionId, studentNumber: studentNumber.trim() }, "_id").lean()) as unknown as { _id: unknown } | null;
  const seat = student ? await ExamSeat.findOne({ institutionId, examId, studentId: student._id }).lean() : null;
  if (!student || !seat) return fail("That student is not in this seating plan.");
  const seated = await ExamSeat.countDocuments({ institutionId, examId, roomId });
  const sameRoom = String((seat as unknown as { roomId: unknown }).roomId) === String(roomId);
  if (!sameRoom && seated >= seatsOf(asRoom(room))) return fail("That room is full.");
  if (!sameRoom) { const clash = await roomClash(actor, examId, [String(roomId)]); if (clash) return fail(clash); }
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
      const opts = txn ? { session: txn } : {};
      const before = (await ExamSeat.findOneAndUpdate({ institutionId, examId, studentId: student._id }, { $set: { roomId, row: r, column: c } }, { new: false, ...opts }).lean()) as unknown as { roomId: unknown; row: number; column: number } | null;
      if (!before) return fail("That student is not in this seating plan.");
      await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "SEAT_MOVED", entityType: "Exam", entityId: String(examId), metadata: { studentId: String(student._id), before: { room: String(before.roomId), row: before.row, column: before.column }, after: { room: String(roomId), row: r, column: c } } }], opts);
      return { ok: true };
    });
  } catch (e) {
    if (typeof e === "object" && e !== null && (e as { code?: number }).code === 11000) return fail("That seat is already taken.");
    throw e;
  }
}

export async function clearSeatingPlan(actor: Actor, examId: unknown): Promise<Fail | { ok: true }> {
  const ctx = await loadExam(actor, examId);
  if (!ctx.ok) return ctx;
  const { institutionId } = actor;
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    await ExamSeat.deleteMany({ institutionId, examId }, opts);
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "SEATING_CLEARED", entityType: "Exam", entityId: String(examId), metadata: {} }], opts);
  });
  return { ok: true };
}

export type Accommodation = { id: string; studentId: string; studentNumber: string; name: string; kind: string; note: string };

/** Record a need for one candidate (by student number). The student must be an active candidate of this exam. */
export async function setAccommodation(actor: Actor, examId: unknown, studentNumber: string, kind: unknown, note: unknown): Promise<Fail | { ok: true }> {
  const ctx = await loadExam(actor, examId);
  if (!ctx.ok) return ctx;
  if (typeof kind !== "string" || !ACCOMMODATION_KINDS.includes(kind)) return fail("প্রয়োজনের ধরন সঠিক নয়।");
  const text = typeof note === "string" ? note.trim().slice(0, 200) : "";
  const { institutionId } = actor;
  const student = (await Student.findOne({ institutionId, studentNumber: String(studentNumber).trim(), status: "ACTIVE" }, "_id sectionId").lean()) as unknown as { _id: unknown; sectionId: unknown } | null;
  const sectionIds = await examSectionIds(institutionId, examId);
  if (!student || !sectionIds.includes(String(student.sectionId))) return fail("শিক্ষার্থী এই পরীক্ষার পরীক্ষার্থী নয়।");
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    await ExamAccommodation.updateOne({ institutionId, examId, studentId: student._id, kind }, { $set: { note: text } }, { upsert: true, ...opts });
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "EXAM_ACCOMMODATION_SET", entityType: "Exam", entityId: String(examId), metadata: { studentId: String(student._id), kind } }], opts);
  });
  return { ok: true };
}

export async function removeAccommodation(actor: Actor, examId: unknown, accommodationId: unknown): Promise<Fail | { ok: true }> {
  const ctx = await loadExam(actor, examId);
  if (!ctx.ok) return ctx;
  if (!isId(accommodationId)) return fail("পাওয়া যায়নি।");
  const { institutionId } = actor;
  return withOptionalTransaction(async (txn: ClientSession | null): Promise<Fail | { ok: true }> => {
    const opts = txn ? { session: txn } : {};
    const gone = (await ExamAccommodation.findOneAndDelete({ _id: accommodationId, institutionId, examId }, opts).lean()) as unknown as { studentId: unknown; kind: string } | null;
    if (!gone) return fail("পাওয়া যায়নি।");
    await AuditEvent.create([{ institutionId, actorMembershipId: actor.membershipId, action: "EXAM_ACCOMMODATION_REMOVED", entityType: "Exam", entityId: String(examId), metadata: { studentId: String(gone.studentId), kind: gone.kind } }], opts);
    return { ok: true };
  });
}

/** Needs recorded for this exam, with names. Leadership and coordinators only (it lists students). */
export async function listAccommodations(actor: Actor, examId: unknown): Promise<Accommodation[]> {
  if (!can(actor.role, "exams:any-section") || !isId(examId)) return [];
  const { institutionId } = actor;
  const rows = (await ExamAccommodation.find({ institutionId, examId }).lean()) as unknown as Array<{ _id: unknown; studentId: unknown; kind: string; note?: string }>;
  if (!rows.length) return [];
  const kids = (await Student.find({ institutionId, _id: { $in: rows.map((r) => r.studentId) } }, "studentNumber firstName lastName").lean()) as unknown as Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string }>;
  const who = new Map(kids.map((k) => [String(k._id), k]));
  return rows.map((r) => { const k = who.get(String(r.studentId)); return { id: String(r._id), studentId: String(r.studentId), studentNumber: k?.studentNumber ?? "", name: k ? fullName(k) : "—", kind: r.kind, note: r.note ?? "" }; })
    .sort((a, b) => a.studentNumber.localeCompare(b.studentNumber, undefined, { numeric: true }));
}

/** Candidates who need the front row but sit further back (after a manual move or when the first room is too small). */
export async function frontRowProblems(actor: Actor, examId: unknown): Promise<string[]> {
  if (!can(actor.role, "exams:any-section") || !isId(examId)) return [];
  const { institutionId } = actor;
  const [seats, acc] = await Promise.all([
    ExamSeat.find({ institutionId, examId }, "studentId row").lean() as unknown as Promise<Array<{ studentId: unknown; row: number }>>,
    ExamAccommodation.find({ institutionId, examId, kind: "FRONT_ROW" }, "studentId kind").lean() as unknown as Promise<Array<{ studentId: unknown; kind: string }>>,
  ]);
  return frontRowMisses(seats, acc);
}

export type SeatingRoom = { roomId: string; name: string; rows: number; columns: number; seats: Array<{ row: number; column: number; name: string; roll: string; studentId: string }> };

/** The plan grouped by room, with names. Leadership and coordinators only (it lists students). */
export async function getSeatingPlan(actor: Actor, examId: unknown): Promise<SeatingRoom[]> {
  if (!can(actor.role, "exams:any-section") || !isId(examId)) return [];
  const { institutionId } = actor;
  // Independent reads, one round trip. A student who has since left the exam (withdrawn, moved to another section) no longer appears on the plan.
  const [allSeats, cands] = await Promise.all([
    ExamSeat.find({ institutionId, examId }).lean() as unknown as Promise<Array<{ roomId: unknown; studentId: unknown; row: number; column: number }>>,
    examCandidates(institutionId, examId),
  ]);
  if (!allSeats.length) return [];
  const current = new Set(cands.students.map((k) => String(k._id)));
  const seats = allSeats.filter((s) => current.has(String(s.studentId)));
  if (!seats.length) return [];
  const [rooms, students] = await Promise.all([
    Room.find({ institutionId, _id: { $in: [...new Set(seats.map((s) => String(s.roomId)))] } }).lean() as unknown as Promise<RoomDoc[]>,
    Student.find({ institutionId, _id: { $in: seats.map((s) => s.studentId) } }, "studentNumber firstName lastName sectionId").lean() as unknown as Promise<Array<{ _id: unknown; studentNumber: string; firstName: string; lastName?: string }>>,
  ]);
  const who = new Map(students.map((s) => [String(s._id), s]));
  return rooms.map((r) => ({
    roomId: String(r._id), name: r.name, rows: r.rows ?? 0, columns: r.columns ?? 0,
    seats: seats.filter((s) => String(s.roomId) === String(r._id)).map((s) => ({ row: s.row, column: s.column, name: fullName(who.get(String(s.studentId)) ?? { firstName: "—" }), roll: who.get(String(s.studentId))?.studentNumber ?? "", studentId: String(s.studentId) })).sort((a, b) => a.row - b.row || a.column - b.column),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Where the plan and the candidate list disagree: seats of students who left the exam, and candidates without a seat. */
export async function seatingGaps(actor: Actor, examId: unknown): Promise<{ stale: number; unseated: number }> {
  if (!can(actor.role, "exams:any-section") || !isId(examId)) return { stale: 0, unseated: 0 };
  const { institutionId } = actor;
  const [seats, cands] = await Promise.all([
    ExamSeat.find({ institutionId, examId }, "studentId").lean() as unknown as Promise<Array<{ studentId: unknown }>>,
    examCandidates(institutionId, examId),
  ]);
  if (!seats.length) return { stale: 0, unseated: 0 };
  const seated = new Set(seats.map((s) => String(s.studentId)));
  const current = new Set(cands.students.map((k) => String(k._id)));
  return { stale: seats.filter((s) => !current.has(String(s.studentId))).length, unseated: cands.students.filter((k) => !seated.has(String(k._id))).length };
}
