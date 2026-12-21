import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Assessment, AuditEvent, Exam, ExamAccommodation, ExamSeat, Room, Student } from "@schoolos/db";
import { clearSeatingPlan, frontRowProblems, generateSeatingPlan, getSeatingPlan, listAccommodations, moveCandidate, removeAccommodation, setAccommodation } from "@/server/seating";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const principal = as("PRINCIPAL"), teacher = as("TEACHER"), foreign = as("PRINCIPAL", other);
const secA = oid(), secB = oid();
let exam = oid(), room1 = oid(), room2 = oid(), tiny = oid();

const addExam = async (status = "ENTRY", paper: Record<string, unknown> = {}) => {
  const id = oid();
  await Exam.collection.insertOne({ _id: id, institutionId: school, name: `Exam ${String(id).slice(-4)}`, status });
  for (const s of [secA, secB]) await Assessment.collection.insertOne({ _id: oid(), institutionId: school, examId: id, sectionId: s, subjectId: oid(), maxMarks: 100, ...paper });
  return id;
};

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await ExamSeat.syncIndexes(); await ExamAccommodation.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([Exam, Assessment, Room, Student, ExamSeat, ExamAccommodation, AuditEvent].map((m) => m.collection.deleteMany({})));
  room1 = oid(); room2 = oid(); tiny = oid();
  await Room.collection.insertMany([
    { _id: room1, institutionId: school, name: "R1", nameKey: "r1", capacity: 4, rows: 2, columns: 2, active: true },
    { _id: room2, institutionId: school, name: "R2", nameKey: "r2", capacity: 4, rows: 2, columns: 2, active: true },
    { _id: tiny, institutionId: school, name: "Tiny", nameKey: "tiny", capacity: 1, rows: 1, columns: 1, active: true },
  ]);
  const kids = [["S1", secA], ["S2", secA], ["S3", secB], ["S4", secB]].map(([n, s]) => ({ _id: oid(), institutionId: school, studentNumber: n, firstName: String(n), status: "ACTIVE", sectionId: s }));
  kids.push({ _id: oid(), institutionId: school, studentNumber: "S5", firstName: "Gone", status: "LEFT", sectionId: secA } as never);
  await Student.collection.insertMany(kids);
  exam = await addExam();
});

describe("exam seating", () => {
  it("seats active students only, mixes sections, audits", async () => {
    const res = await generateSeatingPlan(principal, String(exam), [String(room1)], true);
    expect(res).toEqual({ ok: true, seated: 4 });
    const plan = await getSeatingPlan(principal, String(exam));
    expect(plan[0].seats.map((s) => s.roll).sort()).toEqual(["S1", "S2", "S3", "S4"]); // S5 has left
    const first = plan[0].seats.slice(0, 2).map((s) => s.roll);
    expect(first[0] < "S3" ? first[1] >= "S3" : first[1] < "S3").toBe(true); // neighbours come from different sections
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "SEATING_GENERATED" })).toBe(1);
  });
  it("refuses when rooms are too small, bad ids, foreign rooms, and unchosen rooms", async () => {
    expect((await generateSeatingPlan(principal, String(exam), [String(tiny)], true)).ok).toBe(false);
    expect((await generateSeatingPlan(principal, String(exam), [], true)).ok).toBe(false);
    expect((await generateSeatingPlan(principal, String(exam), ["nope"], true)).ok).toBe(false);
    expect((await generateSeatingPlan(principal, "nope", [String(room1)], true)).ok).toBe(false);
    await Room.collection.updateOne({ _id: room2 }, { $set: { institutionId: other } });
    expect((await generateSeatingPlan(principal, String(exam), [String(room2)], true)).ok).toBe(false);
    expect(await ExamSeat.countDocuments({ institutionId: school })).toBe(0);
  });
  it("denies teachers and other schools; hides the plan from them", async () => {
    expect((await generateSeatingPlan(teacher, String(exam), [String(room1)], true)).ok).toBe(false);
    expect((await generateSeatingPlan(foreign, String(exam), [String(room1)], true)).ok).toBe(false);
    await generateSeatingPlan(principal, String(exam), [String(room1)], true);
    expect(await getSeatingPlan(teacher, String(exam))).toEqual([]);
    expect(await getSeatingPlan(foreign, String(exam))).toEqual([]);
    expect((await clearSeatingPlan(foreign, String(exam))).ok).toBe(false);
    expect(await ExamSeat.countDocuments({ institutionId: school })).toBe(4);
  });
  it("locks a published exam", async () => {
    const pub = await addExam("PUBLISHED");
    expect((await generateSeatingPlan(principal, String(pub), [String(room1)], true)).ok).toBe(false);
  });
  it("regenerating replaces the plan; clear empties it", async () => {
    await generateSeatingPlan(principal, String(exam), [String(room1)], true);
    await generateSeatingPlan(principal, String(exam), [String(room1), String(room2)], false);
    expect(await ExamSeat.countDocuments({ institutionId: school, examId: exam })).toBe(4);
    expect((await clearSeatingPlan(principal, String(exam))).ok).toBe(true);
    expect(await ExamSeat.countDocuments({ institutionId: school })).toBe(0);
  });
  it("moves a candidate to a free seat only; taken seat, outside layout, full room refused", async () => {
    await generateSeatingPlan(principal, String(exam), [String(room1), String(room2)], false); // 4 kids, all in R1 (first fits)
    expect((await moveCandidate(principal, String(exam), "S1", String(room1), 1, 2)).ok).toBe(false); // taken
    expect((await moveCandidate(principal, String(exam), "S1", String(room1), 3, 1)).ok).toBe(false); // outside
    expect((await moveCandidate(principal, String(exam), "S1", String(room2), 1, 1)).ok).toBe(true);
    expect((await moveCandidate(principal, String(exam), "S5", String(room2), 2, 2)).ok).toBe(false); // not in plan
    expect((await moveCandidate(teacher, String(exam), "S2", String(room2), 2, 2)).ok).toBe(false);
    expect((await moveCandidate(principal, String(exam), "S2", "bad", 2, 2)).ok).toBe(false);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "SEAT_MOVED" })).toBe(1);
  });
  it("two moves racing for one seat: one wins", async () => {
    await generateSeatingPlan(principal, String(exam), [String(room1), String(room2)], false);
    const r = await Promise.all([
      moveCandidate(principal, String(exam), "S1", String(room2), 1, 1),
      moveCandidate(principal, String(exam), "S2", String(room2), 1, 1),
    ]);
    expect(r.filter((x) => x.ok).length).toBe(1);
  });
  it("refuses a room already used by another exam at an overlapping time, allows a different time", async () => {
    const a = await addExam("ENTRY", { date: "2026-12-01", startTime: "10:00", endTime: "12:00" });
    expect((await generateSeatingPlan(principal, String(a), [String(room1)], true)).ok).toBe(true);
    const clash = await addExam("ENTRY", { date: "2026-12-01", startTime: "11:00", endTime: "13:00" });
    expect((await generateSeatingPlan(principal, String(clash), [String(room1)], true)).ok).toBe(false);
    const fine = await addExam("ENTRY", { date: "2026-12-01", startTime: "13:00", endTime: "15:00" });
    expect((await generateSeatingPlan(principal, String(fine), [String(room1)], true)).ok).toBe(true);
  });
});

describe("accommodations", () => {
  const kid = async (n: string, sectionId = secA, status = "ACTIVE") => { const id = oid(); await Student.collection.insertOne({ _id: id, institutionId: school, studentNumber: n, firstName: `K${n}`, sectionId, status }); return id; };

  it("seats a front-row candidate in row 1 and flags one moved back", async () => {
    const ids = [await kid("1"), await kid("2"), await kid("3"), await kid("4")];
    const e = await addExam();
    expect(await setAccommodation(principal, e, "4", "FRONT_ROW", "")).toEqual({ ok: true });
    expect(await generateSeatingPlan(principal, e, [String(room1), String(room2)], false)).toMatchObject({ ok: true, seated: 8 }); // 4 from the fixture plus these 4
    const seat = await ExamSeat.findOne({ institutionId: school, examId: e, studentId: ids[3] }).lean() as unknown as { row: number; column: number };
    expect(seat).toMatchObject({ row: 1, column: 1 });
    expect(await frontRowProblems(principal, e)).toEqual([]);
    await ExamSeat.collection.deleteOne({ institutionId: school, examId: e, roomId: room2, row: 2, column: 2 });
    await ExamSeat.collection.updateOne({ institutionId: school, examId: e, studentId: ids[3] }, { $set: { roomId: room2, row: 2, column: 2 } });
    expect(await frontRowProblems(principal, e)).toEqual([String(ids[3])]);
  });

  it("is idempotent, audited, and removable", async () => {
    await kid("1");
    const e = await addExam();
    await setAccommodation(principal, e, "1", "SCRIBE", "a");
    await setAccommodation(principal, e, "1", "SCRIBE", "b");
    const list = await listAccommodations(principal, e);
    expect(list).toHaveLength(1);
    expect(list[0].note).toBe("b");
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "EXAM_ACCOMMODATION_SET" })).toBe(2);
    expect(await removeAccommodation(principal, e, list[0].id)).toEqual({ ok: true });
    expect(await removeAccommodation(principal, e, list[0].id)).toMatchObject({ ok: false });
    expect(await listAccommodations(principal, e)).toEqual([]);
  });

  it("refuses teachers, bad kinds, bad ids, outsiders, other sections, inactive students, other schools and published exams", async () => {
    await kid("1");
    await kid("9", oid());
    await kid("8", secA, "LEFT");
    const e = await addExam();
    expect(await setAccommodation(teacher, e, "1", "FRONT_ROW", "")).toMatchObject({ ok: false });
    expect(await setAccommodation(principal, e, "1", "VIP", "")).toMatchObject({ ok: false });
    expect(await setAccommodation(principal, "nope", "1", "FRONT_ROW", "")).toMatchObject({ ok: false });
    expect(await setAccommodation(principal, e, "9", "FRONT_ROW", "")).toMatchObject({ ok: false });
    expect(await setAccommodation(principal, e, "8", "FRONT_ROW", "")).toMatchObject({ ok: false });
    expect(await setAccommodation(principal, e, "404", "FRONT_ROW", "")).toMatchObject({ ok: false });
    expect(await setAccommodation(foreign, e, "1", "FRONT_ROW", "")).toMatchObject({ ok: false });
    const done = await addExam("PUBLISHED");
    expect(await setAccommodation(principal, done, "1", "FRONT_ROW", "")).toMatchObject({ ok: false });
    expect(await listAccommodations(teacher, e)).toEqual([]);
    expect(await ExamAccommodation.countDocuments({ institutionId: school })).toBe(0);
  });

  it("does not remove another school's row", async () => {
    await kid("1");
    const e = await addExam();
    await setAccommodation(principal, e, "1", "FRONT_ROW", "");
    const [row] = await listAccommodations(principal, e);
    expect(await removeAccommodation(foreign, e, row.id)).toMatchObject({ ok: false });
    expect(await listAccommodations(principal, e)).toHaveLength(1);
  });
});

describe("boys and girls rooms", () => {
  it("seats each gender in its own room and audits it", async () => {
    await Student.collection.deleteMany({});
    const mk = (n: string, gender?: string) => ({ _id: oid(), institutionId: school, studentNumber: n, firstName: n, status: "ACTIVE", sectionId: secA, ...(gender ? { gender } : {}) });
    const [b1, b2, g1, g2] = [mk("B1", "MALE"), mk("B2", "MALE"), mk("G1", "FEMALE"), mk("G2", "FEMALE")];
    await Student.collection.insertMany([b1, b2, g1, g2]);
    const res = await generateSeatingPlan(principal, String(exam), [String(room1), String(room2)], false, { [String(room1)]: "FEMALE", [String(room2)]: "MALE", junk: "MALE" });
    expect(res).toEqual({ ok: true, seated: 4 });
    const roomOf = async (id: unknown) => String(((await ExamSeat.findOne({ institutionId: school, examId: exam, studentId: id }).lean()) as unknown as { roomId: unknown }).roomId);
    expect(await roomOf(g1._id)).toBe(String(room1));
    expect(await roomOf(g2._id)).toBe(String(room1));
    expect(await roomOf(b1._id)).toBe(String(room2));
    const audit = await AuditEvent.findOne({ institutionId: school, action: "SEATING_GENERATED" }).lean() as unknown as { metadata: { boysRooms: number; girlsRooms: number } };
    expect(audit.metadata).toMatchObject({ boysRooms: 1, girlsRooms: 1 });
  });
  it("refuses when a group has no room and treats a bad audience value as open", async () => {
    await Student.collection.deleteMany({});
    await Student.collection.insertMany([{ _id: oid(), institutionId: school, studentNumber: "G1", firstName: "G1", status: "ACTIVE", sectionId: secA, gender: "FEMALE" }]);
    const none = await generateSeatingPlan(principal, String(exam), [String(room1)], false, { [String(room1)]: "MALE" });
    expect(none.ok).toBe(false);
    expect(await ExamSeat.countDocuments({ institutionId: school, examId: exam })).toBe(0);
    expect(await generateSeatingPlan(principal, String(exam), [String(room1)], false, { [String(room1)]: "WHATEVER" })).toEqual({ ok: true, seated: 1 });
  });
});
