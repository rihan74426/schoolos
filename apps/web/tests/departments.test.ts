import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, DepartmentGoal, Enrollment, GradeLevel, Section } from "@schoolos/db";
import { addDepartmentGoal, getDepartmentsPage, updateDepartmentProgress } from "@/server/departments";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), year = oid(), oldYear = oid();
const hifz1 = oid(), hifz2 = oid(), gen = oid(), nursery = oid();
const sec = { h1: oid(), h2: oid(), g: oid(), n: oid(), old: oid() };
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const owner = as("OWNER"), principal = as("PRINCIPAL"), vp = as("VICE_PRINCIPAL"), coord = as("ACADEMIC_COORDINATOR"), teacher = as("TEACHER"), foreign = as("OWNER", other);
const enroll = (sectionId: mongoose.Types.ObjectId, n: number, status = "ACTIVE", yearId = year) => Enrollment.collection.insertMany(Array.from({ length: n }, () => ({ institutionId: school, studentId: oid(), sectionId, academicYearId: yearId, startsOn: "2026-01-01", status })));
const goal = (over: Record<string, unknown> = {}) => ({ academicYearId: String(year), department: "Hifz", title: "Students who finish Para 30", target: 20, unit: "students", ...over });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([AcademicYear, GradeLevel, Section, Enrollment, DepartmentGoal, AuditEvent].map((x) => x.collection.deleteMany({})));
  await AcademicYear.collection.insertMany([{ _id: year, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true }, { _id: oldYear, institutionId: school, name: "2025", startsOn: "2025-01-01", endsOn: "2025-12-31" }]);
  await GradeLevel.collection.insertMany([
    { _id: hifz1, institutionId: school, name: "Hifz 1", sortOrder: 1, department: "Hifz" }, { _id: hifz2, institutionId: school, name: "Hifz 2", sortOrder: 2, department: "Hifz" },
    { _id: gen, institutionId: school, name: "Class 5", sortOrder: 3, department: "General" }, { _id: nursery, institutionId: school, name: "Nursery", sortOrder: 0 },
  ]);
  await Section.collection.insertMany([
    { _id: sec.h1, institutionId: school, academicYearId: year, gradeLevelId: hifz1, name: "A" }, { _id: sec.h2, institutionId: school, academicYearId: year, gradeLevelId: hifz2, name: "A" },
    { _id: sec.g, institutionId: school, academicYearId: year, gradeLevelId: gen, name: "A" }, { _id: sec.n, institutionId: school, academicYearId: year, gradeLevelId: nursery, name: "A" },
    { _id: sec.old, institutionId: school, academicYearId: oldYear, gradeLevelId: hifz1, name: "A" },
  ]);
  await enroll(sec.h1, 4); await enroll(sec.h2, 3); await enroll(sec.g, 6); await enroll(sec.n, 2);
  await enroll(sec.h1, 5, "COMPLETED"); await enroll(sec.old, 9, "ACTIVE", oldYear);
});

describe("departments", () => {
  it("counts active students per class and department of the chosen year only", async () => {
    const p = await getDepartmentsPage(principal);
    expect(p?.totalStudents).toBe(15);
    expect(p?.departments.map((d) => [d.name, d.total])).toEqual([["General", 6], ["Hifz", 7]]);
    expect(p?.departments[1].classes.map((c) => [c.name, c.students])).toEqual([["Hifz 1", 4], ["Hifz 2", 3]]);
    expect(p?.unassigned).toEqual([{ gradeLevelId: String(nursery), name: "Nursery", students: 2 }]);
    expect((await getDepartmentsPage(principal, String(oldYear)))?.totalStudents).toBe(9);
  });
  it("founders add a goal for a real department; others, other schools and ghosts are refused", async () => {
    expect((await addDepartmentGoal(owner, goal())).ok).toBe(true);
    expect((await addDepartmentGoal(vp, goal({ title: "VP goal try" }))).ok).toBe(false);
    expect((await addDepartmentGoal(coord, goal({ title: "Coord goal try" }))).ok).toBe(false);
    expect((await addDepartmentGoal(foreign, goal({ title: "Foreign goal" }))).ok).toBe(false);
    expect((await addDepartmentGoal(owner, goal({ department: "Ghost", title: "Ghost goal" }))).ok).toBe(false);
    expect((await addDepartmentGoal(owner, goal({ target: 0, title: "Zero target" }))).ok).toBe(false);
    expect(await DepartmentGoal.countDocuments({ institutionId: school })).toBe(1);
  });
  it("progress shows percent and what is left; coordinators update, teachers cannot; stale versions refused; audited", async () => {
    await addDepartmentGoal(principal, goal());
    const g = (await DepartmentGoal.findOne({ institutionId: school }).lean()) as unknown as { _id: unknown; version: number };
    expect((await updateDepartmentProgress(teacher, { goalId: String(g._id), value: 5, version: g.version })).ok).toBe(false);
    expect((await updateDepartmentProgress(foreign, { goalId: String(g._id), value: 5, version: g.version })).ok).toBe(false);
    expect((await updateDepartmentProgress(coord, { goalId: String(g._id), value: 5, note: "First batch", version: g.version })).ok).toBe(true);
    expect((await updateDepartmentProgress(coord, { goalId: String(g._id), value: 9, version: g.version })).ok).toBe(false); // stale
    const hifz = (await getDepartmentsPage(coord))?.departments.find((d) => d.name === "Hifz");
    expect(hifz?.goals[0]).toMatchObject({ current: 5, percent: 25, remaining: 15, lastNote: "First batch" });
    expect(hifz?.progress).toBe(25);
    const ev = (await AuditEvent.findOne({ institutionId: school, action: "DEPARTMENT_PROGRESS" }).lean()) as unknown as { metadata: { before: number; after: number } };
    expect(ev.metadata).toMatchObject({ before: 0, after: 5 });
  });
  it("teachers and other schools get no page", async () => {
    expect(await getDepartmentsPage(teacher)).toBeNull();
    expect(await getDepartmentsPage(foreign)).toBeNull(); // no academic year in that school, and none of ours leak in
    expect(await getDepartmentsPage(foreign, String(year))).toBeNull(); // our year id means nothing there
  });
});
