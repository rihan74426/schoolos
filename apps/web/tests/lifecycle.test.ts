import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, Assessment, Enrollment, Exam, ExamSeat, GradeLevel, Room, Section, Student, Subject } from "@schoolos/db";
import { createStudent, enrollStudent, setStudentStatus } from "@/server/students";
import { examCandidates } from "@/server/candidates";
import { generateSeatingPlan, getSeatingPlan, seatingGaps } from "@/server/seating";
import { exportAdmitCardsPdf } from "@/server/exam-documents";

// One school year in miniature, through the real services: enrol, exam, seat, admit cards, then people change.
let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
let secA = "", secB = "", exam = "", room = "";
const id: Record<string, string> = {};

const seated = async () => (await getSeatingPlan(admin, exam)).flatMap((r) => r.seats.map((s) => s.roll)).sort();
const candidates = async () => (await examCandidates(school, exam)).students.map((s) => s.studentNumber).sort();
const cards = async () => { const r = await exportAdmitCardsPdf(admin, exam); return r.ok ? r.students : 0; };

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Student, Enrollment, ExamSeat, Room, Subject].map((m) => m.syncIndexes()));
  const year = await AcademicYear.create({ institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  const level = await GradeLevel.create({ institutionId: school, name: "Class 6" });
  const a = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "A" });
  const b = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "B" });
  secA = String(a._id); secB = String(b._id);
  const math = await Subject.create({ institutionId: school, code: "MTH", name: "গণিত" });
  const e = await Exam.collection.insertOne({ _id: oid(), institutionId: school, name: "Mid", status: "ENTRY", resultVersion: 0, passRule: "ALL_SUBJECTS", academicYearId: year._id, gradeLevelId: level._id });
  exam = String(e.insertedId);
  await Assessment.create([secA, secB].map((s) => ({ institutionId: school, examId: exam, sectionId: s, subjectId: math._id, maxMarks: 100, date: "2026-12-14" })));
  room = String((await Room.create({ institutionId: school, name: "R1", nameKey: "r1", capacity: 12, rows: 3, columns: 4 }))._id);
  for (const [n, sec] of [["1", secA], ["2", secA], ["3", secB], ["4", secB]] as const) {
    const r = await createStudent({ studentNumber: n, firstName: `S${n}` }, sec, admin);
    if (!r.ok) throw new Error(r.error);
    id[n] = r.id;
  }
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("student lifecycle through exam documents", () => {
  it("seating, admit cards and the candidate list start identical", async () => {
    expect(await candidates()).toEqual(["1", "2", "3", "4"]);
    expect(await generateSeatingPlan(admin, exam, [room], true)).toEqual({ ok: true, seated: 4 });
    expect(await seated()).toEqual(["1", "2", "3", "4"]);
    expect(await cards()).toBe(4);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 0, unseated: 0 });
  });

  it("a withdrawn student leaves candidates, cards and the printed plan, and the gap is reported", async () => {
    expect(await setStudentStatus({ studentId: id["4"], status: "WITHDRAWN" }, admin)).toMatchObject({ ok: true, changed: true });
    expect(await candidates()).toEqual(["1", "2", "3"]);
    expect(await cards()).toBe(3);
    expect(await seated()).toEqual(["1", "2", "3"]);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 1, unseated: 0 });
  });

  it("a new enrolment is a candidate with no seat until the plan is made again", async () => {
    const r = await createStudent({ studentNumber: "5", firstName: "S5" }, secA, admin);
    expect(r.ok).toBe(true);
    expect(await candidates()).toEqual(["1", "2", "3", "5"]);
    expect(await cards()).toBe(4);
    expect(await seated()).toEqual(["1", "2", "3"]);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 1, unseated: 1 });
    expect(await generateSeatingPlan(admin, exam, [room], true)).toEqual({ ok: true, seated: 4 });
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 0, unseated: 0 });
    expect(await seated()).toEqual(["1", "2", "3", "5"]);
  });

  it("a student moved to a section outside the exam drops out everywhere", async () => {
    const level = await GradeLevel.create({ institutionId: school, name: "Class 7" });
    const year = await AcademicYear.findOne({ institutionId: school }).lean() as unknown as { _id: unknown };
    const c = await Section.create({ institutionId: school, academicYearId: year._id, gradeLevelId: level._id, name: "C" });
    expect(await enrollStudent({ studentId: id["3"], sectionId: String(c._id) }, admin)).toMatchObject({ ok: true });
    expect(await candidates()).toEqual(["1", "2", "5"]);
    expect(await cards()).toBe(3);
    expect(await seated()).toEqual(["1", "2", "5"]);
    expect(await seatingGaps(admin, exam)).toEqual({ stale: 1, unseated: 0 });
  });

  it("another school sees none of it", async () => {
    const stranger = { membershipId: oid(), institutionId: other, role: "ADMIN" };
    expect((await examCandidates(other, exam)).students).toEqual([]);
    expect(await getSeatingPlan(stranger, exam)).toEqual([]);
    expect(await seatingGaps(stranger, exam)).toEqual({ stale: 0, unseated: 0 });
    expect(await exportAdmitCardsPdf(stranger, exam)).toMatchObject({ ok: false });
  });
});
