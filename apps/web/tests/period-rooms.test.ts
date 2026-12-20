import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AuditEvent, Enrollment, GradeLevel, Room, Section, Subject, TeachingAssignment, TimetableSlot } from "@schoolos/db";
import { getSectionTimetable, setSlot } from "@/server/timetable";
import { getRoomSchedule } from "@/server/room-schedule";
import { roomOverview } from "@/server/rooms";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid(), year = oid(), lvl = oid(), subj = oid();
const s1 = oid(), s2 = oid(), r1 = oid(), r2 = oid(), rSmall = oid(), rOld = oid(), rForeign = oid(), t1 = oid(), t2 = oid();
const as = (role: string, institutionId = school) => ({ institutionId, membershipId: oid(), role });
const principal = as("PRINCIPAL"), teacher = as("TEACHER"), foreign = as("OWNER", other);
const slot = (sectionId: unknown, over: Record<string, unknown> = {}) => ({ sectionId: String(sectionId), weekday: 1, period: 2, subjectId: String(subj), ...over });
const room = (_id: mongoose.Types.ObjectId, name: string, over: Record<string, unknown> = {}) => ({ _id, institutionId: school, name, nameKey: name.toLowerCase(), capacity: 40, active: true, ...over });

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await TimetableSlot.syncIndexes(); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([AcademicYear, GradeLevel, Section, Subject, Room, Enrollment, TeachingAssignment, TimetableSlot, AuditEvent].map((m) => m.collection.deleteMany({})));
  await AcademicYear.collection.insertOne({ _id: year, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
  await GradeLevel.collection.insertOne({ _id: lvl, institutionId: school, name: "Class 1", sortOrder: 1 });
  await Section.collection.insertMany([{ _id: s1, institutionId: school, academicYearId: year, gradeLevelId: lvl, name: "A", status: "ACTIVE" }, { _id: s2, institutionId: school, academicYearId: year, gradeLevelId: lvl, name: "B", status: "ACTIVE" }]);
  await Subject.collection.insertOne({ _id: subj, institutionId: school, code: "MATH", name: "Math", status: "ACTIVE" });
  await Room.collection.insertMany([room(r1, "R1"), room(r2, "R2"), room(rSmall, "Tiny", { capacity: 2 }), room(rOld, "Old", { active: false }), { ...room(rForeign, "Theirs"), institutionId: other }]);
  await TeachingAssignment.collection.insertMany([t1, t2].map((m, i) => ({ institutionId: school, membershipId: m, sectionId: i ? s2 : s1, subjectId: subj, academicYearId: year, status: "ACTIVE" })));
});

describe("period rooms", () => {
  it("sets a room for one period and shows it, falling back to the home room", async () => {
    expect((await setSlot(slot(s1, { roomId: String(r1) }), principal)).ok).toBe(true);
    await setSlot(slot(s1, { period: 3 }), principal);
    await Section.collection.updateOne({ _id: s1 }, { $set: { homeRoomId: r2 } });
    const tt = await getSectionTimetable(school, String(s1));
    const by = (p: number) => tt!.slots.find((x) => x.period === p)!;
    expect([by(2).room, by(2).roomOwn]).toEqual(["R1", true]);
    expect([by(3).room, by(3).roomOwn]).toEqual(["R2", false]);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "TIMETABLE_SLOT_SET" })).toBe(2);
  });
  it("refuses a room another section uses at that time, own room or home room", async () => {
    await setSlot(slot(s1, { roomId: String(r1) }), principal);
    expect((await setSlot(slot(s2, { roomId: String(r1) }), principal)).ok).toBe(false);
    await Section.collection.updateOne({ _id: s2 }, { $set: { homeRoomId: r1 } });
    const home = await setSlot(slot(s2), principal); // no room given: the home room r1 is already taken then
    expect(home.ok).toBe(false);
    expect((await setSlot(slot(s2, { period: 3 }), principal)).ok).toBe(true);
    expect((await setSlot(slot(s2, { roomId: String(r2) }), principal)).ok).toBe(true);
    expect(await TimetableSlot.countDocuments({ institutionId: school })).toBe(3);
  });
  it("lets a joint class share a room, but only if both are joint", async () => {
    await setSlot(slot(s1, { roomId: String(r1), teacherMembershipId: String(t1), joint: true }), principal);
    await TeachingAssignment.collection.insertOne({ institutionId: school, membershipId: t1, sectionId: s2, subjectId: subj, academicYearId: year, status: "ACTIVE" });
    expect((await setSlot(slot(s2, { roomId: String(r1), teacherMembershipId: String(t1), joint: true }), principal)).ok).toBe(true);
    expect((await setSlot(slot(s2, { period: 5, roomId: String(r2) }), principal)).ok).toBe(true);
    expect((await setSlot(slot(s1, { period: 5, roomId: String(r2) }), principal)).ok).toBe(false);
  });
  it("refuses other schools' rooms, retired rooms and bad ids; warns when the room is too small", async () => {
    expect((await setSlot(slot(s1, { roomId: String(rForeign) }), principal)).ok).toBe(false);
    expect((await setSlot(slot(s1, { roomId: String(rOld) }), principal)).ok).toBe(false);
    expect((await setSlot(slot(s1, { roomId: "nope" }), principal)).ok).toBe(false);
    await Enrollment.collection.insertMany([1, 2, 3].map(() => ({ institutionId: school, studentId: oid(), sectionId: s1, academicYearId: year, startsOn: "2026-01-01", status: "ACTIVE" })));
    const r = await setSlot(slot(s1, { roomId: String(rSmall) }), principal);
    expect(r).toMatchObject({ ok: true });
    expect((r as { warning?: string }).warning).toContain("3");
    expect(await TimetableSlot.countDocuments({ institutionId: other })).toBe(0);
  });
  it("the database itself refuses two plain periods in one room at once", async () => {
    const base = { institutionId: school, academicYearId: year, weekday: 1, period: 2, subjectId: subj, roomId: r1, joint: false };
    await TimetableSlot.collection.insertOne({ ...base, sectionId: s1 });
    await expect(TimetableSlot.collection.insertOne({ ...base, sectionId: s2 })).rejects.toThrow(/E11000/);
  });
  it("the rooms page check sees explicit rooms too", async () => {
    await Section.collection.updateOne({ _id: s1 }, { $set: { homeRoomId: r1 } });
    await Section.collection.updateOne({ _id: s2 }, { $set: { homeRoomId: r2 } });
    await TimetableSlot.collection.insertMany([{ institutionId: school, academicYearId: year, sectionId: s1, weekday: 1, period: 2, subjectId: subj, joint: false }, { institutionId: school, academicYearId: year, sectionId: s2, weekday: 1, period: 2, subjectId: subj, roomId: r1, joint: false }]);
    // a raw insert skips the service check, so the overview must still flag it
    const o = await roomOverview({ ...principal });
    expect(o.checks.doubleBooked).toEqual([{ roomId: String(r1), weekday: 1, period: 2, sectionIds: [String(s1), String(s2)].sort() }]);
  });
  it("a room's week lists who uses it, only for its own school and for staff who may read rooms", async () => {
    await setSlot(slot(s1, { roomId: String(r1) }), principal);
    await Section.collection.updateOne({ _id: s2 }, { $set: { homeRoomId: r1 } });
    await setSlot(slot(s2, { period: 4 }), principal);
    const w = await getRoomSchedule(teacher, String(r1));
    expect(w?.slots.map((x) => [x.period, x.section]).sort()).toEqual([[2, "Class 1 A"], [4, "Class 1 B"]]);
    expect(await getRoomSchedule(foreign, String(r1))).toBeNull();
    expect(await getRoomSchedule(as("GUARDIAN"), String(r1))).toBeNull();
    expect(await getRoomSchedule(principal, "nope")).toBeNull();
  });
});
