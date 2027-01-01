import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AdmitCardIssue, Assessment, AuditEvent, Exam, ExamAccommodation, ExamSeat, Room, GradeLevel, Institution, Section, Student, Subject, TeachingAssignment } from "@schoolos/db";
import { admitSerial, exportAdmitCardsPdf, exportRoutinePdf, verifyAdmitSerial } from "@/server/exam-documents";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), examId = oid(), grade = oid(), year = oid(), secA = oid(), secB = oid(), math = oid(), teacher = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
const isPdf = (r: { ok: boolean; pdf?: Buffer }) => r.ok && r.pdf?.subarray(0, 5).toString() === "%PDF-";

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Student, Assessment, AdmitCardIssue].map((m) => m.syncIndexes()));
  await Institution.collection.insertOne({ _id: school, name: "Test Madrasa", defaultLocale: "bn" });
  await GradeLevel.create({ _id: grade, institutionId: school, name: "Class 9" });
  await Section.create([{ _id: secA, institutionId: school, name: "A", gradeLevelId: grade, academicYearId: year }, { _id: secB, institutionId: school, name: "B", gradeLevelId: grade, academicYearId: year }]);
  await Subject.create({ _id: math, institutionId: school, code: "MTH", name: "গণিত" });
  await Exam.collection.insertOne({ _id: examId, institutionId: school, name: "Mid", status: "ENTRY", resultVersion: 0, passRule: "ALL_SUBJECTS", academicYearId: year, gradeLevelId: grade });
  await Assessment.create([{ institutionId: school, examId, sectionId: secA, subjectId: math, maxMarks: 100, date: "2026-12-14" }, { institutionId: school, examId, sectionId: secB, subjectId: math, maxMarks: 100 }]);
  await Student.create([
    { institutionId: school, studentNumber: "1", firstName: "Amin", sectionId: secA },
    { institutionId: school, studentNumber: "2", firstName: "Bilal", sectionId: secB },
    { institutionId: school, studentNumber: "3", firstName: "Gone", sectionId: secA, status: "WITHDRAWN" },
  ]);
  await TeachingAssignment.create({ institutionId: school, membershipId: teacher, sectionId: secA, academicYearId: year });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("exam documents", () => {
  it("routine is a PDF and writes no audit row", async () => {
    expect(isPdf(await exportRoutinePdf(admin, String(examId)))).toBe(true);
    expect(await AuditEvent.countDocuments({ institutionId: school })).toBe(0);
  });
  it("admit cards cover active students only and are audited", async () => {
    const r = await exportAdmitCardsPdf(admin, String(examId));
    expect(isPdf(r)).toBe(true);
    expect(r.ok && r.students).toBe(2);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "ADMIT_CARDS_EXPORTED" })).toBe(1);
  });
  it("narrows by section; unknown section fails", async () => {
    const r = await exportAdmitCardsPdf(admin, String(examId), "B");
    expect(r.ok && r.students).toBe(1);
    expect(await exportAdmitCardsPdf(admin, String(examId), "Z")).toMatchObject({ ok: false });
  });
  it("a teacher only gets their own section", async () => {
    const t = { membershipId: teacher, institutionId: school, role: "TEACHER" };
    const r = await exportAdmitCardsPdf(t, String(examId));
    expect(r.ok && r.students).toBe(1);
    expect(await exportAdmitCardsPdf(t, String(examId), "B")).toMatchObject({ ok: false });
  });
  it("never crosses schools; refuses bad ids and unauthorised roles", async () => {
    expect(await exportAdmitCardsPdf({ ...admin, institutionId: other }, String(examId))).toMatchObject({ ok: false });
    expect(await exportRoutinePdf({ ...admin, institutionId: other }, String(examId))).toMatchObject({ ok: false });
    expect(await exportRoutinePdf(admin, "junk")).toMatchObject({ ok: false });
    expect(await exportAdmitCardsPdf({ ...admin, role: "GUARDIAN" }, String(examId))).toMatchObject({ ok: false });
  });
  it("each print records a serial per student; a reprint keeps it and raises the count; only this school", async () => {
    await AdmitCardIssue.collection.deleteMany({});
    await exportAdmitCardsPdf(admin, String(examId));
    await exportAdmitCardsPdf(admin, String(examId));
    const rows = (await AdmitCardIssue.find({ institutionId: school, examId }).lean()) as unknown as Array<{ studentId: unknown; serial: string; issueCount: number }>;
    expect(rows.length).toBe(2);
    for (const r of rows) {
      expect(r.issueCount).toBe(2);
      expect(r.serial).toBe(admitSerial(school, String(examId), String(r.studentId)));
    }
    expect(new Set(rows.map((r) => r.serial)).size).toBe(2);
    expect(admitSerial(other, String(examId), String(rows[0].studentId))).not.toBe(rows[0].serial);
    expect(await AdmitCardIssue.countDocuments({ institutionId: other })).toBe(0);
  });
  it("verifies a printed serial; teachers only see their sections; other schools, guardians and junk get nothing", async () => {
    const serialOf = async (n: string) => {
      const st = (await Student.findOne({ institutionId: school, studentNumber: n }).lean()) as unknown as { _id: unknown };
      return admitSerial(school, String(examId), String(st._id));
    };
    const a = await serialOf("1"), b = await serialOf("2");
    expect(await verifyAdmitSerial(admin, a.toLowerCase() + " ")).toMatchObject({ state: "FOUND", student: "Amin", section: "A", exam: "Mid", issueCount: 2 });
    const t = { membershipId: teacher, institutionId: school, role: "TEACHER" };
    expect(await verifyAdmitSerial(t, a)).toMatchObject({ state: "FOUND" });
    expect(await verifyAdmitSerial(t, b)).toEqual({ state: "NOT_FOUND" }); // section B is not theirs
    expect(await verifyAdmitSerial({ ...admin, institutionId: other }, a)).toEqual({ state: "NOT_FOUND" });
    expect(await verifyAdmitSerial({ ...admin, role: "GUARDIAN" }, a)).toMatchObject({ ok: false });
    expect(await verifyAdmitSerial(admin, "AC-0000000000")).toEqual({ state: "NOT_FOUND" });
    expect(await verifyAdmitSerial(admin, "junk")).toEqual({ state: "BAD_FORMAT" });
    expect(await verifyAdmitSerial(admin, { $ne: null })).toEqual({ state: "BAD_FORMAT" });
  });
  it("cards still print when the exam has a seating plan and timed papers", async () => {
    const room = oid();
    await Room.collection.insertOne({ _id: room, institutionId: school, name: "Hall 1", nameKey: "hall 1", capacity: 10, rows: 2, columns: 2, active: true });
    const kid = (await Student.findOne({ institutionId: school, studentNumber: "1" }).lean()) as unknown as { _id: unknown };
    await ExamSeat.collection.insertOne({ institutionId: school, examId, roomId: room, studentId: kid._id, row: 2, column: 1 });
    await Assessment.collection.updateMany({ institutionId: school, examId }, { $set: { startTime: "10:00", endTime: "12:00" } });
    expect(isPdf(await exportAdmitCardsPdf(admin, String(examId)))).toBe(true);
    expect(isPdf(await exportRoutinePdf(admin, String(examId)))).toBe(true);
  });
});

describe("admit cards with arrangements", () => {
  it("still print for everyone; only this school's own accommodations are read", async () => {
    const amin = (await Student.findOne({ institutionId: school, studentNumber: "1" }).lean()) as unknown as { _id: unknown };
    await ExamAccommodation.create([
      { institutionId: school, examId, studentId: amin._id, kind: "EXTRA_TIME", note: "private note" },
      { institutionId: other, examId, studentId: amin._id, kind: "SCRIBE" },
    ]);
    const r = await exportAdmitCardsPdf(admin, String(examId));
    expect(isPdf(r)).toBe(true);
    expect(r.ok && r.students).toBe(2);
  });
});
