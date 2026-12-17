import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, Membership, Room, RoomInspection } from "@schoolos/db";
import { ROOM_CHECKLIST } from "@schoolos/core";
import { createRoom, listCaretakers, listRooms, recentInspections, recordInspection, setRoomActive, updateRoom } from "@/server/rooms";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const owner = { institutionId: school, membershipId: oid(), role: "OWNER" };
const teacher = { institutionId: school, membershipId: oid(), role: "TEACHER" };
const accounts = { institutionId: school, membershipId: oid(), role: "ACCOUNTS" };
const foreign = { institutionId: other, membershipId: oid(), role: "OWNER" };
const foreignStaff = oid();

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); await Room.syncIndexes(); });
beforeEach(async () => {
  await Promise.all([Room, RoomInspection, AuditEvent, Membership].map((m) => m.collection.deleteMany({})));
  for (const a of [owner, teacher, accounts]) await Membership.collection.insertOne({ _id: a.membershipId, institutionId: school, clerkUserId: String(a.membershipId), role: a.role, active: true });
  await Membership.collection.insertOne({ _id: foreignStaff, institutionId: other, clerkUserId: "f", role: "TEACHER", active: true });
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const add = async (name = "Room 1", extra: Record<string, unknown> = {}) => { const r = await createRoom(owner, { name, capacity: 30, ...extra }); if (!r.ok) throw new Error(r.error); return r.id; };

describe("rooms", () => {
  it("only room editors create; teachers read; accounts see nothing; other schools see nothing", async () => {
    expect((await createRoom(teacher, { name: "X", capacity: 10 })).ok).toBe(false);
    expect((await createRoom(accounts, { name: "X", capacity: 10 })).ok).toBe(false);
    const id = await add();
    expect((await listRooms(teacher)).map((r) => r.id)).toEqual([id]);
    expect(await listRooms(accounts)).toEqual([]);
    expect(await listRooms(foreign)).toEqual([]);
    expect(await listCaretakers(teacher)).toEqual([]);
    expect((await listCaretakers(owner)).length).toBe(3);
  });
  it("one name per school (case-insensitive) but the same name is fine in another school", async () => {
    await add("Room 1");
    expect((await createRoom(owner, { name: "room 1", capacity: 10 })).ok).toBe(false);
    expect((await createRoom(foreign, { name: "Room 1", capacity: 10 })).ok).toBe(true);
  });
  it("caretaker must be an active member of this school", async () => {
    expect((await createRoom(owner, { name: "A", capacity: 10, caretakerMembershipId: String(foreignStaff) })).ok).toBe(false);
    expect((await createRoom(owner, { name: "B", capacity: 10, caretakerMembershipId: "nope" })).ok).toBe(false);
    expect((await createRoom(owner, { name: "C", capacity: 10, caretakerMembershipId: String(teacher.membershipId) })).ok).toBe(true);
  });
  it("edits are versioned, audited with before/after, and a stale form is refused", async () => {
    const id = await add();
    expect((await updateRoom(owner, id, 0, { name: "Room 1", capacity: 40 })).ok).toBe(true);
    expect((await updateRoom(owner, id, 0, { name: "Room 1", capacity: 50 })).ok).toBe(false);
    const ev = (await AuditEvent.findOne({ institutionId: school, action: "ROOM_UPDATED", entityId: id }).lean()) as unknown as { metadata: { before: { capacity: number }; after: { capacity: number } } };
    expect(ev.metadata.before.capacity).toBe(30);
    expect(ev.metadata.after.capacity).toBe(40);
    expect((await updateRoom(foreign, id, 1, { name: "Room 1", capacity: 5 })).ok).toBe(false);
  });
  it("inspection is append-only; READY only with every item; room keeps the latest snapshot", async () => {
    const id = await add();
    expect((await recordInspection(teacher, id, { checked: ROOM_CHECKLIST })).ok).toBe(false);
    const a = await recordInspection(owner, id, { checked: ROOM_CHECKLIST.slice(2) });
    expect(a).toMatchObject({ ok: true, result: "NEEDS_ATTENTION" });
    const b = await recordInspection(owner, id, { checked: ROOM_CHECKLIST, note: "all good" });
    expect(b).toMatchObject({ ok: true, result: "READY" });
    expect((await listRooms(owner))[0]).toMatchObject({ status: "READY", lastInspection: { checked: 10, total: 10 } });
    expect((await recentInspections(teacher, id)).map((r) => r.result)).toEqual(["READY", "NEEDS_ATTENTION"]);
    expect(await RoomInspection.countDocuments({ institutionId: school, roomId: id })).toBe(2);
    expect((await recordInspection(owner, id, { checked: ["magic"] })).ok).toBe(false);
    expect((await recordInspection(foreign, id, { checked: ROOM_CHECKLIST })).ok).toBe(false);
  });
  it("retire hides a room, keeps its history, and cannot be inspected; restore brings it back", async () => {
    const id = await add();
    await recordInspection(owner, id, { checked: ROOM_CHECKLIST });
    expect((await setRoomActive(owner, id, false)).ok).toBe(true);
    expect((await setRoomActive(owner, id, false)).ok).toBe(false);
    expect(await listRooms(owner)).toEqual([]);
    expect((await listRooms(owner, true)).length).toBe(1);
    expect((await recordInspection(owner, id, { checked: ROOM_CHECKLIST })).ok).toBe(false);
    expect((await setRoomActive(owner, id, true)).ok).toBe(true);
    expect(await RoomInspection.countDocuments({ institutionId: school, roomId: id })).toBe(1);
  });
  it("bad ids are not found", async () => {
    for (const bad of ["nope", { $ne: 1 }, 7]) {
      expect((await recordInspection(owner, bad, { checked: [] })).ok).toBe(false);
      expect((await setRoomActive(owner, bad, false)).ok).toBe(false);
      expect((await updateRoom(owner, bad, 0, { name: "X", capacity: 5 })).ok).toBe(false);
    }
  });
});

describe("home rooms", () => {
  it("assign and clear a section's room; other schools, retired rooms and bad ids are refused; checks see capacity", async () => {
    const { AcademicYear, Enrollment, GradeLevel, Section } = await import("@schoolos/db");
    const { assignHomeRoom, roomOverview } = await import("@/server/rooms");
    const year = oid(), grade = oid(), sec = oid(), foreignSec = oid();
    await AcademicYear.collection.insertOne({ _id: year, institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
    await GradeLevel.collection.insertOne({ _id: grade, institutionId: school, name: "Six", sortOrder: 1 });
    await Section.collection.insertMany([{ _id: sec, institutionId: school, academicYearId: year, gradeLevelId: grade, name: "A", status: "ACTIVE" }, { _id: foreignSec, institutionId: other, academicYearId: year, gradeLevelId: grade, name: "A", status: "ACTIVE" }]);
    await Enrollment.collection.insertMany([1, 2, 3].map(() => ({ institutionId: school, studentId: oid(), sectionId: sec, academicYearId: year, startsOn: "2026-01-01", status: "ACTIVE" })));
    const small = await createRoom(owner, { name: "Small", capacity: 2 });
    if (!small.ok) throw new Error(small.error);
    expect((await assignHomeRoom(teacher, String(sec), small.id)).ok).toBe(false);
    expect((await assignHomeRoom(owner, String(foreignSec), small.id)).ok).toBe(false);
    expect((await assignHomeRoom(foreign, String(sec), small.id)).ok).toBe(false);
    expect((await assignHomeRoom(owner, "nope", small.id)).ok).toBe(false);
    expect((await assignHomeRoom(owner, String(sec), "nope")).ok).toBe(false);
    expect((await assignHomeRoom(owner, String(sec), String(oid()))).ok).toBe(false);
    expect((await assignHomeRoom(owner, String(sec), small.id)).ok).toBe(true);
    const o = await roomOverview(owner);
    expect(o.checks.overCapacity).toEqual([{ sectionId: String(sec), roomId: small.id, students: 3, capacity: 2 }]);
    expect(o.checks.notReady).toEqual([small.id]);
    expect((await roomOverview(foreign)).sections).toEqual([]);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "SECTION_ROOM_SET" })).toBe(1);
    await setRoomActive(owner, small.id, false);
    expect((await assignHomeRoom(owner, String(sec), small.id)).ok).toBe(false);
    expect((await assignHomeRoom(owner, String(sec), "")).ok).toBe(true);
    expect((await roomOverview(owner)).checks.withoutRoom).toEqual([String(sec)]);
  });
});
