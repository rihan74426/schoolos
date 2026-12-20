import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Campus, Enrollment, ExpansionMilestone, GradeLevel, Section } from "@schoolos/db";
import { addMilestone, createCampus, getCampusesPage, setMilestoneStatus, setSectionCampus } from "@/server/campuses";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), year = oid(), lvl = oid(), s1 = oid(), s2 = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const owner = as("OWNER"), principal = as("PRINCIPAL"), vp = as("VICE_PRINCIPAL"), teacher = as("TEACHER"), foreign = as("OWNER", other);

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Campus.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([AcademicYear, GradeLevel, Section, Enrollment, Campus, ExpansionMilestone, AuditEvent].map((x) => x.collection.deleteMany({})));
  await AcademicYear.collection.insertOne({ _id: year, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  await GradeLevel.collection.insertOne({ _id: lvl, institutionId: school, name: "Class 1", sortOrder: 1 });
  await Section.collection.insertMany([{ _id: s1, institutionId: school, academicYearId: year, gradeLevelId: lvl, name: "A" }, { _id: s2, institutionId: school, academicYearId: year, gradeLevelId: lvl, name: "B" }]);
  await Enrollment.collection.insertMany([...Array(4)].map(() => ({ institutionId: school, studentId: oid(), sectionId: s1, academicYearId: year, startsOn: "2026-01-01", status: "ACTIVE" })).concat([...Array(3)].map(() => ({ institutionId: school, studentId: oid(), sectionId: s2, academicYearId: year, startsOn: "2026-01-01", status: "ACTIVE" })), [{ institutionId: school, studentId: oid(), sectionId: s2, academicYearId: year, startsOn: "2026-01-01", status: "COMPLETED" }]));
});

describe("campuses", () => {
  it("creates a campus once per name and audits it", async () => {
    expect((await createCampus(principal, { name: "Main" })).ok).toBe(true);
    expect(await createCampus(principal, { name: "Main" })).toEqual({ ok: false, error: "A campus with this name already exists." });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "CAMPUS_CREATED" })).toBe(1);
  });
  it("denies vice principal and teacher writes, reading needs leadership", async () => {
    expect((await createCampus(vp, { name: "X" })).ok).toBe(false);
    expect((await addMilestone(teacher, { title: "Open it" })).ok).toBe(false);
    expect(await getCampusesPage(teacher)).toBeNull();
    expect(await getCampusesPage(vp)).not.toBeNull();
    expect(await Campus.countDocuments({ institutionId: school })).toBe(0);
  });
  it("counts active students per campus and keeps the rest apart", async () => {
    await createCampus(owner, { name: "Main" });
    const c = (await Campus.findOne({ institutionId: school, name: "Main" }).lean()) as unknown as { _id: mongoose.Types.ObjectId };
    expect((await setSectionCampus(owner, { sectionId: String(s1), campusId: String(c._id) })).ok).toBe(true);
    const p = await getCampusesPage(principal);
    expect(p?.campuses.map((x) => [x.name, x.sections, x.students])).toEqual([["Main", 1, 4]]);
    expect(p?.unassigned).toEqual({ sections: 1, students: 3 });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "SECTION_CAMPUS_SET" })).toBe(1);
  });
  it("refuses another school's campus or section and bad ids", async () => {
    await Campus.collection.insertOne({ institutionId: other, name: "Theirs", status: "ACTIVE" });
    const theirs = (await Campus.collection.findOne({ institutionId: other })) as { _id: mongoose.Types.ObjectId };
    expect((await setSectionCampus(owner, { sectionId: String(s1), campusId: String(theirs._id) })).ok).toBe(false);
    await createCampus(owner, { name: "Main" });
    const mine = (await Campus.findOne({ institutionId: school }).lean()) as unknown as { _id: mongoose.Types.ObjectId };
    expect((await setSectionCampus(foreign, { sectionId: String(s1), campusId: String(theirs._id) })).ok).toBe(false);
    expect((await Section.findOne({ _id: s1, institutionId: school }).lean() as { campusId?: unknown } | null)?.campusId).toBeUndefined();
    expect((await setSectionCampus(owner, { sectionId: "nope", campusId: String(mine._id) })).ok).toBe(false);
    expect((await addMilestone(owner, { title: "Step", campusId: String(theirs._id) })).ok).toBe(false);
  });
  it("tracks expansion steps with a guarded status change", async () => {
    expect((await addMilestone(owner, { title: "Open girls campus", kind: "NEW_CAMPUS", dueOn: "2020-01-01" })).ok).toBe(true);
    expect((await addMilestone(owner, { title: "Bad date", dueOn: "2027-02-31" })).ok).toBe(false);
    await addMilestone(owner, { title: "Add Hifz classes", kind: "NEW_CLASSES" });
    let p = await getCampusesPage(owner);
    expect(p?.progress).toMatchObject({ total: 2, done: 0, overdue: 1, percent: 0 });
    const m = p!.milestones.find((x) => x.title === "Open girls campus")!; // steps sort by due day, so the undated one comes first
    expect((await setMilestoneStatus(owner, { milestoneId: m.id, status: "DONE", version: m.version })).ok).toBe(true);
    expect((await setMilestoneStatus(owner, { milestoneId: m.id, status: "PLANNED", version: m.version })).ok).toBe(false);
    p = await getCampusesPage(owner);
    expect(p?.progress).toMatchObject({ done: 1, remaining: 1, percent: 50, overdue: 0 });
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "EXPANSION_STEP_STATUS" })).toBe(1);
  });
  it("never shows another school's data", async () => {
    await createCampus(owner, { name: "Main" }); await addMilestone(owner, { title: "Open it" });
    const p = await getCampusesPage(foreign);
    expect(p?.campuses).toEqual([]);
    expect(p?.milestones).toEqual([]);
    expect((await setMilestoneStatus(foreign, { milestoneId: String(oid()), status: "DONE", version: 0 })).ok).toBe(false);
  });
});
