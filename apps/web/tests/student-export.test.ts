import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, GradeLevel, Guardian, Section, Student } from "@schoolos/db";
import { exportStudentsCsv } from "@/server/student-export";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const admin = mk("ADMIN"), teacher = mk("TEACHER"), foreign = mk("ADMIN", other);
const level = oid(), sec = oid(), s1 = oid(), s2 = oid();

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Student, Guardian, Section, GradeLevel, AuditEvent].map((m) => m.syncIndexes()));
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five" });
  await Section.collection.insertOne({ _id: sec, institutionId: school, gradeLevelId: level, name: "A" });
  await Student.collection.insertMany([
    { _id: s1, institutionId: school, studentNumber: "1", firstName: "=cmd", lastName: "X", sectionId: sec, status: "ACTIVE" },
    { _id: s2, institutionId: school, studentNumber: "2", firstName: "Old", status: "WITHDRAWN" },
    { _id: oid(), institutionId: other, studentNumber: "9", firstName: "Foreign", status: "ACTIVE" },
  ]);
  await Guardian.collection.insertOne({ institutionId: school, fullName: "Parent", phone: "01700000000", consent: { sms: true }, studentLinks: [{ studentId: s1, relationship: "Father", isPrimary: true }] });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("student export", () => {
  it("denies roles without student:export", async () => {
    await expect(exportStudentsCsv(teacher, {})).rejects.toMatchObject({ status: 403 });
  });
  it("exports only this school, active by default, with guardian and neutralised formulas", async () => {
    const r = await exportStudentsCsv(admin, {});
    expect(r.rows).toBe(1);
    expect(r.csv).toContain("Five A");
    expect(r.csv).toContain("Parent,Father,01700000000,yes");
    expect(r.csv).toContain("'=cmd X");
    expect(r.csv).not.toContain("Foreign");
    expect((await exportStudentsCsv(admin, { status: "all" })).rows).toBe(2);
    expect((await exportStudentsCsv(foreign, {})).rows).toBe(1);
  });
  it("audits each export and ignores a bad section id", async () => {
    await exportStudentsCsv(admin, { sectionId: "bad" });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "STUDENTS_EXPORTED" })).toBeGreaterThan(0);
  });
  it("the search box narrows the export the same way as the list", async () => {
    expect((await exportStudentsCsv(admin, { status: "all", q: "Old" })).rows).toBe(1);
    expect((await exportStudentsCsv(admin, { status: "all", q: "2" })).rows).toBe(1);
    expect((await exportStudentsCsv(admin, { status: "all", q: "Nobody" })).rows).toBe(0);
    expect((await exportStudentsCsv(admin, { status: "all", q: "Foreign" })).rows).toBe(0); // another school never matches
    expect((await exportStudentsCsv(admin, { status: "all", q: ".*" })).rows).toBe(0); // regex characters are text
    const a = (await AuditEvent.find({ institutionId: school, action: "STUDENTS_EXPORTED" }).sort({ createdAt: -1 }).limit(1).lean())[0] as unknown as { metadata: { searched: boolean } };
    expect(a.metadata.searched).toBe(true);
  });
});
