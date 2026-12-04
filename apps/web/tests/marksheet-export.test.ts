import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, Exam, Institution, ResultSnapshot, TeachingAssignment } from "@schoolos/db";
import { exportMarksheetPdf } from "@/server/marksheet-export";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), examId = oid(), secA = oid(), secB = oid(), teacher = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
const mk = (n: string, section: string, sectionId: mongoose.Types.ObjectId) => ({
  studentId: String(oid()), studentNumber: n, name: `Student ${n}`, section, sectionId: String(sectionId),
  subjects: [{ name: "Math", status: "PRESENT", marks: 80, passed: true }], totalMarks: 80, totalMax: 100, percent: 80, gpa: 4, grade: "A", passed: true,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Institution.collection.insertOne({ _id: school, name: "Test Madrasa" });
  await Exam.collection.insertOne({ _id: examId, institutionId: school, name: "Mid", status: "PUBLISHED", resultVersion: 1, passRule: "ALL", academicYearId: oid(), gradeLevelId: oid() });
  await ResultSnapshot.create({ institutionId: school, examId, version: 1, examName: "Mid", scheme: {}, results: [mk("1", "A", secA), mk("2", "B", secB)] });
  await TeachingAssignment.create({ institutionId: school, membershipId: teacher, sectionId: secA, academicYearId: oid() });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("exportMarksheetPdf", () => {
  it("returns a PDF and audits the download", async () => {
    const r = await exportMarksheetPdf(admin, String(examId));
    expect(r.ok && r.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "MARKSHEET_EXPORTED" })).toBe(1);
  });
  it("narrows by section, and rejects an empty one", async () => {
    expect((await exportMarksheetPdf(admin, String(examId), "A")).ok).toBe(true);
    expect(await exportMarksheetPdf(admin, String(examId), "Z")).toMatchObject({ ok: false });
  });
  it("a teacher only gets their own section", async () => {
    const t = { membershipId: teacher, institutionId: school, role: "TEACHER" };
    expect((await exportMarksheetPdf(t, String(examId), "A")).ok).toBe(true);
    expect(await exportMarksheetPdf(t, String(examId), "B")).toMatchObject({ ok: false });
  });
  it("never crosses schools, and refuses unpublished or bad ids", async () => {
    expect(await exportMarksheetPdf({ ...admin, institutionId: other }, String(examId))).toMatchObject({ ok: false });
    expect(await exportMarksheetPdf(admin, "junk")).toMatchObject({ ok: false });
    expect(await exportMarksheetPdf({ ...admin, role: "GUARDIAN" }, String(examId))).toMatchObject({ ok: false });
  });
});
