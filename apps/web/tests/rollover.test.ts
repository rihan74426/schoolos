import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Membership, Room, Section, Subject, TeachingAssignment, TimetableSlot } from "@schoolos/db";
import { applyRollover, previewRollover } from "@/server/rollover";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), y25 = oid(), y26 = oid();
const g1 = oid(), g2 = oid(), subj = oid(), room = oid(), campus = oid();
const sA = oid(), sB = oid(), sOld = oid();
const t1 = oid(), t2 = oid(), tGone = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const owner = as("OWNER"), principal = as("PRINCIPAL"), teacher = as("TEACHER"), foreign = as("OWNER", other);
const input = () => ({ fromYearId: String(y25), toYearId: String(y26) });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Section.syncIndexes(); await TeachingAssignment.syncIndexes(); await TimetableSlot.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([AcademicYear, Section, TeachingAssignment, Membership, AuditEvent, TimetableSlot, Subject, Room].map((x) => x.collection.deleteMany({})));
  await AcademicYear.collection.insertMany([
    { _id: y25, institutionId: school, name: "2025", startsOn: "2025-01-01", endsOn: "2025-12-31", isCurrent: true },
    { _id: y26, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31" },
  ]);
  await Section.collection.insertMany([
    { _id: sA, institutionId: school, academicYearId: y25, gradeLevelId: g1, name: "A", status: "ACTIVE", campusId: campus, homeRoomId: room },
    { _id: sB, institutionId: school, academicYearId: y25, gradeLevelId: g2, name: "A", status: "ACTIVE" },
    { _id: sOld, institutionId: school, academicYearId: y25, gradeLevelId: g2, name: "Z", status: "ARCHIVED" },
  ]);
  await Subject.collection.insertOne({ _id: subj, institutionId: school, code: "MATH", name: "Math" }); // the timetable copy skips subjects the school no longer has
  await Membership.collection.insertMany([{ _id: t1, institutionId: school, clerkUserId: "u1", role: "TEACHER", active: true }, { _id: t2, institutionId: school, clerkUserId: "u2", role: "TEACHER", active: true }, { _id: tGone, institutionId: school, clerkUserId: "u3", role: "TEACHER", active: false }]);
  await TeachingAssignment.collection.insertMany([
    { institutionId: school, membershipId: t1, sectionId: sA, academicYearId: y25, status: "ACTIVE" },
    { institutionId: school, membershipId: t2, sectionId: sA, subjectId: subj, academicYearId: y25, status: "ACTIVE" },
    { institutionId: school, membershipId: tGone, sectionId: sB, academicYearId: y25, status: "ACTIVE" },
    { institutionId: school, membershipId: t1, sectionId: sB, academicYearId: y25, status: "ENDED" },
  ]);
});

const withTt = { ...input(), copyTimetable: true };
const slot = (over: Record<string, unknown>) => ({ institutionId: school, academicYearId: y25, sectionId: sA, weekday: 0, period: 1, subjectId: subj, ...over });

describe("year rollover", () => {
  it("copies the timetable, keeping a teacher only when assigned in the new year", async () => {
    await TimetableSlot.collection.insertMany([slot({ teacherMembershipId: t2 }), slot({ period: 2, teacherMembershipId: t1 }), slot({ period: 3, joint: true, teacherMembershipId: t2 }), slot({ sectionId: sOld, period: 1 })]);
    const r = await applyRollover(owner, withTt);
    expect(r).toEqual({ ok: true, sectionsCreated: 2, teachersLinked: 2, slotsCopied: 3 });
    const rows = (await TimetableSlot.find({ institutionId: school, academicYearId: y26 }).sort({ period: 1 }).lean()) as unknown as Array<{ period: number; teacherMembershipId?: unknown; joint: boolean }>;
    expect(rows.map((x) => [x.period, x.teacherMembershipId ? String(x.teacherMembershipId) : null, x.joint])).toEqual([[1, String(t2), false], [2, null, false], [3, String(t2), true]]);
  });
  it("keeps a period's own room only when the room is still active", async () => {
    const live = oid(), gone = oid();
    await Room.collection.insertMany([{ _id: live, institutionId: school, name: "R1", nameKey: "r1", capacity: 30, active: true }, { _id: gone, institutionId: school, name: "R2", nameKey: "r2", capacity: 30, active: false }]);
    await TimetableSlot.collection.insertMany([slot({ roomId: live }), slot({ period: 2, roomId: gone })]);
    await applyRollover(owner, withTt);
    const rows = (await TimetableSlot.find({ institutionId: school, academicYearId: y26 }).sort({ period: 1 }).lean()) as unknown as Array<{ roomId?: unknown }>;
    expect(rows.map((x) => (x.roomId ? String(x.roomId) : null))).toEqual([String(live), null]);
  });
  it("copies the timetable only once and never into another year or school", async () => {
    await TimetableSlot.collection.insertOne(slot({}));
    await applyRollover(owner, withTt);
    expect(await applyRollover(owner, withTt)).toMatchObject({ slotsCopied: 0 });
    expect(await TimetableSlot.countDocuments({ institutionId: school })).toBe(2);
    expect(await TimetableSlot.countDocuments({ institutionId: other })).toBe(0);
  });
  it("leaves the timetable alone unless asked", async () => {
    await TimetableSlot.collection.insertOne(slot({}));
    expect(await applyRollover(owner, input())).toMatchObject({ slotsCopied: 0 });
    expect(await previewRollover(owner, withTt)).toMatchObject({ timetableSlots: 1 });
  });
  it("previews without writing", async () => {
    const r = await previewRollover(principal, input());
    expect(r).toMatchObject({ ok: true, newSections: 2, existingSections: 0, teacherLinks: 3 });
    expect(await Section.countDocuments({ institutionId: school, academicYearId: y26 })).toBe(0);
  });
  it("copies active sections with campus and room, and active teachers only", async () => {
    const r = await applyRollover(owner, input());
    expect(r).toEqual({ ok: true, sectionsCreated: 2, teachersLinked: 2, slotsCopied: 0 });
    const a = (await Section.findOne({ institutionId: school, academicYearId: y26, gradeLevelId: g1, name: "A" }).lean()) as unknown as { campusId: unknown; homeRoomId: unknown; status: string };
    expect([String(a.campusId), String(a.homeRoomId), a.status]).toEqual([String(campus), String(room), "ACTIVE"]);
    expect(await Section.countDocuments({ institutionId: school, academicYearId: y26 })).toBe(2);
    const rows = (await TeachingAssignment.find({ institutionId: school, academicYearId: y26 }).lean()) as unknown as Array<{ membershipId: unknown; subjectId?: unknown }>;
    expect(rows).toHaveLength(2);
    expect(rows.find((x) => String(x.membershipId) === String(t1))).not.toHaveProperty("subjectId");
    expect(rows.find((x) => String(x.membershipId) === String(t2))?.subjectId).toEqual(subj);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "YEAR_ROLLOVER" })).toBe(1);
  });
  it("is safe to run twice", async () => {
    await applyRollover(owner, input());
    expect(await applyRollover(owner, input())).toEqual({ ok: true, sectionsCreated: 0, teachersLinked: 0, slotsCopied: 0 });
    expect(await Section.countDocuments({ institutionId: school, academicYearId: y26 })).toBe(2);
    expect(await TeachingAssignment.countDocuments({ institutionId: school, academicYearId: y26 })).toBe(2);
  });
  it("can skip teachers", async () => {
    expect(await applyRollover(owner, { ...input(), copyTeachers: false })).toEqual({ ok: true, sectionsCreated: 2, teachersLinked: 0, slotsCopied: 0 });
  });
  it("denies teachers, bad years and other schools", async () => {
    expect((await applyRollover(teacher, input())).ok).toBe(false);
    expect((await applyRollover(owner, { fromYearId: String(y25), toYearId: String(y25) })).ok).toBe(false);
    expect((await applyRollover(owner, { fromYearId: "nope", toYearId: String(y26) })).ok).toBe(false);
    expect((await applyRollover(foreign, input())).ok).toBe(false);
    expect(await Section.countDocuments({ institutionId: school, academicYearId: y26 })).toBe(0);
    expect(await Section.countDocuments({ institutionId: other })).toBe(0);
  });
});
