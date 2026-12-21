import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { AcademicYear, Application, AuditEvent, Enrollment, GradeLevel, Guardian, Section, Student, supportsTransactions } from "@schoolos/db";
import { changeStatus, convertApplication, createApplication } from "@/server/admissions";
import { setStudentStatus } from "@/server/students";

// Standalone Mongo (the other tests) cannot prove rollback. This file runs on a one-node replica set,
// so a change and its audit event really do commit together or not at all.
let mongo: MongoMemoryReplSet;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), grade = oid(), year = oid(), sec = oid();
const principal = { membershipId: oid(), institutionId: school, role: "PRINCIPAL" };
const realCreate = AuditEvent.create.bind(AuditEvent) as (...a: unknown[]) => Promise<unknown>;

/** Make the audit write for one action fail, as a database hiccup would. */
const breakAudit = (action: string) =>
  vi.spyOn(AuditEvent, "create").mockImplementation(((docs: unknown, ...rest: unknown[]) => {
    const first = Array.isArray(docs) ? (docs[0] as { action?: string }) : (docs as { action?: string });
    if (first?.action === action) return Promise.reject(new Error("audit down"));
    return realCreate(docs, ...rest);
  }) as never);

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([Application, Student, Guardian, Enrollment, AuditEvent].map((m) => m.syncIndexes()));
  await AcademicYear.create({ _id: year, institutionId: school, name: "2027", startsOn: "2027-01-01", endsOn: "2027-12-31", isCurrent: true });
  await GradeLevel.create({ _id: grade, institutionId: school, name: "Class 6" });
  await Section.create({ _id: sec, institutionId: school, name: "A", gradeLevelId: grade, academicYearId: year });
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const accepted = async (first: string) => {
  await createApplication({ firstName: first, lastName: "Khan", gradeLevelId: String(grade), guardian: { fullName: "Karim Khan", phone: "01712345678" } }, principal);
  const id = String(((await Application.findOne({ institutionId: school, firstName: first }).lean()) as unknown as { _id: unknown })._id);
  await changeStatus({ applicationId: id, status: "SHORTLISTED" }, principal);
  await changeStatus({ applicationId: id, status: "ACCEPTED" }, principal);
  return id;
};
const count = (m: { countDocuments: (f: object) => Promise<number> }) => m.countDocuments({ institutionId: school });

describe("transactions on a replica set", () => {
  it("really are transactions here", async () => {
    expect(await supportsTransactions()).toBe(true);
  });

  it("a failed audit rolls back the whole admission conversion, and a retry then works", async () => {
    const id = await accepted("Rafi");
    const before = { students: await count(Student), guardians: await count(Guardian), enrollments: await count(Enrollment) };
    breakAudit("APPLICATION_CONVERTED");
    await expect(convertApplication({ applicationId: id, studentNumber: "R1", sectionId: String(sec) }, principal)).rejects.toThrow("audit down");
    vi.restoreAllMocks();
    expect({ students: await count(Student), guardians: await count(Guardian), enrollments: await count(Enrollment) }).toEqual(before);
    const app = (await Application.findOne({ _id: id, institutionId: school }).lean()) as unknown as { status: string; convertLock?: unknown; studentId?: unknown };
    expect(app.status).toBe("ACCEPTED");
    expect(app.convertLock).toBeUndefined();
    expect(app.studentId).toBeUndefined();
    expect(await AuditEvent.countDocuments({ institutionId: school, action: { $in: ["APPLICATION_CONVERTED", "STUDENT_CREATED"] } })).toBe(0);
    expect(await convertApplication({ applicationId: id, studentNumber: "R1", sectionId: String(sec) }, principal)).toMatchObject({ ok: true });
    expect(await count(Student)).toBe(before.students + 1);
    expect(await count(Enrollment)).toBe(before.enrollments + 1);
    expect(await convertApplication({ applicationId: id, studentNumber: "R2", sectionId: String(sec) }, principal)).toMatchObject({ ok: false });
  });

  it("a failed audit leaves a student's status, section and enrolment untouched", async () => {
    const id = await accepted("Sami");
    const res = await convertApplication({ applicationId: id, studentNumber: "S1", sectionId: String(sec) }, principal);
    if (!res.ok) throw new Error(res.error);
    breakAudit("STUDENT_WITHDRAWN");
    await expect(setStudentStatus({ studentId: res.studentId, status: "WITHDRAWN" }, principal)).rejects.toThrow("audit down");
    vi.restoreAllMocks();
    const s = (await Student.findOne({ _id: res.studentId, institutionId: school }).lean()) as unknown as { status: string; sectionId?: unknown };
    expect(s.status).toBe("ACTIVE");
    expect(String(s.sectionId)).toBe(String(sec));
    expect(await Enrollment.countDocuments({ institutionId: school, studentId: res.studentId, status: "ACTIVE" })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "STUDENT_WITHDRAWN" })).toBe(0);
    expect(await setStudentStatus({ studentId: res.studentId, status: "WITHDRAWN" }, principal)).toMatchObject({ ok: true, changed: true });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "STUDENT_WITHDRAWN" })).toBe(1);
  });
});
