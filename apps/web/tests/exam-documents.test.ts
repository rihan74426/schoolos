import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { Assessment, AuditEvent, Exam, GradeLevel, Institution, Section, Student, Subject, TeachingAssignment } from "@schoolos/db";
import { exportAdmitCardsPdf, exportRoutinePdf } from "@/server/exam-documents";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), examId = oid(), grade = oid(), year = oid(), secA = oid(), secB = oid(), math = oid(), teacher = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
const isPdf = (r: { ok: boolean; pdf?: Buffer }) => r.ok && r.pdf?.subarray(0, 5).toString() === "%PDF-";

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Student, Assessment].map((m) => m.syncIndexes()));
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
});
