import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Guardian, InstitutionPolicy, Section, Staff, Student, Subject, TeachingAssignment, TimetableSlot } from "@schoolos/db";
import { clearSlot, getMyTimetable, getSectionTimetable, setSlot } from "@/server/timetable";
import { getChildTimetable } from "@/server/guardian";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), year = oid(), teacherA = oid(), teacherB = oid(), guardianMem = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
let s1: mongoose.Types.ObjectId, s2: mongoose.Types.ObjectId, math: mongoose.Types.ObjectId, eng: mongoose.Types.ObjectId, kid: mongoose.Types.ObjectId;
const base = (o: Record<string, unknown> = {}) => ({ sectionId: String(s1), weekday: 1, period: 1, subjectId: String(math), teacherMembershipId: String(teacherA), ...o });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([TimetableSlot, Section, Subject, TeachingAssignment, InstitutionPolicy, Guardian, Student, Staff].map((m) => m.syncIndexes()));
  [s1, s2] = (await Section.create([{ institutionId: school, name: "A", gradeLevelId: oid(), academicYearId: year }, { institutionId: school, name: "B", gradeLevelId: oid(), academicYearId: year }])).map((s: { _id: unknown }) => s._id);
  [math, eng] = (await Subject.create([{ institutionId: school, code: "MTH", name: "Math" }, { institutionId: school, code: "ENG", name: "English" }])).map((s: { _id: unknown }) => s._id);
  await TeachingAssignment.create([
    { institutionId: school, membershipId: teacherA, sectionId: s1, subjectId: math, academicYearId: year },
    { institutionId: school, membershipId: teacherA, sectionId: s2, subjectId: math, academicYearId: year },
    { institutionId: school, membershipId: teacherB, sectionId: s1, subjectId: eng, academicYearId: year },
  ]);
  await Staff.create({ institutionId: school, membershipId: teacherA, fullName: "Mr A", phone: "01800000001" });
  // Weekend Fri+Sat, 3 periods.
  await InstitutionPolicy.collection.insertOne({ institutionId: school, version: 1, policy: { calendar: { weekendDays: [5, 6], periodsPerDay: 3 } } });
  kid = (await Student.create({ institutionId: school, studentNumber: "1", firstName: "Kid", sectionId: s1 }))._id;
  await Guardian.create({ institutionId: school, fullName: "P", phone: "01700000005", membershipId: guardianMem, studentLinks: [{ studentId: kid, relationship: "Father" }] });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("setSlot", () => {
  it("saves, replaces in place, and audits before/after", async () => {
    expect(await setSlot(base(), admin)).toEqual({ ok: true });
    expect(await setSlot(base({ subjectId: String(eng), teacherMembershipId: String(teacherB) }), admin)).toEqual({ ok: true });
    expect(await TimetableSlot.countDocuments({ institutionId: school, sectionId: s1 })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "TIMETABLE_SLOT_SET" })).toBe(2);
    await clearSlot({ sectionId: String(s1), weekday: 1, period: 1 }, admin);
    expect(await TimetableSlot.countDocuments({ institutionId: school })).toBe(0);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "TIMETABLE_SLOT_CLEARED" })).toBe(1);
  });
  it("blocks a teacher in two sections at once, but allows other times", async () => {
    expect(await setSlot(base(), admin)).toEqual({ ok: true });
    expect(await setSlot(base({ sectionId: String(s2) }), admin)).toMatchObject({ ok: false, error: expect.stringContaining("already has a class at that time") });
    expect(await setSlot(base({ sectionId: String(s2), period: 2 }), admin)).toEqual({ ok: true });
  });
  it("enforces weekend, period count, and policy data", async () => {
    expect(await setSlot(base({ weekday: 5 }), admin)).toMatchObject({ ok: false });
    expect(await setSlot(base({ period: 4 }), admin)).toMatchObject({ ok: false });
  });
  it("teacher must hold the subject assignment for that section", async () => {
    expect(await setSlot(base({ subjectId: String(eng), period: 3 }), admin)).toMatchObject({ ok: false });
  });
  it("never crosses schools", async () => {
    expect(await setSlot(base(), { ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await getSectionTimetable(other, String(s1))).toBeNull();
    expect(await clearSlot({ sectionId: String(s1), weekday: 1, period: 1 }, { ...admin, institutionId: other })).toEqual({ ok: true });
    expect(await TimetableSlot.countDocuments({ institutionId: school, sectionId: s1, weekday: 1, period: 1 })).toBe(1);
  });
  it("rejects operator objects as ids", async () => {
    expect(await setSlot(base({ sectionId: { $ne: null } }), admin)).toMatchObject({ ok: false });
  });
});

describe("reads", () => {
  it("section grid shows names and policy shape", async () => {
    const t = await getSectionTimetable(school, String(s1));
    expect(t?.shape).toMatchObject({ weekdays: [0, 1, 2, 3, 4], periods: 3 });
    expect(t?.slots[0]).toMatchObject({ subject: "Math", teacher: "Mr A" });
  });
  it("teacher sees only their own periods", async () => {
    const mine = await getMyTimetable({ membershipId: teacherA, institutionId: school, role: "TEACHER" });
    expect(mine.slots).toHaveLength(2);
    expect((await getMyTimetable({ membershipId: teacherB, institutionId: school, role: "TEACHER" })).slots).toHaveLength(0);
  });
  it("guardian sees own child's section only, no ids", async () => {
    const g = { membershipId: guardianMem, institutionId: school, role: "GUARDIAN" };
    const t = await getChildTimetable(g, String(kid));
    expect(t?.slots).toEqual([{ weekday: 1, period: 1, subject: "Math", teacher: "Mr A" }]);
    expect(await getChildTimetable(g, String(oid()))).toBeNull();
    expect(await getChildTimetable({ ...g, membershipId: oid() }, String(kid))).toBeNull();
  });
});

describe("routine pdf scope", () => {
  const teacher = { membershipId: teacherA, institutionId: school, role: "TEACHER" };
  it("teachers cannot download class routines or another teacher's routine", async () => {
    const { exportClassRoutinePdf, exportTeacherRoutinePdf } = await import("@/server/routine-documents");
    expect(await exportClassRoutinePdf(teacher, "all")).toMatchObject({ ok: false });
    expect(await exportTeacherRoutinePdf(teacher, String(teacherB))).toMatchObject({ ok: false, error: "Teachers can download only their own routine" });
  });
  it("other schools' sections and bad ids are not found", async () => {
    const { exportClassRoutinePdf } = await import("@/server/routine-documents");
    expect(await exportClassRoutinePdf({ ...admin, institutionId: other }, String(s1))).toMatchObject({ ok: false }); // that school has no current year, so nothing is revealed either way
    expect(await exportClassRoutinePdf(admin, "not-an-id")).toMatchObject({ ok: false }); // exact messages are checked once a year exists, below
  });
});

describe("joint classes", () => {
  const joint = (o: Record<string, unknown> = {}) => base({ joint: true, ...o });
  it("lets one teacher take the same subject in two sections together, and nothing else", async () => {
    await TimetableSlot.collection.deleteMany({});
    expect(await setSlot(joint({ weekday: 2, period: 3 }), admin)).toEqual({ ok: true });
    // A plain slot in another section at the same time is still a clash.
    expect(await setSlot(base({ sectionId: String(s2), weekday: 2, period: 3 }), admin)).toMatchObject({ ok: false });
    expect(await setSlot(joint({ sectionId: String(s2), weekday: 2, period: 3 }), admin)).toEqual({ ok: true });
    const rows = await TimetableSlot.find({ institutionId: school, weekday: 2, period: 3 }).lean();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.joint === true)).toBe(true);
  });
  it("rejects a joint partner with a different subject or a plain slot already there", async () => {
    await TimetableSlot.collection.deleteMany({});
    expect(await setSlot(base({ weekday: 3, period: 1 }), admin)).toEqual({ ok: true }); // plain, s1
    expect(await setSlot(joint({ sectionId: String(s2), weekday: 3, period: 1 }), admin)).toMatchObject({ ok: false });
  });
  it("ignores joint when there is no teacher", async () => {
    await TimetableSlot.collection.deleteMany({});
    expect(await setSlot({ sectionId: String(s1), weekday: 0, period: 1, subjectId: String(math), joint: true }, admin)).toEqual({ ok: true });
    const one = (await TimetableSlot.findOne({ institutionId: school, weekday: 0, period: 1 }).lean()) as unknown as { joint?: boolean } | null;
    expect(one?.joint).toBe(false);
  });
});

describe("routine pdf exports", () => {
  it("builds the three documents for the current year and refuses other roles", async () => {
    const { exportClassRoutinePdf, exportDepartmentRoutinePdf, exportTeacherRoutinePdf } = await import("@/server/routine-documents");
    await TimetableSlot.collection.deleteMany({});
    await AcademicYear.create({ _id: year, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true, status: "ACTIVE" });
    await setSlot(base({ weekday: 1, period: 1 }), admin);
    await setSlot(base({ weekday: 2, period: 1 }), admin);
    const isPdf = (r: { ok: boolean; pdf?: Buffer }) => r.ok && r.pdf?.subarray(0, 5).toString() === "%PDF-";
    expect(isPdf(await exportClassRoutinePdf(admin, "all", "2026-12-01"))).toBe(true);
    expect(isPdf(await exportClassRoutinePdf(admin, String(s1)))).toBe(true);
    expect(await exportClassRoutinePdf(admin, "not-an-id")).toMatchObject({ ok: false, error: "Section not found" });
    expect(await exportClassRoutinePdf(admin, String(new mongoose.Types.ObjectId()))).toMatchObject({ ok: false, error: "Section not found" });
    expect(isPdf(await exportTeacherRoutinePdf(admin))).toBe(true);
    expect(isPdf(await exportTeacherRoutinePdf(admin, String(teacherA)))).toBe(true);
    expect(isPdf(await exportTeacherRoutinePdf({ membershipId: teacherA, institutionId: school, role: "TEACHER" }))).toBe(true);
    expect(isPdf(await exportDepartmentRoutinePdf(admin, "all"))).toBe(true);
    expect(await exportDepartmentRoutinePdf({ ...admin, role: "TEACHER" }, "all")).toMatchObject({ ok: false });
    expect(await exportDepartmentRoutinePdf(admin, "nope")).toMatchObject({ ok: false, error: "Department not found" });
    // Another school sees nothing of this one.
    expect(await exportClassRoutinePdf({ ...admin, institutionId: other }, "all")).toMatchObject({ ok: false });
  });
});
