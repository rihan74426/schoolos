import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AttendanceSession, AuditEvent, GradeLevel, Section, Student, TeachingAssignment } from "@schoolos/db";
import { exportAttendanceCsv } from "@/server/attendance-report";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const admin = mk("ADMIN"), teacher = mk("TEACHER"), stranger = mk("TEACHER"), accounts = mk("ACCOUNTS"), foreign = mk("ADMIN", other);
const year = oid(), level = oid(), secA = oid(), secB = oid(), s1 = oid(), s2 = oid();

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([AcademicYear, AttendanceSession, Student, Section, GradeLevel, TeachingAssignment, AuditEvent].map((m) => m.syncIndexes()));
  await AcademicYear.collection.insertOne({ _id: year, institutionId: school, name: "2026", isCurrent: true });
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five", sortOrder: 1 });
  await Section.collection.insertMany([{ _id: secA, institutionId: school, gradeLevelId: level, academicYearId: year, name: "A", status: "ACTIVE" }, { _id: secB, institutionId: school, gradeLevelId: level, academicYearId: year, name: "B", status: "ACTIVE" }]);
  await Student.collection.insertMany([
    { _id: s1, institutionId: school, studentNumber: "1", firstName: "Amina", sectionId: secA, status: "ACTIVE" },
    { _id: s2, institutionId: school, studentNumber: "2", firstName: "Bilal", sectionId: secB, status: "ACTIVE" },
  ]);
  await TeachingAssignment.collection.insertOne({ institutionId: school, membershipId: teacher.membershipId, sectionId: secA, status: "ACTIVE" });
  const sess = (sectionId: unknown, date: string, status: string, studentId: unknown, st: string) => ({ institutionId: school, sectionId, date, status, recordedByMembershipId: admin.membershipId, entries: [{ studentId, status: st, note: "secret" }] });
  await AttendanceSession.collection.insertMany([
    sess(secA, "2026-12-01", "ACTIVE", s1, "PRESENT"), sess(secA, "2026-12-02", "ACTIVE", s1, "ABSENT"), sess(secA, "2026-12-03", "DRAFT", s1, "ABSENT"), sess(secA, "2026-11-01", "ACTIVE", s1, "ABSENT"),
    sess(secB, "2026-12-01", "ACTIVE", s2, "LATE"),
  ]);
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const range = { from: "2026-12-01", to: "2026-12-31" };
describe("attendance report", () => {
  it("denies roles without attendance:report", async () => {
    await expect(exportAttendanceCsv(accounts, range)).rejects.toMatchObject({ status: 403 });
  });
  it("counts submitted days in range only, no notes", async () => {
    const r = await exportAttendanceCsv(admin, { ...range, sectionId: String(secA) });
    expect(r).toMatchObject({ ok: true, rows: 1 });
    if (r.ok) { expect(r.csv).toContain("Five – A,2,1,0,1,0"); expect(r.csv).not.toContain("secret"); }
  });
  it("teacher sees only assigned sections; others look missing", async () => {
    const r = await exportAttendanceCsv(teacher, range);
    expect(r.ok && r.rows).toBe(1);
    expect(await exportAttendanceCsv(teacher, { ...range, sectionId: String(secB) })).toMatchObject({ ok: false });
    expect(await exportAttendanceCsv(stranger, range)).toMatchObject({ ok: false });
  });
  it("school isolation, bad dates, range cap, audit", async () => {
    expect(await exportAttendanceCsv(foreign, range)).toMatchObject({ ok: false });
    expect(await exportAttendanceCsv(admin, { from: "2026-02-30", to: "2026-03-01" })).toMatchObject({ ok: false });
    expect(await exportAttendanceCsv(admin, { from: "2026-12-05", to: "2026-12-01" })).toMatchObject({ ok: false });
    expect(await exportAttendanceCsv(admin, { from: "2026-01-01", to: "2026-12-31" })).toMatchObject({ ok: false });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "ATTENDANCE_EXPORTED" })).toBeGreaterThan(0);
  });
});
