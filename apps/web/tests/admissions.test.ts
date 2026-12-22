import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, Application, AuditEvent, Enrollment, Guardian, GradeLevel, Section, Student } from "@schoolos/db";
import { changeStatus, convertApplication, createApplication, listApplications } from "@/server/admissions";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), grade = oid(), otherGrade = oid(), year = oid(), sec = oid(), wrongSec = oid();
const principal = { membershipId: oid(), institutionId: school, role: "PRINCIPAL" };
const clerk = { membershipId: oid(), institutionId: school, role: "ACADEMIC_COORDINATOR" };
const app = (o: Record<string, unknown> = {}) => ({ firstName: "Amin", lastName: "Khan", gradeLevelId: String(grade), guardian: { fullName: "Karim Khan", phone: "01712345678" }, ...o });
const idOf = async (first: string) => String(((await Application.findOne({ institutionId: school, firstName: first }).lean()) as unknown as { _id: unknown })._id);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Application, Student, Guardian, Enrollment].map((m) => m.syncIndexes()));
  await AcademicYear.create({ _id: year, institutionId: school, name: "2027", startsOn: "2027-01-01", endsOn: "2027-12-31", isCurrent: true });
  await GradeLevel.create([{ _id: grade, institutionId: school, name: "Class 6" }, { _id: otherGrade, institutionId: school, name: "Class 7" }]);
  await Section.create([{ _id: sec, institutionId: school, name: "A", gradeLevelId: grade, academicYearId: year }, { _id: wrongSec, institutionId: school, name: "B", gradeLevelId: otherGrade, academicYearId: year }]);
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("applications", () => {
  it("creates once per child, class and guardian phone, and audits", async () => {
    expect(await createApplication(app(), clerk)).toEqual({ ok: true });
    expect(await createApplication(app({ firstName: " AMIN " }), clerk)).toMatchObject({ ok: false });
    expect(await createApplication(app({ gradeLevelId: String(otherGrade) }), clerk)).toEqual({ ok: true }); // different class is fine
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "APPLICATION_CREATED" })).toBe(2);
  });
  it("rejects bad input, other schools' classes and operator ids", async () => {
    expect(await createApplication(app({ gradeLevelId: String(oid()) }), clerk)).toMatchObject({ ok: false });
    expect(await createApplication(app({ firstName: "Zed" }), { ...clerk, institutionId: other })).toMatchObject({ ok: false });
    expect(await createApplication(app({ gradeLevelId: { $ne: null } }), clerk)).toMatchObject({ ok: false });
  });
});

describe("status flow", () => {
  it("only the principal accepts or rejects; staff can shortlist", async () => {
    const id = await idOf("Amin");
    expect(await changeStatus({ applicationId: id, status: "SHORTLISTED" }, clerk)).toEqual({ ok: true });
    expect(await changeStatus({ applicationId: id, status: "ACCEPTED" }, clerk)).toMatchObject({ ok: false });
    expect(await changeStatus({ applicationId: id, status: "REJECTED" }, principal)).toMatchObject({ ok: false }); // needs a reason
    expect(await changeStatus({ applicationId: id, status: "ENROLLED" }, principal)).toMatchObject({ ok: false });
    expect(await changeStatus({ applicationId: id, status: "ACCEPTED" }, principal)).toEqual({ ok: true });
    expect(await changeStatus({ applicationId: id, status: "SHORTLISTED" }, principal)).toMatchObject({ ok: false }); // cannot go back
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "APPLICATION_STATUS_CHANGED" })).toBe(2);
  });
  it("is scoped to the school", async () => {
    const id = await idOf("Amin");
    expect(await changeStatus({ applicationId: id, status: "WITHDRAWN", reason: "Moved away" }, { ...principal, institutionId: other })).toMatchObject({ ok: false });
  });
  it("a rejected applicant can be re-entered, and reopening cannot duplicate a live one", async () => {
    await createApplication(app({ firstName: "Bilal", guardian: { fullName: "Rahim", phone: "01811111111" } }), clerk);
    const id = await idOf("Bilal");
    expect(await changeStatus({ applicationId: id, status: "REJECTED", reason: "Seats are full" }, principal)).toEqual({ ok: true });
    expect(await createApplication(app({ firstName: "Bilal", guardian: { fullName: "Rahim", phone: "01811111111" } }), clerk)).toEqual({ ok: true });
    expect(await changeStatus({ applicationId: id, status: "APPLIED" }, clerk)).toMatchObject({ ok: false, error: expect.stringContaining("live application") });
  });
});

describe("convertApplication", () => {
  it("creates the student, links the guardian, enrols, and cannot run twice", async () => {
    const id = await idOf("Amin");
    const [a, b] = await Promise.all([
      convertApplication({ applicationId: id, studentNumber: "S-1", sectionId: String(sec) }, clerk),
      convertApplication({ applicationId: id, studentNumber: "S-2", sectionId: String(sec) }, clerk),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1); // one winner
    expect(await Student.countDocuments({ institutionId: school })).toBe(1);
    const row = (await Application.findOne({ _id: id, institutionId: school }).lean()) as unknown as { status: string; studentId?: unknown; convertLock?: unknown };
    expect(row.status).toBe("ENROLLED");
    expect(row.studentId).toBeTruthy();
    expect(row.convertLock).toBeUndefined();
    expect(await Guardian.countDocuments({ institutionId: school, phone: /1712345678$/ })).toBe(1); // phone is stored normalised (+880…)
    expect(await Enrollment.countDocuments({ institutionId: school, sectionId: sec })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "APPLICATION_CONVERTED" })).toBe(1);
  });
  it("refuses a section of another class and a not-yet-accepted application", async () => {
    await createApplication(app({ firstName: "Chand", guardian: { fullName: "Salam", phone: "01922222222" } }), clerk);
    const id = await idOf("Chand");
    expect(await convertApplication({ applicationId: id, studentNumber: "S-9" }, clerk)).toMatchObject({ ok: false });
    await changeStatus({ applicationId: id, status: "ACCEPTED" }, principal);
    expect(await convertApplication({ applicationId: id, studentNumber: "S-9", sectionId: String(wrongSec) }, clerk)).toMatchObject({ ok: false });
  });
  it("a failed conversion releases the lock so it can be retried", async () => {
    const id = await idOf("Chand");
    // Either S-1 or S-2 won the earlier race; use whichever number is taken.
    const taken = ((await Student.findOne({ institutionId: school }).lean()) as unknown as { studentNumber: string }).studentNumber;
    expect(await convertApplication({ applicationId: id, studentNumber: taken }, clerk)).toMatchObject({ ok: false }); // number taken
    expect(((await Application.findOne({ _id: id, institutionId: school }).lean()) as unknown as { convertLock?: unknown }).convertLock).toBeUndefined();
    expect(await convertApplication({ applicationId: id, studentNumber: "S-3" }, clerk)).toMatchObject({ ok: true });
    expect(await convertApplication({ applicationId: id, studentNumber: "S-4" }, { ...clerk, institutionId: other })).toMatchObject({ ok: false });
  });
});

describe("gender on admission", () => {
  it("is kept on the application and carried to the student on conversion", async () => {
    await createApplication(app({ firstName: "Dilara", gender: "FEMALE", guardian: { fullName: "Nasir", phone: "01933333333" } }), clerk);
    const id = await idOf("Dilara");
    expect(((await Application.findOne({ _id: id, institutionId: school }).lean()) as unknown as { gender?: string }).gender).toBe("FEMALE");
    await changeStatus({ applicationId: id, status: "ACCEPTED" }, principal);
    const res = await convertApplication({ applicationId: id, studentNumber: "S-G1" }, clerk);
    expect(res.ok).toBe(true);
    expect(((await Student.findOne({ institutionId: school, studentNumber: "S-G1" }).lean()) as unknown as { gender?: string }).gender).toBe("FEMALE");
    expect(await createApplication(app({ firstName: "Eman", gender: "OTHER" }), clerk)).toMatchObject({ ok: false });
  });
});

describe("listApplications", () => {
  it("counts by status and stays inside the school", async () => {
    const r = await listApplications(clerk, {});
    expect(r.counts.ENROLLED).toBe(2);
    expect((await listApplications({ ...clerk, institutionId: other }, {})).applications).toEqual([]);
    expect((await listApplications(clerk, { status: "REJECTED" })).applications.every((a) => a.status === "REJECTED")).toBe(true);
  });
});
